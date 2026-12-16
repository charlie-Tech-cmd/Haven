import express from 'express'
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join, resolve } from 'node:path'
import { createHash, randomUUID } from 'node:crypto'
import {
  createPaymentProvider,
  getConfiguredProviderName,
} from './server/payment-provider.js'
import {
  canTransition,
  createOrderLifecycle,
  publicOrderStatus,
  transitionOrder,
} from './server/order-lifecycle.js'
import { createNotificationProvider } from './server/notification-provider.js'
import {
  createQrManager,
  parseCookies,
} from './server/qr-module.js'
import { createSeoModule } from './server/seo.js'
import { createRetentionManager } from './server/retention.js'
import {
  createGiftManager,
  createGroupManager,
} from './server/gift-group.js'
import { createRewardsManager } from './server/rewards.js'

const app = express()
const port = Number(process.env.PORT ?? 3001)
const root = dirname(fileURLToPath(import.meta.url))
const dataDirectory = process.env.HAVEN_DATA_DIR
  ? resolve(process.env.HAVEN_DATA_DIR)
  : join(root, 'server', 'data')
const catalog = JSON.parse(
  readFileSync(join(root, 'server', 'catalog.json'), 'utf8'),
)
const moments = JSON.parse(
  readFileSync(join(root, 'server', 'moments.json'), 'utf8'),
)
const redirectRules = JSON.parse(
  readFileSync(join(root, 'server', 'redirects.json'), 'utf8'),
)
const config = JSON.parse(
  readFileSync(join(root, 'server', 'checkout-config.json'), 'utf8'),
)
config.rewardRules = {
  repeatOrderPoints: 10,
  pointsPerKobo: 0,
  redemptionKoboPerPoint: 0,
  expirationDays: 365,
  ...config.rewardRules,
}
const tableEnabled = process.env.HAVEN_TABLE_QR_ENABLED === 'true'
config.tableEnabled = tableEnabled
const orders = new Map()
const paymentReferences = new Map()
const paymentEvents = new Map()
const idempotentOrders = new Map()
const feedbacks = new Map()
const analyticsEvents = []
const analyticsEventIds = new Set()
const providerName = getConfiguredProviderName()
const paymentProvider = createPaymentProvider(providerName)
const notificationProvider = createNotificationProvider()
const frontendUrl = (process.env.HAVEN_FRONTEND_URL ?? 'http://localhost:5173')
  .replace(/\/$/, '')
const publicUrl = (process.env.HAVEN_PUBLIC_URL ?? frontendUrl)
  .replace(/\/$/, '')
const callbackBaseUrl =
  (
    process.env.HAVEN_PAYMENT_CALLBACK_URL ??
    `http://localhost:${port}/api/payments/callback`
  ).replace(/\/$/, '')
const riderTrackingUrl = process.env.HAVEN_RIDER_TRACKING_URL
  ? process.env.HAVEN_RIDER_TRACKING_URL.replace(/\/$/, '')
  : ''
const qrManager = createQrManager({
  frontendUrl,
  tableEnabled,
})
const retentionManager = createRetentionManager(catalog, {
  filePath: join(dataDirectory, 'retention-profiles.json'),
})
const giftManager = createGiftManager({
  filePath: join(dataDirectory, 'gift-orders.json'),
})
const groupManager = createGroupManager({
  filePath: join(dataDirectory, 'group-orders.json'),
})
const rewardsManager = createRewardsManager(config.rewardRules, {
  filePath: join(dataDirectory, 'rewards-ledger.json'),
})
const seoManager = createSeoModule({
  root,
  publicUrl,
  catalog,
  moments,
  verification: process.env.HAVEN_SEARCH_CONSOLE_VERIFICATION ?? '',
  analyticsId:
    process.env.HAVEN_ANALYTICS_PROVIDER === 'ga4'
      ? process.env.HAVEN_GA_MEASUREMENT_ID ?? ''
      : '',
})

function providerMethodsAvailable() {
  return providerName !== 'manual' && paymentProvider.configured
}

function enabledPaymentMethods() {
  return config.paymentMethods.filter((method) => {
    if (method.tableOnly && !config.tableEnabled) return false
    return method.type === 'cash' ? true : providerMethodsAvailable()
  })
}

function queueOrderNotification(order, status) {
  if (!notificationProvider.configured || !order.customer.email) return
  void notificationProvider
    .send({
      to: order.customer.email,
      subject: `Haven order ${order.orderId}: ${status}`,
      text:
        `Your Haven order ${order.orderId} is now ${status}. ` +
        'Visit Haven to check the latest live status.',
    })
    .catch((error) => {
      console.error('Haven notification failed:', error)
    })
}

function setOrderStatus(order, status, reason = '', actor = 'system') {
  if (!canTransition(order, status)) {
    throw new Error(
      `Cannot change order ${order.orderId} from ${order.status} to ${status}.`,
    )
  }
  if (
    ['cancelled', 'rejected'].includes(status) &&
    order.rewardProfileId &&
    order.quote.rewardPoints > 0
  ) {
    rewardsManager.adjust(
      order.rewardProfileId,
      order.quote.rewardPoints,
      `Restore redeemed points for ${status} order ${order.orderId}`,
      'system',
    )
  }
  if (
    ['delivered', 'collected', 'served'].includes(status) &&
    order.rewardProfileId &&
    config.rewardsEnabled &&
    retentionManager.isRewardsConsented(order.rewardProfileId)
  ) {
    rewardsManager.recordCompletedOrder(
      order.rewardProfileId,
      order.orderId,
      order.quote.totalKobo,
    )
  }
  transitionOrder(order, status, reason, actor)
  queueOrderNotification(order, status)
  return order
}

app.post(
  '/api/payments/webhook',
  express.raw({ type: 'application/json', limit: '100kb' }),
  (request, response) => {
    try {
      if (!paymentProvider.verifyWebhook(request.body, request.headers)) {
        response.status(401).json({ error: 'Invalid webhook signature.' })
        return
      }
      const event = paymentProvider.normalizeWebhook(
        JSON.parse(request.body.toString('utf8')),
      )
      if (!event) {
        response.status(200).json({ received: true })
        return
      }
      processPaymentEvent(event)
      response.status(200).json({ received: true })
    } catch (error) {
      console.error(error)
      response.status(400).json({ error: 'Webhook could not be processed.' })
    }
  },
)

app.use(express.json({ limit: '100kb' }))

app.post('/api/retention/consent', (request, response) => {
  try {
    const profile = retentionManager.saveConsent(request.body)
    response.json({ profile })
  } catch (error) {
    response.status(400).json({
      error:
        error instanceof Error
          ? error.message
          : 'Consent preferences could not be saved.',
    })
  }
})

app.get('/api/retention/recommendations', (request, response) => {
  try {
    const recommendations = retentionManager.recommendations(
      String(request.query.profileId ?? ''),
    )
    response.json({ recommendations })
  } catch (error) {
    response.status(error instanceof ValidationError ? 400 : 500).json({
      error:
        error instanceof Error
          ? error.message
          : 'Recommendations could not be loaded.',
    })
  }
})

app.get('/api/retention/profile', (request, response) => {
  try {
    const profile = retentionManager.getProfile(
      String(request.query.profileId ?? ''),
    )
    response.json({ profile })
  } catch (error) {
    response.status(400).json({
      error:
        error instanceof Error
          ? error.message
          : 'Retention profile could not be loaded.',
    })
  }
})

app.post('/api/gifts', async (request, response) => {
  try {
    if (!config.giftEnabled) {
      throw new ValidationError('Gift ordering is not currently enabled.')
    }
    const giftInput = request.body.gift
    if (!giftInput || typeof giftInput !== 'object' || Array.isArray(giftInput)) {
      throw new ValidationError('Gift recipient details are required.')
    }
    let giftDetails
    try {
      giftDetails = giftManager.validate(giftInput)
    } catch (error) {
      throw new ValidationError(
        error instanceof Error ? error.message : 'Gift recipient details are invalid.',
      )
    }
    const order = await createOrderRecord({
      items: request.body.items,
      fulfillment: {
        type: 'delivery',
        scheduledAt: giftDetails.scheduledAt,
      },
      discountCode: request.body.discountCode ?? '',
      customer: {
        name: request.body.payerName,
        phone: request.body.payerPhone,
        email: request.body.payerEmail ?? '',
        address: giftDetails.recipientAddress,
        notes: giftDetails.message,
        paymentMethod: request.body.paymentMethod,
      },
      rewardProfileId: request.body.rewardProfileId,
      attribution: request.body.attribution,
    })
    const { gift, trackingToken } = giftManager.create({
      orderId: order.orderId,
      ...giftDetails,
    })
    Object.defineProperty(order, 'paymentReturnUrl', {
      value:
        `${frontendUrl}/gift/${encodeURIComponent(gift.giftId)}` +
        `#token=${encodeURIComponent(trackingToken)}`,
      enumerable: false,
    })
    response.status(201).json({
      gift,
      trackingToken,
      order: {
        orderId: order.orderId,
        paymentStatus: order.paymentStatus,
        payment: {
          authorizationUrl: order.payment.authorizationUrl,
        },
      },
    })
  } catch (error) {
    if (error instanceof ValidationError) {
      response.status(400).json({ error: error.message })
      return
    }
    console.error(error)
    response.status(400).json({
      error:
        error instanceof Error
          ? error.message
          : 'Gift order could not be created.',
    })
  }
})

app.get('/api/gifts/:giftId', (request, response) => {
  const gift = giftManager.get(
    request.params.giftId,
    request.get('x-gift-tracking-token'),
  )
  if (!gift) {
    response.status(404).json({ error: 'Gift order was not found.' })
    return
  }
  const order = orders.get(gift.orderId)
  response.json({
    gift: { ...gift, status: order?.status ?? gift.status },
    status: order ? publicOrderStatus(order) : null,
  })
})

app.post('/api/groups', (request, response) => {
  try {
    if (!config.groupEnabled) {
      throw new ValidationError('Group ordering is not currently enabled.')
    }
    const group = groupManager.create(request.body)
    response.status(201).json({
      group,
      organizerUrl:
        `${frontendUrl}/group/${group.groupId}#organizer=${group.organizerToken}`,
      participantUrl:
        `${frontendUrl}/group/${group.groupId}#join=${group.shareToken}`,
    })
  } catch (error) {
    response.status(400).json({
      error:
        error instanceof Error
          ? error.message
          : 'Group order could not be created.',
    })
  }
})

app.post('/api/groups/:groupId/join', (request, response) => {
  try {
    const result = groupManager.join(
      request.params.groupId,
      request.body.shareToken,
      request.body.name,
    )
    response.status(201).json(result)
  } catch (error) {
    response.status(400).json({
      error:
        error instanceof Error
          ? error.message
          : 'Group participant could not be added.',
    })
  }
})

app.post('/api/groups/:groupId/participants/:participantId', (request, response) => {
  try {
    buildQuote({
      items: request.body.items,
      fulfillment: { type: 'pickup', scheduledAt: null },
      discountCode: '',
    })
    const participant = groupManager.updateParticipant(
      request.params.groupId,
      request.params.participantId,
      request.get('x-participant-token'),
      request.body,
    )
    response.json({ participant })
  } catch (error) {
    response.status(400).json({
      error:
        error instanceof Error
          ? error.message
          : 'Participant selection could not be saved.',
    })
  }
})

app.get('/api/groups/:groupId', (request, response) => {
  try {
    const group = groupManager.get(
      request.params.groupId,
      request.get('x-group-token'),
    )
    const participants = group.participants.map((participant) => {
      const quote =
        participant.items.length > 0
          ? buildQuote({
              items: participant.items,
              fulfillment: { type: 'pickup', scheduledAt: null },
              discountCode: '',
            })
          : { subtotalKobo: 0 }
      return { ...participant, totalKobo: quote.subtotalKobo }
    })
    const items = participants.flatMap((participant) => participant.items)
    const totalKobo = group.role === 'organizer' && items.length
      ? buildQuote({
          items,
          fulfillment: { type: 'delivery', scheduledAt: null },
          discountCode: '',
        }).totalKobo
      : group.role === 'organizer' ? 0 : null
    const order =
      group.role === 'organizer' && group.orderId
        ? orders.get(group.orderId)
        : null
    response.json({
      group: {
        ...group,
        participants,
        totalKobo,
        orderStatus: order ? publicOrderStatus(order) : null,
      },
    })
  } catch (error) {
    response.status(403).json({
      error:
        error instanceof Error
          ? error.message
          : 'Group permission was not validated.',
    })
  }
})

app.post('/api/groups/:groupId/finalize', async (request, response) => {
  let finalizationStarted = false
  try {
    const group = groupManager.finalize(
      request.params.groupId,
      request.body.organizerToken,
    )
    finalizationStarted = true
    const order = await createOrderRecord(
      {
        items: group.items,
        fulfillment: request.body.fulfillment,
        discountCode: request.body.discountCode ?? '',
        customer: {
          name: group.organizerName,
          phone: request.body.phone,
          email: group.organizerEmail,
          address: request.body.address ?? '',
          notes: request.body.notes ?? '',
          paymentMethod: request.body.paymentMethod,
        },
        rewardProfileId: request.body.rewardProfileId,
        attribution: request.body.attribution,
      },
      { metadata: { group: { groupId: group.groupId, title: group.title } } },
    )
    groupManager.setOrderId(
      request.params.groupId,
      request.body.organizerToken,
      order.orderId,
    )
    Object.defineProperty(order, 'paymentReturnUrl', {
      value:
        `${frontendUrl}/group/${encodeURIComponent(group.groupId)}` +
        `#organizer=${encodeURIComponent(request.body.organizerToken)}`,
      enumerable: false,
    })
    finalizationStarted = false
    response.status(201).json({
      order: {
        orderId: order.orderId,
        paymentStatus: order.paymentStatus,
        payment: { authorizationUrl: order.payment.authorizationUrl },
      },
    })
  } catch (error) {
    if (finalizationStarted) {
      try {
        groupManager.cancelFinalize(
          request.params.groupId,
          request.body.organizerToken,
        )
      } catch (cancelError) {
        console.error('Group finalization could not be released:', cancelError)
      }
    }
    response.status(error instanceof ValidationError ? 400 : 500).json({
      error:
        error instanceof Error
          ? error.message
          : 'Group order could not be finalized.',
    })
  }
})

app.get('/api/rewards/balance', (request, response) => {
  try {
    if (!config.rewardsEnabled) {
      response.status(404).json({ error: 'Rewards are not currently enabled.' })
      return
    }
    const profileId = String(request.query.profileId ?? '')
    if (!retentionManager.isRewardsConsented(profileId)) {
      response.status(403).json({
        error: 'Rewards participation requires explicit consent.',
      })
      return
    }
    response.json({ balance: rewardsManager.balance(profileId) })
  } catch (error) {
    response.status(400).json({
      error:
        error instanceof Error
          ? error.message
          : 'Rewards balance could not be loaded.',
    })
  }
})

app.get('/api/rewards/admin/rules', requireAdmin, (_request, response) => {
  response.json({ rules: config.rewardRules })
})

app.patch('/api/rewards/admin/rules', requireAdmin, (request, response) => {
  try {
    const rules = rewardsManager.updateRules(request.body)
    const previousRules = config.rewardRules
    config.rewardRules = rules
    try {
      writeFileSync(
        join(root, 'server', 'checkout-config.json'),
        JSON.stringify(config, null, 2),
      )
    } catch (error) {
      config.rewardRules = previousRules
      rewardsManager.updateRules(previousRules)
      throw error
    }
    response.json({ rules })
  } catch (error) {
    response.status(400).json({
      error:
        error instanceof Error
          ? error.message
          : 'Reward rules could not be updated.',
    })
  }
})

app.get('/api/rewards/admin/ledger/:profileId', requireAdmin, (request, response) => {
  try {
    response.json({ balance: rewardsManager.balance(request.params.profileId) })
  } catch (error) {
    response.status(400).json({
      error:
        error instanceof Error
          ? error.message
          : 'Rewards ledger could not be loaded.',
    })
  }
})

app.post('/api/rewards/admin/issue', requireAdmin, (request, response) => {
  try {
    if (!config.rewardsEnabled) {
      throw new ValidationError('Rewards are not currently enabled.')
    }
    if (typeof request.body.reason !== 'string' || !request.body.reason.trim()) {
      throw new ValidationError('A reason is required for reward issuance.')
    }
    const entry = rewardsManager.issue(
      request.body.profileId,
      request.body.points,
      request.body.reason,
      'admin',
    )
    response.status(201).json({
      entry,
      balance: rewardsManager.balance(request.body.profileId),
    })
  } catch (error) {
    response.status(400).json({
      error:
        error instanceof Error ? error.message : 'Rewards could not be issued.',
    })
  }
})

app.post('/api/rewards/admin/adjust', requireAdmin, (request, response) => {
  try {
    if (typeof request.body.reason !== 'string' || !request.body.reason.trim()) {
      throw new ValidationError('A reason is required for reward adjustments.')
    }
    const entry = rewardsManager.adjust(
      request.body.profileId,
      request.body.points,
      request.body.reason,
      'admin',
    )
    response.status(201).json({
      entry,
      balance: rewardsManager.balance(request.body.profileId),
    })
  } catch (error) {
    response.status(400).json({
      error:
        error instanceof Error
          ? error.message
          : 'Rewards could not be adjusted.',
    })
  }
})

app.post('/api/rewards/admin/expire', requireAdmin, (request, response) => {
  try {
    const expired = rewardsManager.expire(request.body.profileId)
    response.json({
      expired,
      balance: rewardsManager.balance(request.body.profileId),
    })
  } catch (error) {
    response.status(400).json({
      error:
        error instanceof Error
          ? error.message
          : 'Rewards could not be expired.',
    })
  }
})

if (process.env.HAVEN_FORCE_HTTPS === 'true') {
  app.set('trust proxy', 1)
}

app.use((request, response, next) => {
  if (request.method !== 'GET') {
    next()
    return
  }

  const rule = redirectRules.find(
    (candidate) => candidate.from === request.path,
  )
  if (rule) {
    response.redirect(
      rule.status ?? 301,
      `${rule.to}${request.url.includes('?') ? request.url.slice(request.url.indexOf('?')) : ''}`,
    )
    return
  }

  if (
    process.env.HAVEN_FORCE_HTTPS === 'true' &&
    request.protocol !== 'https'
  ) {
    const target = new URL(request.originalUrl, publicUrl)
    target.protocol = 'https:'
    response.redirect(308, target.toString())
    return
  }

  if (request.path !== '/' && request.path.endsWith('/')) {
    const target = request.originalUrl.slice(0, -1)
    response.redirect(308, target)
    return
  }
  next()
})

if (process.env.HAVEN_PERFORMANCE_MONITORING === 'true') {
  app.use((request, response, next) => {
    const startedAt = performance.now()
    response.once('finish', () => {
      console.log(
        JSON.stringify({
          type: 'performance',
          method: request.method,
          status: response.statusCode,
          durationMs: Math.round(performance.now() - startedAt),
        }),
      )
    })
    next()
  })
}

app.get('/robots.txt', (_request, response) => {
  response.type('text/plain').send(seoManager.robotsTxt())
})

app.get('/sitemap.xml', (_request, response) => {
  response.type('application/xml').send(seoManager.sitemapXml())
})

function servePublicSeo(request, response) {
  const html = seoManager.render(request.path)
  if (!html) {
    response
      .status(404)
      .set('X-Robots-Tag', 'noindex,nofollow')
      .send(seoManager.notFoundHtml())
    return
  }
  response
    .set('X-Robots-Tag', 'index,follow')
    .send(html)
}

function servePrivateSeo(request, response) {
  response
    .set('X-Robots-Tag', 'noindex,nofollow,noarchive')
    .send(seoManager.privateHtml(request.path))
}

const publicSeoRoutes = [
  '/',
  '/menu',
  '/moments',
  '/about',
  '/mission',
  '/vision',
  '/values',
  '/contact',
  '/faq',
  '/privacy',
  '/terms',
  '/delivery-pickup',
]

publicSeoRoutes.forEach((route) => {
  app.get(route, servePublicSeo)
})
app.get('/menu/category/:category', servePublicSeo)
app.get('/menu/:slug', servePublicSeo)
app.get('/moments/:slug', servePublicSeo)

const privateSeoRoutes = [
  '/account',
  '/checkout',
  '/track-order',
  '/admin',
  '/feedback',
  '/packaging',
  '/promotions',
  '/gift-meals',
  '/reservations',
  '/catering',
  '/gift-order',
  '/gift',
  '/group-order',
  '/rewards',
]

privateSeoRoutes.forEach((route) => {
  app.get(route, servePrivateSeo)
})
app.get('/group/:id', servePrivateSeo)
app.get('/gift/:id', servePrivateSeo)

app.get('/qr/:code', (request, response) => {
  qrManager.redirect(request, response)
})

app.post('/api/analytics/qr-event', (request, response) => {
  try {
    const visitorId = qrManager.getVisitorId(request)
    const recorded = qrManager.recordEvent({
      event: request.body.event,
      code: request.body.code,
      eventId: request.body.eventId,
      visitorId,
    })

    app.post('/api/analytics/event', (request, response) => {
      const allowedEvents = new Set([
        'organic_landing',
        'menu_view',
        'add_to_cart',
        'order_completed',
      ])
      const event = request.body.event
      const eventId = request.body.eventId
      if (
        !allowedEvents.has(event) ||
        typeof eventId !== 'string' ||
        eventId.length < 10 ||
        eventId.length > 100
      ) {
        response.status(400).json({
          error: 'Analytics event is invalid.',
        })
        return
      }
      if (analyticsEventIds.has(eventId)) {
        response.json({ recorded: false })
        return
      }
      analyticsEventIds.add(eventId)
      analyticsEvents.push({
        event,
        source:
          request.body.source === 'qr' ? 'qr' : 'organic',
        page:
          typeof request.body.page === 'string'
            ? request.body.page.slice(0, 120)
            : '/',
        orderId:
          typeof request.body.orderId === 'string'
            ? request.body.orderId.slice(0, 80)
            : null,
        valueKobo:
          Number.isInteger(request.body.valueKobo)
            ? request.body.valueKobo
            : null,
        occurredAt: new Date().toISOString(),
      })
      response.json({ recorded: true })
    })

    app.post('/api/feedback', (request, response) => {
      const name =
        typeof request.body.name === 'string'
          ? request.body.name.trim()
          : ''
      const email =
        typeof request.body.email === 'string'
          ? request.body.email.trim()
          : ''
      const feedback =
        typeof request.body.feedback === 'string'
          ? request.body.feedback.trim()
          : ''
      const campaign =
        typeof request.body.campaign === 'string'
          ? request.body.campaign
          : null
      if (name.length < 2 || feedback.length < 5) {
        response.status(400).json({
          error: 'Enter a name and useful feedback.',
        })
        return
      }
      if (email && !email.includes('@')) {
        response.status(400).json({
          error: 'Enter a valid email address.',
        })
        return
      }
      const id = `FB-${randomUUID().slice(0, 8).toUpperCase()}`
      feedbacks.set(id, {
        id,
        name,
        email,
        feedback,
        campaign,
        receivedAt: new Date().toISOString(),
      })
      response.status(201).json({ feedbackId: id })
    })
    response.json({ recorded })
  } catch (error) {
    response.status(400).json({
      error:
        error instanceof Error
          ? error.message
          : 'QR analytics event could not be recorded.',
    })
  }
})

class ValidationError extends Error {
  constructor(message, code = 'validation') {
    super(message)
    this.name = 'ValidationError'
    this.code = code
  }
}

function publicConfig() {
  return {
    deliveryEnabled: config.deliveryEnabled,
    pickupEnabled: config.pickupEnabled,
    scheduledEnabled: config.scheduledEnabled,
    giftEnabled: config.giftEnabled,
    groupEnabled: config.groupEnabled,
    rewardsEnabled: config.rewardsEnabled,
    tableEnabled: config.tableEnabled,
    paymentMethods: enabledPaymentMethods().map((method) => ({
      id: method.id,
      label: method.label,
      type: method.type,
      providerMethod: method.providerMethod,
      tableOnly: method.tableOnly === true,
    })),
    rewardRules: config.rewardRules,
  }
}

function validateFulfillment(fulfillment) {
  if (
    !fulfillment ||
    !['delivery', 'pickup', 'table'].includes(fulfillment.type)
  ) {
    throw new ValidationError(
      'Choose a valid delivery, pickup or table service.',
    )
  }
  if (
    fulfillment.type === 'delivery' &&
    !config.deliveryEnabled
  ) {
    throw new ValidationError('Delivery is not currently enabled.')
  }
  if (
    fulfillment.type === 'pickup' &&
    !config.pickupEnabled
  ) {
    throw new ValidationError('Pickup is not currently enabled.')
  }
  if (
    fulfillment.type === 'table' &&
    !config.tableEnabled
  ) {
    throw new ValidationError('Table ordering is not currently enabled.')
  }
  if (
    fulfillment.type === 'table' &&
    (typeof fulfillment.tableId !== 'string' ||
      fulfillment.tableId.trim().length < 1)
  ) {
    throw new ValidationError('A valid table identifier is required.')
  }
  if (fulfillment.scheduledAt) {
    if (!config.scheduledEnabled) {
      throw new ValidationError('Scheduled orders are not currently enabled.')
    }
    const scheduledTime = new Date(fulfillment.scheduledAt)
    if (
      Number.isNaN(scheduledTime.getTime()) ||
      scheduledTime.getTime() <= Date.now()
    ) {
      throw new ValidationError('Choose a future scheduled date and time.')
    }
  }
}

function validateItems(items) {
  if (!Array.isArray(items) || items.length === 0) {
    throw new ValidationError('Your basket is empty.')
  }
  if (items.length > 50) {
    throw new ValidationError('The basket contains too many lines.')
  }

  return items.map((entry) => {
    if (
      !entry ||
      !Number.isInteger(entry.id) ||
      !Number.isInteger(entry.quantity) ||
      entry.quantity < 1 ||
      entry.quantity > 20
    ) {
      throw new ValidationError('A basket item has an invalid quantity.')
    }
    const item = catalog.find((candidate) => candidate.id === entry.id)
    if (!item) {
      throw new ValidationError('A basket item is no longer on the menu.')
    }
    if (!item.available) {
      throw new ValidationError(
        `${item.name} is currently unavailable.`,
        'unavailable_item',
      )
    }
    if (!Array.isArray(entry.extras)) {
      throw new ValidationError('A basket item has invalid extras.')
    }
    if (new Set(entry.extras).size !== entry.extras.length) {
      throw new ValidationError('Duplicate extras are not allowed.')
    }
    if (
      !entry.modifiers ||
      typeof entry.modifiers !== 'object' ||
      Array.isArray(entry.modifiers)
    ) {
      throw new ValidationError('A basket item has invalid modifiers.')
    }

    const extras = entry.extras.map((extraId) => {
      const extra = item.extras.find(
        (candidate) => candidate.id === extraId,
      )
      if (!extra) {
        throw new ValidationError(
          `${item.name} has an invalid extra selection.`,
        )
      }
      return extra
    })

    for (const [modifierId, option] of Object.entries(entry.modifiers)) {
      const modifier = item.modifiers.find(
        (candidate) => candidate.id === modifierId,
      )
      if (
        !modifier ||
        typeof option !== 'string' ||
        !modifier.options.includes(option)
      ) {
        throw new ValidationError(
          `${item.name} has an invalid modifier selection.`,
        )
      }
    }

    return {
      item,
      quantity: entry.quantity,
      extras,
      modifiers: entry.modifiers,
    }
  })
}

function buildQuote(body) {
  validateFulfillment(body.fulfillment)
  const validatedItems = validateItems(body.items)

  let subtotalKobo = 0
  const items = validatedItems.map(({ item, quantity, extras, modifiers }) => {
    const extraTotal = extras.reduce(
      (sum, extra) => sum + extra.priceKobo,
      0,
    )
    const lineTotalKobo = (item.priceKobo + extraTotal) * quantity
    subtotalKobo += lineTotalKobo
    return {
      itemId: item.id,
      name: item.name,
      quantity,
      extras: extras.map((extra) => extra.id),
      modifiers,
      lineTotalKobo,
    }
  })

  let discountKobo = 0
  let discountCode = null
  if (body.discountCode) {
    if (typeof body.discountCode !== 'string') {
      throw new ValidationError('The discount code is invalid.')
    }
    const code = body.discountCode.trim().toUpperCase()
    const discount = config.discountCodes.find(
      (candidate) => candidate.code === code,
    )
    if (!discount) {
      throw new ValidationError('The discount code is not valid.')
    }
    discountCode = code
    discountKobo = Math.floor(
      (subtotalKobo * discount.percent) / 100,
    )
  }

  const rewardPoints = body.rewardPoints ?? 0
  if (!Number.isSafeInteger(rewardPoints) || rewardPoints < 0) {
    throw new ValidationError('The reward-points amount is invalid.')
  }
  let rewardDiscountKobo = 0
  if (rewardPoints > 0) {
    if (!config.rewardsEnabled) {
      throw new ValidationError('Rewards are not currently enabled.')
    }
    if (
      typeof body.rewardProfileId !== 'string' ||
      body.rewardProfileId.length < 10 ||
      body.rewardProfileId.length > 100 ||
      !/^[a-zA-Z0-9_-]+$/.test(body.rewardProfileId) ||
      !retentionManager.isRewardsConsented(body.rewardProfileId)
    ) {
      throw new ValidationError(
        'Rewards redemption requires explicit participation consent.',
      )
    }
    const redemptionRate = config.rewardRules.redemptionKoboPerPoint
    if (!Number.isSafeInteger(redemptionRate) || redemptionRate < 1) {
      throw new ValidationError('Rewards redemption is not currently available.')
    }
    if (rewardPoints > rewardsManager.balance(body.rewardProfileId).balance) {
      throw new ValidationError('The rewards balance is insufficient.')
    }
    rewardDiscountKobo = rewardPoints * redemptionRate
    if (!Number.isSafeInteger(rewardDiscountKobo)) {
      throw new ValidationError('The reward discount amount is invalid.')
    }
    if (rewardDiscountKobo > subtotalKobo - discountKobo) {
      throw new ValidationError(
        'The selected points exceed the remaining eligible order value.',
      )
    }
  }

  const deliveryFeeKobo =
    body.fulfillment.type === 'delivery'
      ? config.deliveryFeeKobo
      : body.fulfillment.type === 'pickup'
        ? config.pickupFeeKobo
        : 0
  const serviceFeeKobo = config.serviceFeeKobo
  const totalKobo =
    subtotalKobo -
    discountKobo -
    rewardDiscountKobo +
    deliveryFeeKobo +
    serviceFeeKobo

  return {
    items,
    subtotalKobo,
    discountKobo,
    rewardDiscountKobo,
    rewardPoints,
    deliveryFeeKobo,
    serviceFeeKobo,
    totalKobo,
    discountCode,
  }
}

function validateCustomer(customer, fulfillment) {
  if (!customer || typeof customer !== 'object') {
    throw new ValidationError('Customer information is required.')
  }
  if (
    typeof customer.name !== 'string' ||
    customer.name.trim().length < 2
  ) {
    throw new ValidationError('Enter a valid customer name.')
  }
  if (
    typeof customer.phone !== 'string' ||
    customer.phone.replace(/\D/g, '').length < 7
  ) {
    throw new ValidationError('Enter a valid contact number.')
  }
  const method = enabledPaymentMethods().find(
    (candidate) => candidate.id === customer.paymentMethod,
  )
  if (
    customer.email &&
    (typeof customer.email !== 'string' ||
      !customer.email.includes('@'))
  ) {
    throw new ValidationError('Enter a valid email address.')
  }
  if (
    method?.type === 'provider' &&
    (typeof customer.email !== 'string' ||
      !customer.email.includes('@'))
  ) {
    throw new ValidationError(
      'A valid email address is required for provider payments.',
    )
  }
  if (
    fulfillment.type === 'delivery' &&
    (typeof customer.address !== 'string' ||
      customer.address.trim().length < 5)
  ) {
    throw new ValidationError('Enter a valid delivery address.')
  }
  if (
    typeof customer.notes !== 'string'
  ) {
    throw new ValidationError('Order notes must be text.')
  }
  if (
    !enabledPaymentMethods().some(
      (method) => method.id === customer.paymentMethod,
    )
  ) {
    throw new ValidationError('Choose a valid payment method.')
  }
}

async function createOrderRecord(body, options = {}) {
  validateFulfillment(body.fulfillment)
  validateCustomer(body.customer, body.fulfillment)
  const quote = buildQuote(body)
  const orderId = `HAV-${randomUUID().slice(0, 8).toUpperCase()}`
  const paymentMethod = getPaymentMethod(body.customer.paymentMethod)
  const campaignRecord = options.campaignCode
    ? qrManager.getByCode(options.campaignCode)
    : null
  const attributionSource = campaignRecord
    ? 'qr'
    : body.attribution?.source === 'organic_search'
      ? 'organic_search'
      : body.attribution?.source === 'direct'
        ? 'direct'
        : 'unknown'
  let rewardProfileId = null
  if (config.rewardsEnabled && body.rewardProfileId) {
    if (
      typeof body.rewardProfileId !== 'string' ||
      body.rewardProfileId.length < 10 ||
      body.rewardProfileId.length > 100 ||
      !/^[a-zA-Z0-9_-]+$/.test(body.rewardProfileId)
    ) {
      throw new ValidationError('Rewards profile identifier is invalid.')
    }
    if (retentionManager.isRewardsConsented(body.rewardProfileId)) {
      rewardProfileId = body.rewardProfileId
    }
  }
  const reference =
    `HAV-${randomUUID().replaceAll('-', '').slice(0, 20).toUpperCase()}`
  const order = {
    orderId,
    paymentStatus: 'pending',
    quote,
    customer: {
      name: body.customer.name,
      phone: body.customer.phone,
      email: body.customer.email ?? '',
      address: body.customer.address ?? '',
      notes: body.customer.notes,
      paymentMethod: body.customer.paymentMethod,
    },
    fulfillment: body.fulfillment,
    payment: {
      provider: paymentMethod.type === 'provider' ? providerName : 'manual',
      method: paymentMethod.id,
      reference,
      providerTransactionId: '',
      authorizationUrl: '',
      verifiedAt: null,
    },
    campaign: campaignRecord
      ? {
          code: campaignRecord.code,
          campaignId: campaignRecord.campaignId,
        }
      : null,
    attribution: {
      source: attributionSource,
      campaignCode: campaignRecord?.code ?? null,
      campaignId: campaignRecord?.campaignId ?? null,
    },
    riderTrackingUrl: riderTrackingUrl
      ? riderTrackingUrl.includes('{orderId}')
        ? riderTrackingUrl.replace('{orderId}', orderId)
        : `${riderTrackingUrl}?order=${encodeURIComponent(orderId)}`
      : null,
  }
  Object.defineProperty(order, 'rewardProfileId', {
    value: rewardProfileId,
    enumerable: false,
  })
  createOrderLifecycle(order)

  if (options.metadata) {
    Object.assign(order, options.metadata)
  }

  if (quote.rewardPoints > 0) {
    rewardsManager.redeem(
      body.rewardProfileId,
      quote.rewardPoints,
      `Checkout redemption for ${orderId}`,
      'customer',
    )
  }

  if (paymentMethod.type === 'provider') {
    try {
      const initialization = await paymentProvider.initialize({
        amountKobo: quote.totalKobo,
        email: body.customer.email,
        reference,
        callbackUrl: `${callbackBaseUrl}/${providerName}`,
        providerMethod: paymentMethod.providerMethod,
        customer: body.customer,
      })
      order.payment.reference = initialization.reference
      order.payment.providerTransactionId =
        initialization.providerTransactionId
      order.payment.authorizationUrl = initialization.authorizationUrl
    } catch (paymentError) {
      if (quote.rewardPoints > 0) {
        try {
          rewardsManager.adjust(
            body.rewardProfileId,
            quote.rewardPoints,
            `Restore points after payment initialization failed for ${orderId}`,
            'system',
          )
        } catch (reversalError) {
          console.error('Reward redemption reversal failed:', reversalError)
          throw new Error(
            'Payment initialization failed and the reward-point reversal could not be recorded.',
          )
        }
      }
      throw paymentError
    }
  }

  orders.set(orderId, order)
  paymentReferences.set(order.payment.reference, order)
  if (campaignRecord) {
    qrManager.recordOrder({
      code: campaignRecord.code,
      orderId,
      amountKobo: quote.totalKobo,
    })
  }
  analyticsEvents.push({
    event: 'order_completed',
    source: attributionSource,
    page: '/checkout',
    orderId,
    valueKobo: quote.totalKobo,
    occurredAt: new Date().toISOString(),
  })

  return order
}

function getPaymentMethod(id) {
  return enabledPaymentMethods().find((method) => method.id === id)
}

function processPaymentEvent(event) {
  if (
    !event ||
    typeof event.reference !== 'string' ||
    !Number.isInteger(event.amountKobo) ||
    event.amountKobo < 0
  ) {
    throw new ValidationError('Payment event is invalid.')
  }
  if (paymentEvents.has(event.eventId)) {
    return orders.get(paymentEvents.get(event.eventId))
  }
  const order = paymentReferences.get(event.reference)
  if (!order) {
    throw new ValidationError('Payment reference is not recognized.')
  }
  if (event.currency !== 'NGN') {
    throw new ValidationError('Payment currency is not NGN.')
  }
  if (event.amountKobo !== order.quote.totalKobo) {
    throw new ValidationError('Payment amount does not match the order.')
  }
  if (event.status === 'paid') {
    order.paymentStatus = 'paid'
    order.payment.providerTransactionId = event.providerTransactionId
    order.payment.verifiedAt = new Date().toISOString()
    if (order.status === 'order_placed') {
      setOrderStatus(order, 'payment_confirmed', 'Provider payment verified')
    }
  } else if (event.status === 'failed') {
    order.paymentStatus = 'failed'
    if (order.status === 'order_placed') {
      setOrderStatus(order, 'payment_failed', 'Provider payment failed')
    }
  }
  paymentEvents.set(event.eventId, order.orderId)
  return order
}

async function reconcileOrder(orderId) {
  const order = orders.get(orderId)
  if (!order) {
    throw new ValidationError('Order was not found.')
  }
  if (order.payment.provider !== providerName) {
    throw new ValidationError('The order payment provider is not configured.')
  }
  const verification = await paymentProvider.verify({
    reference: order.payment.reference,
    providerTransactionId: order.payment.providerTransactionId,
    amountKobo: order.quote.totalKobo,
  })
  if (verification.reference !== order.payment.reference) {
    throw new ValidationError('The provider reference does not match.')
  }
  if (
    verification.currency !== 'NGN' ||
    verification.amountKobo !== order.quote.totalKobo
  ) {
    throw new ValidationError('The provider amount does not match.')
  }
  return processPaymentEvent({
    eventId: `reconcile:${order.orderId}:${verification.providerTransactionId}:${verification.status}`,
    reference: verification.reference,
    providerTransactionId: verification.providerTransactionId,
    amountKobo: verification.amountKobo,
    currency: verification.currency,
    status: verification.status,
  })
}

function requireAdmin(request, response, next) {
  const adminToken = process.env.HAVEN_ADMIN_TOKEN
  if (!adminToken) {
    response.status(503).json({
      error: 'Administrative payment access is not configured.',
    })
    return
  }
  if (request.get('x-haven-admin-token') !== adminToken) {
    response.status(401).json({ error: 'Administrative access denied.' })
    return
  }
  next()
}

app.get('/api/analytics/report', requireAdmin, (_request, response) => {
  const report = {
    totalEvents: analyticsEvents.length,
    organicLanding: analyticsEvents.filter(
      (event) => event.event === 'organic_landing',
    ).length,
    menuViews: analyticsEvents.filter(
      (event) => event.event === 'menu_view',
    ).length,
    addToCartEvents: analyticsEvents.filter(
      (event) => event.event === 'add_to_cart',
    ).length,
    completedOrders: analyticsEvents.filter(
      (event) => event.event === 'order_completed',
    ).length,
    attributedSalesKobo: analyticsEvents
      .filter((event) => event.event === 'order_completed')
      .reduce((sum, event) => sum + (event.valueKobo ?? 0), 0),
    sourceBreakdown: {
      qr: analyticsEvents.filter(
        (event) =>
          event.event === 'order_completed' && event.source === 'qr',
      ).length,
      organicSearch: analyticsEvents.filter(
        (event) =>
          event.event === 'order_completed' &&
          event.source === 'organic_search',
      ).length,
      direct: analyticsEvents.filter(
        (event) =>
          event.event === 'order_completed' && event.source === 'direct',
      ).length,
      unknown: analyticsEvents.filter(
        (event) =>
          event.event === 'order_completed' && event.source === 'unknown',
      ).length,
    },
  }
  response.json({ report })
})

app.get('/api/qr/admin/codes', requireAdmin, (_request, response) => {
  response.json({ codes: qrManager.list() })
})

app.post('/api/qr/admin/codes', requireAdmin, (request, response) => {
  try {
    const record = qrManager.create(request.body)
    response.status(201).json({ code: record })
  } catch (error) {
    response.status(400).json({
      error:
        error instanceof Error
          ? error.message
          : 'QR code could not be created.',
    })
  }
})

app.patch('/api/qr/admin/codes/:id', requireAdmin, (request, response) => {
  try {
    const record = qrManager.update(request.params.id, request.body)
    response.json({ code: record })
  } catch (error) {
    response.status(400).json({
      error:
        error instanceof Error
          ? error.message
          : 'QR code could not be updated.',
    })
  }
})

app.get('/api/qr/admin/codes/:id/svg', requireAdmin, async (request, response) => {
  try {
    const svg = await qrManager.svg(request.params.id)
    response
      .type('image/svg+xml')
      .set(
        'Content-Disposition',
        `attachment; filename="${request.params.id}.svg"`,
      )
      .send(svg)
  } catch (error) {
    response.status(404).json({
      error:
        error instanceof Error
          ? error.message
          : 'QR SVG could not be generated.',
    })
  }
})

app.get('/api/qr/admin/codes/:id/png', requireAdmin, async (request, response) => {
  try {
    const png = await qrManager.png(request.params.id)
    response
      .type('image/png')
      .set(
        'Content-Disposition',
        `attachment; filename="${request.params.id}.png"`,
      )
      .send(png)
  } catch (error) {
    response.status(404).json({
      error:
        error instanceof Error
          ? error.message
          : 'QR PNG could not be generated.',
    })
  }
})

app.get('/api/qr/admin/report', requireAdmin, (_request, response) => {
  response.json({ report: qrManager.report() })
})

app.get('/api/checkout/config', (_request, response) => {
  response.json(publicConfig())
})

app.post('/api/checkout/quote', (request, response) => {
  try {
    response.json({ quote: buildQuote(request.body) })
  } catch (error) {
    if (error instanceof ValidationError) {
      response
        .status(error.code === 'unavailable_item' ? 409 : 400)
        .json({ error: error.message, code: error.code })
      return
    }
    console.error(error)
    response.status(500).json({ error: 'The checkout total could not be calculated.' })
  }
})

app.post('/api/checkout/order', async (request, response) => {
  try {
    const requestHash = createHash('sha256')
      .update(JSON.stringify(request.body))
      .digest('hex')
    const idempotencyKey = request.get('idempotency-key')
    if (idempotencyKey && idempotentOrders.has(idempotencyKey)) {
      const existing = idempotentOrders.get(idempotencyKey)
      if (existing.requestHash !== requestHash) {
        response.status(409).json({
          error: 'This idempotency key was used for a different order.',
        })
        return
      }
      response.status(200).json({ order: existing.order })
      return
    }

    const campaignCode = parseCookies(request.headers.cookie).haven_campaign
    const order = await createOrderRecord(request.body, { campaignCode })
    if (idempotencyKey) {
      idempotentOrders.set(idempotencyKey, {
        requestHash,
        order,
      })
    }
    response.status(201).json({ order })
  } catch (error) {
    if (error instanceof ValidationError) {
      response
        .status(error.code === 'unavailable_item' ? 409 : 400)
        .json({ error: error.message, code: error.code })
      return
    }
    console.error(error)
    response.status(500).json({ error: 'The order could not be submitted.' })
  }
})

app.get('/api/payments/status/:orderId', (request, response) => {
  const order = orders.get(request.params.orderId)
  if (!order) {
    response.status(404).json({ error: 'Order was not found.' })
    return
  }
  response.json({
    orderId: order.orderId,
    status: order.status,
    paymentStatus: order.paymentStatus,
    refundStatus: order.payment.refundStatus ?? null,
  })
})

app.get('/api/orders/:orderId', (request, response) => {
    const order = orders.get(request.params.orderId)
    if (!order) {
      response.status(404).json({ error: 'Order was not found.' })
      return
    }
    response.json(publicOrderStatus(order))
})

app.post(
    '/api/orders/:orderId/status',
    requireAdmin,
    (request, response) => {
      try {
        const order = orders.get(request.params.orderId)
        if (!order) {
          throw new ValidationError('Order was not found.')
        }
        const allowedStatuses = [
          'accepted',
          'preparing',
          'ready',
          'out_for_delivery',
          'delivered',
          'ready_for_pickup',
          'collected',
          'served',
          'cancelled',
          'rejected',
        ]
        if (!allowedStatuses.includes(request.body.status)) {
          throw new ValidationError('This order status is not allowed.')
        }
        setOrderStatus(
          order,
          request.body.status,
          typeof request.body.reason === 'string'
            ? request.body.reason
            : '',
          'admin',
        )
        response.json(publicOrderStatus(order))
      } catch (error) {
        if (error instanceof ValidationError) {
          response.status(400).json({ error: error.message })
          return
        }
        console.error(error)
        response.status(409).json({ error: error.message })
      }
    },
)

app.get('/api/payments/callback/:provider', async (request, response) => {
  let paymentReturnUrl = ''
  try {
    if (request.params.provider !== providerName) {
      throw new ValidationError('The callback provider is not configured.')
    }
    const reference =
      request.query.reference ??
      request.query.tx_ref ??
      request.query.txRef
    const providerTransactionId =
      request.query.transaction_id ??
      request.query.transactionId ??
      ''
    const order = paymentReferences.get(String(reference))
    if (!order) {
      throw new ValidationError('Payment reference is not recognized.')
    }
    paymentReturnUrl = order.paymentReturnUrl ?? ''
    const verification = await paymentProvider.verify({
      reference: String(reference),
      providerTransactionId: String(providerTransactionId),
      amountKobo: order.quote.totalKobo,
    })
    processPaymentEvent({
      eventId: `callback:${order.orderId}:${verification.providerTransactionId}:${verification.status}`,
      reference: verification.reference,
      providerTransactionId: verification.providerTransactionId,
      amountKobo: verification.amountKobo,
      currency: verification.currency,
      status: verification.status,
    })
    response.redirect(
      paymentReturnUrl ||
        `${frontendUrl}/checkout?payment=verified&order=${encodeURIComponent(order.orderId)}`,
    )
  } catch (error) {
    console.error(error)
    response.redirect(
      paymentReturnUrl || `${frontendUrl}/checkout?payment=failed`,
    )
  }
})

app.post(
  '/api/payments/reconcile/:orderId',
  requireAdmin,
  async (request, response) => {
    try {
      const order = await reconcileOrder(request.params.orderId)
      response.json({
        orderId: order.orderId,
        paymentStatus: order.paymentStatus,
        status: order.status,
      })
    } catch (error) {
      if (error instanceof ValidationError) {
        response.status(400).json({ error: error.message })
        return
      }
      console.error(error)
      response.status(500).json({
        error: 'The payment could not be reconciled.',
      })
    }
  },
)

app.post('/api/payments/refund', requireAdmin, async (request, response) => {
  try {
    const order = orders.get(request.body.orderId)
    if (!order) {
      throw new ValidationError('Order was not found.')
    }
    if (order.paymentStatus !== 'paid') {
      throw new ValidationError('Only a paid order can be refunded.')
    }
    const amountKobo =
      request.body.amountKobo === undefined
        ? order.quote.totalKobo
        : request.body.amountKobo
    if (
      !Number.isInteger(amountKobo) ||
      amountKobo < 1 ||
      amountKobo > order.quote.totalKobo
    ) {
      throw new ValidationError('Refund amount is invalid.')
    }
    const refundKey = request.get('idempotency-key')
    if (refundKey && order.payment.refunds?.[refundKey]) {
      response.json({ refund: order.payment.refunds[refundKey] })
      return
    }
    const result = await paymentProvider.refund({
      providerTransactionId: order.payment.providerTransactionId,
      amountKobo,
      reason:
        typeof request.body.reason === 'string'
          ? request.body.reason
          : 'Customer refund',
    })
    const refund = {
      providerRefundId: result.providerRefundId,
      amountKobo,
      status: result.status,
      requestedAt: new Date().toISOString(),
    }
    order.payment.refunds ??= {}
    if (refundKey) order.payment.refunds[refundKey] = refund
    order.payment.refundStatus = result.status
    if (result.status === 'refunded') {
      order.paymentStatus =
        amountKobo === order.quote.totalKobo
          ? 'refunded'
          : 'partially_refunded'
      setOrderStatus(
        order,
        amountKobo === order.quote.totalKobo
          ? 'refunded'
          : 'partially_refunded',
        'Provider refund completed',
        'admin',
      )
    } else {
      setOrderStatus(order, 'refund_pending', 'Refund requested', 'admin')
      order.paymentStatus = 'refund_pending'
    }
    response.status(201).json({ refund })
  } catch (error) {
    if (error instanceof ValidationError) {
      response.status(400).json({ error: error.message })
      return
    }
    console.error(error)
    response.status(500).json({ error: 'The refund could not be submitted.' })
  }
})

const dist = join(root, 'dist')
app.use(express.static(dist))
app.use((request, response, next) => {
  if (
    request.method === 'GET' &&
    request.accepts('html') &&
    !request.path.startsWith('/api/')
  ) {
    response
      .status(404)
      .set('X-Robots-Tag', 'noindex,nofollow')
      .send(seoManager.notFoundHtml())
    return
  }
  next()
})

app.listen(port, () => {
  console.log(`Haven checkout server listening on http://localhost:${port}`)
})

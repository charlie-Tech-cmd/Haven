import express from 'express'
import { rateLimit } from 'express-rate-limit'
import multer from 'multer'
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join, resolve } from 'node:path'
import {
  createHash,
  randomBytes,
  randomUUID,
  timingSafeEqual,
} from 'node:crypto'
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
import { createAdminManager } from './server/admin-manager.js'
import { createMediaStorage } from './server/media-storage.js'

const app = express()
const port = Number(process.env.PORT ?? 3001)
const root = dirname(fileURLToPath(import.meta.url))

function readPositiveLimit(name, fallback, maximum = 10000) {
  const raw = process.env[name]
  if (raw === undefined) return fallback
  const value = Number(raw)
  if (!Number.isSafeInteger(value) || value < 1 || value > maximum) {
    throw new Error(`${name} must be an integer between 1 and ${maximum}.`)
  }
  return value
}

const trustedProxyHops = Number(process.env.HAVEN_TRUST_PROXY_HOPS ?? 0)
if (
  !Number.isSafeInteger(trustedProxyHops) ||
  trustedProxyHops < 0 ||
  trustedProxyHops > 10
) {
  throw new Error('HAVEN_TRUST_PROXY_HOPS must be an integer between 0 and 10.')
}
if (trustedProxyHops > 0) app.set('trust proxy', trustedProxyHops)
app.disable('x-powered-by')
app.use((_request, response, next) => {
  response.set({
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  })
  next()
})
const apiRateLimit = rateLimit({
  windowMs: 60_000,
  limit: readPositiveLimit('HAVEN_API_RATE_LIMIT_MAX', 120),
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  handler: (_request, response) => {
    response.status(429).json({ error: 'Too many requests. Please try again later.' })
  },
})
const qrRateLimit = rateLimit({
  windowMs: 60_000,
  limit: readPositiveLimit('HAVEN_QR_RATE_LIMIT_MAX', 60),
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  handler: (_request, response) => {
    response.status(429).json({ error: 'Too many requests. Please try again later.' })
  },
})
const checkoutRateLimit = rateLimit({
  windowMs: 60_000,
  limit: readPositiveLimit('HAVEN_CHECKOUT_RATE_LIMIT_MAX', 20),
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  handler: (_request, response) => {
    response.status(429).json({ error: 'Too many requests. Please try again later.' })
  },
})
app.use('/api', apiRateLimit)
app.use('/qr', qrRateLimit)
app.use('/api', (_request, response, next) => {
  response.set('Cache-Control', 'no-store')
  next()
})
const dataDirectory = process.env.HAVEN_DATA_DIR
  ? resolve(process.env.HAVEN_DATA_DIR)
  : join(root, 'server', 'data')
const mediaDirectory = process.env.HAVEN_MEDIA_DIR
  ? resolve(process.env.HAVEN_MEDIA_DIR)
  : join(root, 'server', 'media')
const mediaImageBytes = readPositiveLimit(
  'HAVEN_MEDIA_IMAGE_MAX_BYTES',
  20 * 1024 * 1024,
  50 * 1024 * 1024,
)
const mediaVideoBytes = readPositiveLimit(
  'HAVEN_MEDIA_VIDEO_MAX_BYTES',
  50 * 1024 * 1024,
  100 * 1024 * 1024,
)
const mediaStorage = createMediaStorage({
  env: process.env,
  mediaDirectory,
  imageBytes: mediaImageBytes,
  videoBytes: mediaVideoBytes,
})
const mediaUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: mediaVideoBytes,
    files: 1,
  },
  fileFilter: (_request, file, callback) => {
    if (
      ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'video/mp4', 'video/webm'].includes(
        file.mimetype,
      )
    ) {
      callback(null, true)
      return
    }
    callback(new Error('Only JPEG, PNG, WebP, GIF, MP4 and WebM media are allowed.'))
  },
})
const catalog = JSON.parse(
  readFileSync(join(root, 'server', 'catalog.json'), 'utf8'),
)
const configuredMoments = JSON.parse(
  readFileSync(join(root, 'server', 'moments.json'), 'utf8'),
)
const moments = configuredMoments.map((moment) => ({
  ...moment,
  id: moment.slug,
  active: true,
  suggestedExtraIds: [],
  scheduledService: false,
}))
const redirectRules = JSON.parse(
  readFileSync(join(root, 'server', 'redirects.json'), 'utf8'),
)
const siteDefaults = JSON.parse(
  readFileSync(join(root, 'server', 'site-defaults.json'), 'utf8'),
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
const reservationsEnabled =
  tableEnabled && process.env.HAVEN_RESERVATIONS_ENABLED === 'true'
config.tableEnabled = tableEnabled
config.reservationsEnabled = reservationsEnabled
const adminManager = createAdminManager({
  filePath: join(dataDirectory, 'restaurant-admin.json'),
  staffFilePath: join(dataDirectory, 'restaurant-staff.json'),
  adminToken: process.env.HAVEN_ADMIN_TOKEN ?? '',
  initialState: {
    site: siteDefaults,
    menuItems: catalog,
    moments,
  },
  reservationsEnabled,
})
const persistedSite = adminManager.getSite()
catalog.splice(0, catalog.length, ...persistedSite.menuItems)
moments.splice(
  0,
  moments.length,
  ...persistedSite.moments.map((moment) => ({ ...moment, slug: moment.id })),
)
const orders = new Map()
const orderAccessTokens = new Map()
const paymentReferences = new Map()
const paymentEvents = new Map()
const idempotentOrders = new Map()
const refundRequests = new Map()
const feedbacks = new Map(
  adminManager.listFeedback().map((entry) => [entry.id, entry]),
)
const analyticsEvents = adminManager
  .analyticsEvents()
  .filter(
    (event) =>
      event.event !== 'order_completed' ||
      event.verifiedBy === 'order_lifecycle',
  )
const analyticsEventIds = new Set(
  analyticsEvents.map((event) => event.eventId).filter(Boolean),
)
const analyticsOrders = new Set(
  analyticsEvents
    .filter((event) => event.event === 'order_completed')
    .map((event) => event.orderId)
    .filter(Boolean),
)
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
seoManager.update(persistedSite.site)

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
  if (
    ['delivered', 'collected', 'served'].includes(status) &&
    !analyticsOrders.has(order.orderId)
  ) {
    const event = {
      event: 'order_completed',
      eventId: randomUUID(),
      source: order.attribution?.source ?? 'unknown',
      page: '/checkout',
      orderId: order.orderId,
      valueKobo: order.quote.totalKobo,
      verifiedBy: 'order_lifecycle',
      occurredAt: new Date().toISOString(),
    }
    try {
      adminManager.recordAnalyticsEvent(event)
      analyticsEvents.push(event)
      analyticsEventIds.add(event.eventId)
      analyticsOrders.add(order.orderId)
      if (order.campaign?.code) {
        qrManager.recordOrder({
          code: order.campaign.code,
          orderId: order.orderId,
          amountKobo: order.quote.totalKobo,
        })
      }
    } catch (error) {
      console.error('Order completion analytics could not be recorded:', error)
    }
  }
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

app.post(
  '/api/admin/media',
  requirePermission('menu'),
  mediaUpload.single('media'),
  async (request, response) => {
    try {
      const media = await mediaStorage.save(request.file)
      recordAdminAudit(request, 'media.uploaded', media.filename)
      response.status(201).json(media)
    } catch (error) {
      response.status(400).json({
        error:
          error instanceof Error ? error.message : 'Media could not be uploaded.',
      })
    }
  },
)

app.use('/api/admin/media', (error, _request, response, next) => {
  if (error instanceof multer.MulterError || error instanceof Error) {
    response.status(400).json({
      error: error.message || 'Media could not be uploaded.',
    })
    return
  }
  next(error)
})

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

app.get('/api/rewards/admin/rules', requirePermission('rewards'), (_request, response) => {
  response.json({ rules: config.rewardRules })
})

app.patch('/api/rewards/admin/rules', requirePermission('rewards'), (request, response) => {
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

app.get('/api/rewards/admin/ledger/:profileId', requirePermission('rewards'), (request, response) => {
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

app.post('/api/rewards/admin/issue', requirePermission('rewards'), (request, response) => {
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

app.post('/api/rewards/admin/adjust', requirePermission('rewards'), (request, response) => {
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

app.post('/api/rewards/admin/expire', requirePermission('rewards'), (request, response) => {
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

app.post('/api/analytics/event', (request, response) => {
  const allowedEvents = new Set([
    'organic_landing',
    'menu_view',
    'moment_view',
    'add_to_cart',
  ])
  const body =
    request.body && typeof request.body === 'object' && !Array.isArray(request.body)
      ? request.body
      : {}
  const event = body.event
  const eventId = body.eventId
  if (
    !allowedEvents.has(event) ||
    typeof eventId !== 'string' ||
    !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(eventId)
  ) {
    response.status(400).json({ error: 'Analytics event is invalid.' })
    return
  }
  if (analyticsEventIds.has(eventId)) {
    response.json({ recorded: false })
    return
  }
  const source = [
    'qr',
    'organic_search',
    'direct',
    'unknown',
  ].includes(body.source)
    ? body.source
    : 'unknown'
  const record = {
    event,
    eventId,
    source,
    page: publicAnalyticsPage(body.page),
    momentId:
      typeof body.momentId === 'string' &&
      moments.some((moment) => moment.id === body.momentId && moment.active)
        ? body.momentId
        : null,
    itemId:
      Number.isSafeInteger(body.itemId) &&
      catalog.some((item) => item.id === body.itemId)
        ? body.itemId
        : null,
    occurredAt: new Date().toISOString(),
  }
  try {
    const recorded = adminManager.recordAnalyticsEvent(record)
    if (recorded) {
      analyticsEventIds.add(eventId)
      analyticsEvents.push(record)
    }
    response.json({ recorded })
  } catch (error) {
    console.error(error)
    response.status(500).json({ error: 'Analytics event could not be recorded.' })
  }
})

function publicAnalyticsPage(value) {
  if (
    typeof value !== 'string' ||
    value.length > 120 ||
    !/^\/[a-z0-9/-]*$/i.test(value) ||
    value.startsWith('//')
  ) {
    return '/'
  }
  if (publicSeoRoutes.includes(value)) return value

  const segments = value.slice(1).split('/')
  if (
    segments.length === 2 &&
    segments[0] === 'menu' &&
    catalog.some((item) => item.slug === segments[1])
  ) {
    return value
  }
  if (
    segments.length === 3 &&
    segments[0] === 'menu' &&
    segments[1] === 'category' &&
    adminManager
      .getSite()
      .site.settings.categories.some(
        (category) =>
          category.toLowerCase().replace(/[^a-z0-9]+/g, '-') === segments[2],
      )
  ) {
    return value
  }
  if (
    segments.length === 2 &&
    segments[0] === 'moments' &&
    moments.some((moment) => moment.id === segments[1] && moment.active)
  ) {
    return value
  }
  return '/'
}

app.post('/api/feedback', (request, response) => {
  const name =
    typeof request.body.name === 'string' ? request.body.name.trim() : ''
  const email =
    typeof request.body.email === 'string' ? request.body.email.trim() : ''
  const feedback =
    typeof request.body.feedback === 'string'
      ? request.body.feedback.trim()
      : ''
  const campaign =
    typeof request.body.campaign === 'string'
      ? request.body.campaign.slice(0, 100)
      : null
  if (name.length < 2 || name.length > 100 || feedback.length < 5 || feedback.length > 4000) {
    response.status(400).json({ error: 'Enter a name and useful feedback.' })
    return
  }
  if (email && (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) {
    response.status(400).json({ error: 'Enter a valid email address.' })
    return
  }
  const id = `FB-${randomUUID().slice(0, 8).toUpperCase()}`
  const entry = {
    id,
    name,
    email,
    feedback,
    campaign,
    status: 'new',
    receivedAt: new Date().toISOString(),
  }
  try {
    adminManager.addFeedback(entry)
    feedbacks.set(id, entry)
    response.status(201).json({ feedbackId: id })
  } catch (error) {
    console.error(error)
    response.status(500).json({ error: 'Feedback could not be saved.' })
  }
})

class ValidationError extends Error {
  constructor(message, code = 'validation') {
    super(message)
    this.name = 'ValidationError'
    this.code = code
  }
}

function validIdempotencyKey(value) {
  return (
    typeof value === 'string' &&
    value.length >= 16 &&
    value.length <= 128 &&
    /^[a-zA-Z0-9._:-]+$/.test(value)
  )
}

function hasOrderAccess(request, order) {
  const supplied = request.get('x-haven-order-token')
  const expectedHash = orderAccessTokens.get(order.orderId)
  if (
    typeof supplied !== 'string' ||
    supplied.length !== 64 ||
    !expectedHash ||
    !/^[a-f0-9]{64}$/i.test(supplied)
  ) {
    return false
  }
  const suppliedHash = createHash('sha256').update(supplied).digest()
  const expectedBuffer = Buffer.from(expectedHash, 'hex')
  return timingSafeEqual(suppliedHash, expectedBuffer)
}

function publicConfig() {
  const activeZones = activeDeliveryZones()
  const deliveryZones = activeZones
    .map(({ id, name, feeKobo }) => ({ id, name, feeKobo }))
  return {
    deliveryEnabled: config.deliveryEnabled && activeZones.length > 0,
    pickupEnabled: config.pickupEnabled,
    scheduledEnabled: config.scheduledEnabled,
    giftEnabled: config.giftEnabled,
    groupEnabled: config.groupEnabled,
    rewardsEnabled: config.rewardsEnabled,
    tableEnabled: config.tableEnabled,
    deliveryZones,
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

function activeDeliveryZones() {
  return (adminManager.getSite().site.settings.deliveryZones ?? []).filter(
    (zone) => zone.active,
  )
}

function validateFulfillment(fulfillment) {
  if (
    !fulfillment ||
    typeof fulfillment !== 'object' ||
    Array.isArray(fulfillment) ||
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
  if (fulfillment.type === 'delivery') {
    const activeZones = activeDeliveryZones()
    if (activeZones.length === 0) {
      throw new ValidationError(
        'Delivery is unavailable until verified delivery zones are configured.',
      )
    }
    if (!activeZones.some((zone) => zone.id === fulfillment.deliveryZoneId)) {
      throw new ValidationError('Choose a currently available delivery zone.')
    }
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
      fulfillment.tableId.trim().length < 1 ||
      fulfillment.tableId.length > 80 ||
      !/^[a-zA-Z0-9_-]+$/.test(fulfillment.tableId))
  ) {
    throw new ValidationError('A valid table identifier is required.')
  }
  if (fulfillment.scheduledAt) {
    if (!config.scheduledEnabled) {
      throw new ValidationError('Scheduled orders are not currently enabled.')
    }
    if (
      typeof fulfillment.scheduledAt !== 'string' ||
      fulfillment.scheduledAt.length > 40
    ) {
      throw new ValidationError('Choose a valid future date and time.')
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
    if (
      entry.extras.length > 20 ||
      entry.extras.some((extraId) => typeof extraId !== 'string')
    ) {
      throw new ValidationError('A basket item has invalid extras.')
    }
    if (new Set(entry.extras).size !== entry.extras.length) {
      throw new ValidationError('Duplicate extras are not allowed.')
    }
    if (
      !entry.modifiers ||
      typeof entry.modifiers !== 'object' ||
      Array.isArray(entry.modifiers) ||
      Object.keys(entry.modifiers).length > 20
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
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new ValidationError('Checkout details are invalid.')
  }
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
    if (!Number.isSafeInteger(subtotalKobo)) {
      throw new ValidationError('The basket total is invalid.')
    }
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
    const discount =
      adminManager.promotionForCode(code) ??
      config.discountCodes.find((candidate) => candidate.code === code)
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

  const deliveryZone =
    body.fulfillment.type === 'delivery'
      ? activeDeliveryZones().find(
          (zone) => zone.id === body.fulfillment.deliveryZoneId,
        )
      : undefined
  const deliveryFeeKobo =
    body.fulfillment.type === 'delivery'
      ? deliveryZone?.feeKobo ?? config.deliveryFeeKobo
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
  if (!customer || typeof customer !== 'object' || Array.isArray(customer)) {
    throw new ValidationError('Customer information is required.')
  }
  if (
    typeof customer.name !== 'string' ||
    customer.name.trim().length < 2 ||
    customer.name.trim().length > 120 ||
    containsControlCharacters(customer.name)
  ) {
    throw new ValidationError('Enter a valid customer name.')
  }
  if (
    typeof customer.phone !== 'string' ||
    customer.phone.length > 32 ||
    !/^[+()\d\s-]+$/.test(customer.phone) ||
    customer.phone.replace(/\D/g, '').length < 7 ||
    customer.phone.replace(/\D/g, '').length > 15
  ) {
    throw new ValidationError('Enter a valid contact number.')
  }
  const method = enabledPaymentMethods().find(
    (candidate) => candidate.id === customer.paymentMethod,
  )
  if (
    customer.email &&
    (typeof customer.email !== 'string' ||
      customer.email.length > 254 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customer.email))
  ) {
    throw new ValidationError('Enter a valid email address.')
  }
  if (
    method?.type === 'provider' &&
    (typeof customer.email !== 'string' ||
      customer.email.length > 254 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customer.email))
  ) {
    throw new ValidationError(
      'A valid email address is required for provider payments.',
    )
  }
  if (
    fulfillment.type === 'delivery' &&
    (typeof customer.address !== 'string' ||
      customer.address.trim().length < 5 ||
      customer.address.length > 500 ||
      containsControlCharacters(customer.address, true))
  ) {
    throw new ValidationError('Enter a valid delivery address.')
  }
  if (
    typeof customer.notes !== 'string' ||
    customer.notes.length > 1000 ||
    containsControlCharacters(customer.notes, true)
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

function containsControlCharacters(value, allowLineBreaks = false) {
  for (const character of value) {
    const code = character.codePointAt(0)
    if (
      code === 127 ||
      (code !== undefined &&
        code < 32 &&
        !(allowLineBreaks && [9, 10, 13].includes(code)))
    ) {
      return true
    }
  }
  return false
}

async function createOrderRecord(body, options = {}) {
  validateFulfillment(body.fulfillment)
  validateCustomer(body.customer, body.fulfillment)
  const quote = buildQuote(body)
  const orderId = `HAV-${randomUUID().replaceAll('-', '').slice(0, 16).toUpperCase()}`
  const trackingToken = randomBytes(32).toString('hex')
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
    createdAt: new Date().toISOString(),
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
  Object.defineProperty(order, 'trackingToken', {
    value: trackingToken,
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
  orderAccessTokens.set(
    orderId,
    createHash('sha256').update(trackingToken).digest('hex'),
  )
  paymentReferences.set(order.payment.reference, order)

  return order
}

function getPaymentMethod(id) {
  return enabledPaymentMethods().find((method) => method.id === id)
}

function processPaymentEvent(event) {
  if (
    !event ||
    typeof event.eventId !== 'string' ||
    event.eventId.length < 1 ||
    event.eventId.length > 200 ||
    typeof event.reference !== 'string' ||
    typeof event.providerTransactionId !== 'string' ||
    !Number.isInteger(event.amountKobo) ||
    event.amountKobo < 0 ||
    !['paid', 'failed'].includes(event.status)
  ) {
    throw new ValidationError('Payment event is invalid.')
  }
  const eventHash = createHash('sha256')
    .update(
      JSON.stringify({
        reference: event.reference,
        providerTransactionId: event.providerTransactionId,
        amountKobo: event.amountKobo,
        currency: event.currency,
        status: event.status,
      }),
    )
    .digest('hex')
  if (paymentEvents.has(event.eventId)) {
    const previous = paymentEvents.get(event.eventId)
    if (previous.eventHash !== eventHash) {
      throw new ValidationError(
        'A payment event identifier was reused with different payment details.',
      )
    }
    return orders.get(previous.orderId)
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
  paymentEvents.set(event.eventId, { orderId: order.orderId, eventHash })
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

function requirePermission(permission) {
  return (request, response, next) => {
    if (!process.env.HAVEN_ADMIN_TOKEN) {
      response.status(503).json({
        error: 'Administrative access is not configured.',
      })
      return
    }
    const access = adminManager.authorize(
      request.get('x-haven-admin-token'),
      permission,
    )
    if (!access.authorized) {
      response
        .status(access.permissions.length > 0 ? 403 : 401)
        .json({ error: 'Administrative access denied for this operation.' })
      return
    }
    request.adminAccess = access
    next()
  }
}

function requireAnyPermission(...permissions) {
  return (request, response, next) => {
    if (!process.env.HAVEN_ADMIN_TOKEN) {
      response.status(503).json({
        error: 'Administrative access is not configured.',
      })
      return
    }
    const access = adminManager.authorize(
      request.get('x-haven-admin-token'),
    )
    if (
      !access.authorized ||
      (!access.isOwner &&
        !permissions.some((permission) =>
          access.permissions.includes(permission),
        ))
    ) {
      response
        .status(access.permissions.length > 0 ? 403 : 401)
        .json({ error: 'Administrative access denied for this operation.' })
      return
    }
    request.adminAccess = access
    next()
  }
}

function requireAdmin(request, response, next) {
  return requirePermission('admin')(request, response, next)
}

function recordAdminAudit(request, action, resourceId = '') {
  adminManager.recordAuditEvent({
    actor: request.adminAccess.isOwner
      ? 'owner'
      : request.adminAccess.staffId,
    action,
    resourceId,
  })
}

function applyPublishedSite(content) {
  catalog.splice(0, catalog.length, ...content.menuItems)
  moments.splice(
    0,
    moments.length,
    ...content.moments.map((moment) => ({ ...moment, slug: moment.id })),
  )
  seoManager.update(content.site)
}

function completedOrder(order) {
  return ['delivered', 'collected', 'served'].includes(order.status)
}

function orderLineItems(order) {
  return (order.quote.items ?? []).map((line) => {
    const menuItem = catalog.find((item) => item.id === line.itemId)
    return {
      itemId: line.itemId,
      name: line.name,
      quantity: line.quantity,
      extras: (line.extras ?? []).map(
        (extraId) =>
          menuItem?.extras.find((extra) => extra.id === extraId)?.name ??
          extraId,
      ),
      modifiers: Object.entries(line.modifiers ?? {}).map(
        ([modifierId, option]) => {
          const modifier = menuItem?.modifiers.find(
            (candidate) => candidate.id === modifierId,
          )
          return `${modifier?.name ?? modifierId}: ${option}`
        },
      ),
      preparationMinutes: menuItem?.preparationMinutes ?? null,
      lineTotalKobo: line.lineTotalKobo,
    }
  })
}

function adminOrder(order) {
  return {
    orderId: order.orderId,
    createdAt: order.createdAt ?? order.statusHistory?.[0]?.occurredAt ?? '',
    status: order.status,
    paymentStatus: order.paymentStatus,
    paymentMethod: order.payment.method,
    paymentProvider: order.payment.provider,
    fulfillment: order.fulfillment,
    customer: order.customer,
    items: orderLineItems(order),
    notes: order.customer.notes,
    quote: order.quote,
    refunds: Object.values(order.payment.refunds ?? {}),
    attribution: order.attribution,
    statusHistory: order.statusHistory,
  }
}

function kitchenOrder(order) {
  return {
    orderNumber: order.orderId,
    orderedAt: order.createdAt ?? order.statusHistory?.[0]?.occurredAt ?? '',
    items: orderLineItems(order),
    specialInstructions: order.customer.notes,
    preparationEstimateMinutes: Math.max(
      0,
      ...orderLineItems(order).map((item) => item.preparationMinutes ?? 0),
    ),
    currentStatus: order.status,
    fulfillmentType: order.fulfillment.type,
  }
}

function refundAmount(order) {
  return Object.values(order.payment.refunds ?? {})
    .filter((refund) => refund.status === 'refunded')
    .reduce((sum, refund) => sum + refund.amountKobo, 0)
}

function operationalReport() {
  const allOrders = [...orders.values()]
  const fulfilledOrders = allOrders.filter(completedOrder)
  const discountsKobo = fulfilledOrders.reduce(
    (sum, order) =>
      sum + order.quote.discountKobo + order.quote.rewardDiscountKobo,
    0,
  )
  const grossSalesKobo = fulfilledOrders.reduce(
    (sum, order) => sum + order.quote.subtotalKobo,
    0,
  )
  const refundsKobo = allOrders.reduce(
    (sum, order) => sum + refundAmount(order),
    0,
  )
  const feesKobo = fulfilledOrders.reduce(
    (sum, order) =>
      sum + order.quote.deliveryFeeKobo + order.quote.serviceFeeKobo,
    0,
  )
  const popularItems = new Map()
  for (const order of fulfilledOrders) {
    for (const line of order.quote.items) {
      const current = popularItems.get(line.itemId) ?? {
        itemId: line.itemId,
        name: line.name,
        quantity: 0,
        salesKobo: 0,
      }
      current.quantity += line.quantity
      current.salesKobo += line.lineTotalKobo
      popularItems.set(line.itemId, current)
    }
  }
  const customerOrders = new Map()
  for (const order of fulfilledOrders) {
    const key = (order.customer.email || order.customer.phone)
      .trim()
      .toLowerCase()
    if (key) customerOrders.set(key, (customerOrders.get(key) ?? 0) + 1)
  }
  const repeatedCustomers = [...customerOrders.values()].filter(
    (count) => count > 1,
  ).length
  const payments = {}
  for (const order of allOrders) {
    const method = order.payment.method
    payments[method] ??= {
      orderCount: 0,
      paidKobo: 0,
      pendingKobo: 0,
      refundedKobo: 0,
    }
    payments[method].orderCount += 1
    if (order.paymentStatus === 'paid') {
      payments[method].paidKobo += order.quote.totalKobo
    } else if (['pending', 'refund_pending'].includes(order.paymentStatus)) {
      payments[method].pendingKobo += order.quote.totalKobo
    }
    payments[method].refundedKobo += refundAmount(order)
  }
  const momentViews = new Map()
  for (const event of analyticsEvents) {
    if (event.event === 'moment_view' && event.momentId) {
      momentViews.set(
        event.momentId,
        (momentViews.get(event.momentId) ?? 0) + 1,
      )
    }
  }
  const feedback = [...feedbacks.values()]
  const organicLandingVisits = analyticsEvents.filter(
    (event) =>
      event.event === 'organic_landing' &&
      event.source === 'organic_search',
  ).length
  const organicCompletedOrders = fulfilledOrders.filter(
    (order) => order.attribution?.source === 'organic_search',
  ).length
  return {
    orders: allOrders.length,
    fulfilledOrders: fulfilledOrders.length,
    averageOrderValueKobo: fulfilledOrders.length
      ? Math.round(grossSalesKobo / fulfilledOrders.length)
      : 0,
    grossSalesKobo,
    discountsKobo,
    feesKobo,
    refundsKobo,
    netSalesKobo: grossSalesKobo - discountsKobo - refundsKobo,
    netCollectedKobo:
      allOrders
        .filter((order) => order.paymentStatus === 'paid')
        .reduce((sum, order) => sum + order.quote.totalKobo, 0) -
      refundsKobo,
    popularItems: [...popularItems.values()]
      .sort((left, right) => right.quantity - left.quantity)
      .slice(0, 10),
    repeatCustomers: repeatedCustomers,
    payments,
    cancellations: allOrders.filter((order) => order.status === 'cancelled')
      .length,
    rejectedOrders: allOrders.filter((order) => order.status === 'rejected')
      .length,
    feedback: {
      received: feedback.length,
      new: feedback.filter((entry) => entry.status === 'new').length,
      reviewed: feedback.filter((entry) => entry.status === 'reviewed').length,
      resolved: feedback.filter((entry) => entry.status === 'resolved').length,
    },
    havenMoments: adminManager
      .getSite()
      .moments.map((moment) => ({
        id: moment.id,
        title: moment.title,
        views: momentViews.get(moment.id) ?? 0,
      })),
    qrCampaigns: qrManager.report(),
    organicSearch: {
      landingVisits: organicLandingVisits,
      menuViews: analyticsEvents.filter(
        (event) =>
          event.event === 'menu_view' &&
          event.source === 'organic_search',
      ).length,
      completedOrders: organicCompletedOrders,
      conversionRatePercent: organicLandingVisits
        ? Math.round((organicCompletedOrders / organicLandingVisits) * 100)
        : 0,
    },
    events: {
      total: analyticsEvents.length,
      organicLanding: analyticsEvents.filter(
        (event) => event.event === 'organic_landing',
      ).length,
      menuViews: analyticsEvents.filter((event) => event.event === 'menu_view')
        .length,
      momentViews: analyticsEvents.filter(
        (event) => event.event === 'moment_view',
      ).length,
      addToCart: analyticsEvents.filter(
        (event) => event.event === 'add_to_cart',
      ).length,
    },
  }
}

app.get('/api/admin/session', (request, response) => {
  if (!process.env.HAVEN_ADMIN_TOKEN) {
    response.status(503).json({ error: 'Administrative access is not configured.' })
    return
  }
  const access = adminManager.authorize(request.get('x-haven-admin-token'))
  if (!access.authorized) {
    response.status(401).json({ error: 'Administrative access denied.' })
    return
  }
  response.json({
    isOwner: access.isOwner,
    permissions: access.permissions,
    staffId: access.staffId,
  })
})

app.get('/api/admin/audit', requirePermission('settings'), (_request, response) => {
  response.json({ events: adminManager.auditEvents() })
})

app.get('/api/site', (_request, response) => {
  const content = adminManager.getSite()
  const now = Date.now()
  response.json({
    ...content,
    site: {
      ...content.site,
      policies: content.site.policies.published
        ? content.site.policies
        : { published: false },
    },
    promotions: content.site.settings.optionalServices.promotions
      ? content.promotions.filter(
          (promotion) =>
            promotion.active &&
            (!promotion.startAt || Date.parse(promotion.startAt) <= now) &&
            (!promotion.endAt || Date.parse(promotion.endAt) > now),
        )
      : [],
  })
})

app.get(
  '/api/admin/site',
  requireAnyPermission('menu', 'moments', 'seo', 'settings'),
  (_request, response) => {
    response.json(adminManager.getSite())
  },
)

app.put('/api/admin/site', requireAdmin, (request, response) => {
  try {
    const content = adminManager.updateSite(request.body)
    applyPublishedSite(content)
    recordAdminAudit(request, 'site.updated')
    response.json(content)
  } catch (error) {
    response.status(400).json({
      error: error instanceof Error ? error.message : 'Site content is invalid.',
    })
  }
})

const siteSectionPermissions = {
  brand: 'seo',
  menu: 'menu',
  moments: 'moments',
  settings: 'settings',
  seo: 'seo',
  policies: 'settings',
}

app.patch(
  '/api/admin/site/:section',
  (request, response, next) => {
    const permission = siteSectionPermissions[request.params.section]
    if (!permission) {
      response.status(404).json({ error: 'Site section was not found.' })
      return
    }
    return requirePermission(permission)(request, response, next)
  },
  (request, response) => {
    try {
      const current = adminManager.getSite()
      const site = structuredClone(current.site)
      let menuItems = current.menuItems
      let moments = current.moments
      switch (request.params.section) {
        case 'brand':
          site.brand = request.body.brand
          break
        case 'menu':
          menuItems = request.body.menuItems
          break
        case 'moments':
          moments = request.body.moments
          break
        case 'settings':
          site.settings = request.body.settings
          break
        case 'seo':
          site.seo = request.body.seo
          break
        case 'policies':
          site.policies = request.body.policies
          break
        default:
          response.status(404).json({ error: 'Site section was not found.' })
          return
      }
      const content = adminManager.updateSite({ site, menuItems, moments })
      applyPublishedSite(content)
      recordAdminAudit(
        request,
        `site.${request.params.section}.updated`,
        request.params.section,
      )
      response.json(content)
    } catch (error) {
      response.status(400).json({
        error: error instanceof Error ? error.message : 'Site content is invalid.',
      })
    }
  },
)

app.get('/api/admin/orders', requirePermission('orders'), (request, response) => {
  const status = typeof request.query.status === 'string'
    ? request.query.status
    : ''
  const limit = Number(request.query.limit ?? 100)
  if (!Number.isInteger(limit) || limit < 1 || limit > 500) {
    response.status(400).json({ error: 'Order limit is invalid.' })
    return
  }
  const result = [...orders.values()]
    .filter((order) => !status || order.status === status)
    .sort((left, right) => right.createdAt.localeCompare(left.createdAt))
    .slice(0, limit)
    .map(adminOrder)
  response.json({ orders: result })
})

app.get('/api/kitchen/orders', requirePermission('kitchen'), (_request, response) => {
  const activeStatuses = new Set([
    'order_placed',
    'payment_confirmed',
    'accepted',
    'preparing',
    'ready',
    'ready_for_pickup',
  ])
  const kitchenOrders = [...orders.values()]
    .filter((order) => activeStatuses.has(order.status))
    .sort((left, right) =>
      (left.createdAt ?? '').localeCompare(right.createdAt ?? ''),
    )
    .map(kitchenOrder)
  response.json({ orders: kitchenOrders })
})

app.patch(
  '/api/kitchen/orders/:orderId/status',
  requirePermission('kitchen'),
  (request, response) => {
    try {
      const order = orders.get(request.params.orderId)
      if (!order) throw new ValidationError('Order was not found.')
      const allowedStatuses = ['accepted', 'preparing', 'ready', 'ready_for_pickup']
      if (!allowedStatuses.includes(request.body.status)) {
        throw new ValidationError('This kitchen status is not allowed.')
      }
      if (
        (request.body.status === 'ready_for_pickup' &&
          order.fulfillment.type !== 'pickup') ||
        (request.body.status === 'ready' &&
          order.fulfillment.type === 'pickup')
      ) {
        throw new ValidationError('This ready status does not match fulfillment.')
      }
      const actor = request.adminAccess.staffId ?? 'admin'
      setOrderStatus(
        order,
        request.body.status,
        'Kitchen preparation update',
        actor,
      )
      recordAdminAudit(
        request,
        'order.kitchen_status.updated',
        order.orderId,
      )
      response.json(kitchenOrder(order))
    } catch (error) {
      const status = error instanceof ValidationError ? 400 : 409
      response.status(status).json({
        error: error instanceof Error ? error.message : 'Order status could not be updated.',
      })
    }
  },
)

app.get('/api/admin/customers', requirePermission('customers'), (_request, response) => {
  const customers = new Map()
  for (const order of orders.values()) {
    const key = (order.customer.email || order.customer.phone).trim().toLowerCase()
    if (!key) continue
    const current = customers.get(key) ?? {
      name: order.customer.name,
      email: order.customer.email,
      phone: order.customer.phone,
      orderCount: 0,
      completedOrders: 0,
      grossSpendKobo: 0,
      lastOrderAt: '',
    }
    current.orderCount += 1
    if (completedOrder(order)) {
      current.completedOrders += 1
      current.grossSpendKobo += order.quote.totalKobo
    }
    current.lastOrderAt = [current.lastOrderAt, order.createdAt ?? '']
      .filter(Boolean)
      .sort()
      .at(-1) ?? ''
    customers.set(key, current)
  }
  response.json({
    customers: [...customers.values()].sort(
      (left, right) => right.orderCount - left.orderCount,
    ),
  })
})

app.get('/api/admin/feedback', requirePermission('feedback'), (_request, response) => {
  response.json({ feedback: adminManager.listFeedback() })
})

app.patch(
  '/api/admin/feedback/:id',
  requirePermission('feedback'),
  (request, response) => {
    try {
      const feedback = adminManager.updateFeedback(
        request.params.id,
        request.body,
      )
      recordAdminAudit(request, 'feedback.status.updated', feedback.id)
      response.json({ feedback })
    } catch (error) {
      response.status(400).json({
        error: error instanceof Error ? error.message : 'Feedback status is invalid.',
      })
    }
  },
)

app.get('/api/admin/inventory', requirePermission('inventory'), (_request, response) => {
  response.json(adminManager.listInventory())
})

app.post(
  '/api/admin/inventory',
  requirePermission('inventory'),
  (request, response) => {
    try {
      const ingredient = adminManager.saveIngredient(request.body)
      applyPublishedSite(adminManager.getSite())
      recordAdminAudit(request, 'inventory.ingredient.created', ingredient.id)
      response.status(201).json({ ingredient })
    } catch (error) {
      response.status(400).json({
        error: error instanceof Error ? error.message : 'Ingredient is invalid.',
      })
    }
  },
)

app.patch(
  '/api/admin/inventory/:id',
  requirePermission('inventory'),
  (request, response) => {
    try {
      const ingredient = adminManager.saveIngredient({
        ...request.body,
        id: request.params.id,
      })
      applyPublishedSite(adminManager.getSite())
      recordAdminAudit(request, 'inventory.ingredient.updated', ingredient.id)
      response.json({ ingredient })
    } catch (error) {
      response.status(400).json({
        error: error instanceof Error ? error.message : 'Ingredient is invalid.',
      })
    }
  },
)

app.post(
  '/api/admin/inventory/:id/adjustments',
  requirePermission('inventory'),
  (request, response) => {
    try {
      const ingredient = adminManager.adjustInventory(
        request.params.id,
        request.body,
        request.adminAccess.staffId ?? 'admin',
      )
      applyPublishedSite(adminManager.getSite())
      recordAdminAudit(request, 'inventory.stock.adjusted', ingredient.id)
      response.status(201).json({ ingredient })
    } catch (error) {
      response.status(400).json({
        error: error instanceof Error ? error.message : 'Stock adjustment failed.',
      })
    }
  },
)

app.get('/api/admin/promotions', requirePermission('promotions'), (_request, response) => {
  response.json({ promotions: adminManager.listPromotions() })
})

app.post(
  '/api/admin/promotions',
  requirePermission('promotions'),
  (request, response) => {
    try {
      const promotion = adminManager.savePromotion(request.body)
      recordAdminAudit(request, 'promotion.created', promotion.id)
      response.status(201).json({
        promotion,
      })
    } catch (error) {
      response.status(400).json({
        error: error instanceof Error ? error.message : 'Promotion is invalid.',
      })
    }
  },
)

app.patch(
  '/api/admin/promotions/:id',
  requirePermission('promotions'),
  (request, response) => {
    try {
      const promotion = adminManager.savePromotion({
        ...request.body,
        id: request.params.id,
      })
      recordAdminAudit(request, 'promotion.updated', promotion.id)
      response.json({
        promotion,
      })
    } catch (error) {
      response.status(400).json({
        error: error instanceof Error ? error.message : 'Promotion is invalid.',
      })
    }
  },
)

app.get('/api/admin/staff', requireAdmin, (_request, response) => {
  response.json({
    staff: adminManager.listStaff(),
    availablePermissions: adminManager.staffPermissions,
  })
})

app.post('/api/admin/staff', requireAdmin, (request, response) => {
  try {
    const result = adminManager.createStaff(request.body)
    recordAdminAudit(request, 'staff.created', result.account.id)
    response.status(201).json(result)
  } catch (error) {
    response.status(400).json({
      error: error instanceof Error ? error.message : 'Staff account is invalid.',
    })
  }
})

app.patch('/api/admin/staff/:id/revoke', requireAdmin, (request, response) => {
  try {
    const staff = adminManager.revokeStaff(request.params.id)
    recordAdminAudit(request, 'staff.revoked', staff.id)
    response.json({ staff })
  } catch (error) {
    response.status(404).json({
      error: error instanceof Error ? error.message : 'Staff account was not found.',
    })
  }
})

app.get('/api/admin/payments', requirePermission('payments'), (_request, response) => {
  response.json({
    configuredProvider: providerName,
    providerAvailable: providerMethodsAvailable(),
    payments: [...orders.values()]
      .sort((left, right) =>
        (right.createdAt ?? '').localeCompare(left.createdAt ?? ''),
      )
      .map((order) => ({
        orderId: order.orderId,
        createdAt: order.createdAt ?? '',
        paymentMethod: order.payment.method,
        paymentProvider: order.payment.provider,
        paymentStatus: order.paymentStatus,
        refundStatus: order.payment.refundStatus ?? null,
        amountKobo: order.quote.totalKobo,
        refunds: Object.values(order.payment.refunds ?? {}),
      })),
  })
})

app.get('/api/admin/analytics', requirePermission('analytics'), (_request, response) => {
  response.json({ report: operationalReport() })
})

app.get(
  '/api/admin/overview',
  requirePermission('overview'),
  (_request, response) => {
    const report = operationalReport()
    response.json({
      report: {
        orders: report.orders,
        fulfilledOrders: report.fulfilledOrders,
        averageOrderValueKobo: report.averageOrderValueKobo,
        grossSalesKobo: report.grossSalesKobo,
        netSalesKobo: report.netSalesKobo,
        cancellations: report.cancellations,
        lowStockItems: adminManager
          .listInventory()
          .items.filter((item) => item.lowStock).length,
        newFeedback: report.feedback.new,
      },
    })
  },
)

app.get('/api/admin/reservations', requirePermission('reservations'), (_request, response) => {
  if (!reservationsEnabled) {
    response.status(404).json({ error: 'Reservations are not enabled for this restaurant.' })
    return
  }
  response.status(503).json({ error: 'Reservation management is not configured.' })
})

app.get('/api/analytics/report', requirePermission('analytics'), (_request, response) => {
  response.json({ report: operationalReport() })
})

app.get('/api/qr/admin/codes', requirePermission('qr'), (_request, response) => {
  response.json({ codes: qrManager.list() })
})

app.post('/api/qr/admin/codes', requirePermission('qr'), (request, response) => {
  try {
    const record = qrManager.create(request.body)
    recordAdminAudit(request, 'qr.created', record.id)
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

app.patch('/api/qr/admin/codes/:id', requirePermission('qr'), (request, response) => {
  try {
    const record = qrManager.update(request.params.id, request.body)
    recordAdminAudit(request, 'qr.updated', record.id)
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

app.get('/api/qr/admin/codes/:id/svg', requirePermission('qr'), async (request, response) => {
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

app.get('/api/qr/admin/codes/:id/png', requirePermission('qr'), async (request, response) => {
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

app.get('/api/qr/admin/report', requirePermission('qr'), (_request, response) => {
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

app.post('/api/checkout/order', checkoutRateLimit, async (request, response) => {
  let idempotencyKey
  let idempotencyEntry
  try {
    if (
      !request.body ||
      typeof request.body !== 'object' ||
      Array.isArray(request.body)
    ) {
      throw new ValidationError('Checkout details are invalid.')
    }
    idempotencyKey = request.get('idempotency-key')
    if (!validIdempotencyKey(idempotencyKey)) {
      throw new ValidationError('A valid idempotency key is required.')
    }
    const requestHash = createHash('sha256')
      .update(JSON.stringify(request.body))
      .digest('hex')
    if (idempotentOrders.has(idempotencyKey)) {
      const existing = idempotentOrders.get(idempotencyKey)
      if (existing.requestHash !== requestHash) {
        response.status(409).json({
          error: 'This idempotency key was used for a different order.',
        })
        return
      }
      const order = await existing.promise
      response.status(200).json({
        order,
        trackingToken: order.trackingToken,
      })
      return
    }

    const campaignCode = parseCookies(request.headers.cookie).haven_campaign
    idempotencyEntry = { requestHash, promise: null }
    idempotencyEntry.promise = createOrderRecord(request.body, { campaignCode })
      .catch((error) => {
        if (idempotentOrders.get(idempotencyKey) === idempotencyEntry) {
          idempotentOrders.delete(idempotencyKey)
        }
        throw error
      })
    idempotentOrders.set(idempotencyKey, idempotencyEntry)
    const order = await idempotencyEntry.promise
    response.status(201).json({ order, trackingToken: order.trackingToken })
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
  if (!order || !hasOrderAccess(request, order)) {
    response.status(404).json({
      error: 'Order was not found or tracking access was denied.',
    })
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
  if (!order || !hasOrderAccess(request, order)) {
    response.status(404).json({
      error: 'Order was not found or tracking access was denied.',
    })
    return
  }
  response.json(publicOrderStatus(order))
})

app.post(
    '/api/orders/:orderId/status',
    requirePermission('orders'),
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
          request.adminAccess.staffId ?? 'admin',
        )
        recordAdminAudit(request, 'order.status.updated', order.orderId)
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
  requirePermission('payments'),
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

app.post('/api/payments/refund', requirePermission('payments'), async (request, response) => {
  try {
    if (
      !request.body ||
      typeof request.body !== 'object' ||
      Array.isArray(request.body)
    ) {
      throw new ValidationError('Refund details are invalid.')
    }
    const order = orders.get(request.body.orderId)
    if (!order) {
      throw new ValidationError('Order was not found.')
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
    if (!validIdempotencyKey(refundKey)) {
      throw new ValidationError('A valid refund idempotency key is required.')
    }
    const reason =
      typeof request.body.reason === 'string'
        ? request.body.reason.trim()
        : 'Customer refund'
    if (reason.length > 500 || containsControlCharacters(reason, true)) {
      throw new ValidationError('The refund reason is invalid.')
    }
    const requestHash = createHash('sha256')
      .update(JSON.stringify({ orderId: order.orderId, amountKobo, reason }))
      .digest('hex')
    const requestKey = `${order.orderId}:${refundKey}`
    const existing = refundRequests.get(requestKey)
    if (existing) {
      if (existing.requestHash !== requestHash) {
        response.status(409).json({
          error: 'This idempotency key was used for a different refund.',
        })
        return
      }
      if (existing.status === 'completed') {
        response.json({ refund: existing.refund })
        return
      }
      response.status(409).json({
        error: 'This refund request is already being processed or requires review.',
      })
      return
    }
    if (order.paymentStatus !== 'paid') {
      throw new ValidationError('Only a paid order can be refunded.')
    }
    const requestRecord = { requestHash, status: 'pending', refund: null }
    refundRequests.set(requestKey, requestRecord)
    let result
    try {
      result = await paymentProvider.refund({
        providerTransactionId: order.payment.providerTransactionId,
        amountKobo,
        reason,
      })
    } catch (error) {
      requestRecord.status = 'failed'
      throw error
    }
    const refund = {
      providerRefundId: result.providerRefundId,
      amountKobo,
      status: result.status,
      requestedAt: new Date().toISOString(),
    }
    order.payment.refunds ??= Object.create(null)
    order.payment.refunds[refundKey] = refund
    order.payment.refundStatus = result.status
    if (result.status === 'refunded') {
      const finalStatus =
        amountKobo === order.quote.totalKobo ? 'refunded' : 'partially_refunded'
      setOrderStatus(order, 'refund_pending', 'Refund requested', 'admin')
      setOrderStatus(
        order,
        finalStatus,
        'Provider refund completed',
        'admin',
      )
      order.paymentStatus = finalStatus
    } else {
      setOrderStatus(order, 'refund_pending', 'Refund requested', 'admin')
      order.paymentStatus = 'refund_pending'
    }
    requestRecord.status = 'completed'
    requestRecord.refund = refund
    recordAdminAudit(request, 'payment.refund.requested', order.orderId)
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
app.use('/media', express.static(mediaDirectory, {
  fallthrough: false,
  index: false,
  dotfiles: 'deny',
  maxAge: '7d',
}))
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

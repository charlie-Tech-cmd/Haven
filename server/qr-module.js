import QRCode from 'qrcode'
import { createHash, randomUUID } from 'node:crypto'

const allowedEvents = new Set([
  'landing',
  'menu_view',
  'add_to_cart',
])

function parseCookies(header = '') {
  return Object.fromEntries(
    header
      .split(';')
      .map((part) => part.trim())
      .filter(Boolean)
      .map((part) => {
        const separator = part.indexOf('=')
        if (separator < 0) return [part, '']
        return [
          decodeURIComponent(part.slice(0, separator)),
          decodeURIComponent(part.slice(separator + 1)),
        ]
      }),
  )
}

function hash(value) {
  return createHash('sha256').update(value).digest('hex')
}

function hasControlCharacters(value) {
  return [...value].some((character) => {
    const code = character.charCodeAt(0)
    return code <= 31 || code === 127
  })
}

function validateDestination(destination, frontendUrl) {
  if (
    typeof destination !== 'string' ||
    destination.length < 1 ||
    destination.length > 2048 ||
    destination.includes('\\') ||
    hasControlCharacters(destination)
  ) {
    throw new Error('QR destination is invalid.')
  }
  if (destination.startsWith('//')) {
    throw new Error('Protocol-relative QR destinations are not allowed.')
  }

  let parsed
  try {
    parsed = new URL(destination, frontendUrl)
  } catch {
    throw new Error('QR destination is invalid.')
  }
  const frontend = new URL(frontendUrl)
  if (parsed.origin !== frontend.origin) {
    throw new Error('QR destination must remain on the Haven origin.')
  }
  let normalizedPath
  try {
    normalizedPath = decodeURIComponent(parsed.pathname).toLowerCase()
  } catch {
    throw new Error('QR destination is invalid.')
  }
  if (normalizedPath.includes('\\') || hasControlCharacters(normalizedPath)) {
    throw new Error('QR destination is invalid.')
  }
  const privatePathPrefixes = [
    '/account',
    '/admin',
    '/checkout',
    '/gift',
    '/group',
    '/orders',
    '/payment',
    '/profile',
    '/reservations',
    '/rewards',
    '/track-order',
  ]
  if (
    privatePathPrefixes.some(
      (path) => normalizedPath === path || normalizedPath.startsWith(`${path}/`),
    )
  ) {
    throw new Error('QR destinations cannot target private customer or admin pages.')
  }
  const sensitiveQueryKey =
    /(token|secret|password|email|phone|address|order|profile|session|payment|auth|api[-_.]?key)/i
  const queryKeys = [
    ...parsed.searchParams.keys(),
    ...new URLSearchParams(parsed.hash.slice(1)).keys(),
  ]
  for (const key of queryKeys) {
    if (sensitiveQueryKey.test(key)) {
      throw new Error('QR destinations cannot contain private query parameters.')
    }
  }
  if (
    normalizedPath === '/api' ||
    normalizedPath.startsWith('/api/') ||
    normalizedPath === '/qr' ||
    normalizedPath.startsWith('/qr/')
  ) {
    throw new Error('QR destination cannot target a management endpoint.')
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('QR destination protocol is not allowed.')
  }
  return parsed.toString()
}

function appendAttribution(destination, code, campaignId) {
  const url = new URL(destination)
  url.searchParams.set('campaign', code)
  if (campaignId) url.searchParams.set('campaignId', campaignId)
  return url.toString()
}

function safeCodeInput(value) {
  if (
    typeof value !== 'string' ||
    value.length < 2 ||
    value.length > 80 ||
    !/^[a-zA-Z0-9_-]+$/.test(value)
  ) {
    throw new Error('QR label or campaign identifier is invalid.')
  }

  return value
}

function safeTextInput(value) {
  if (
    typeof value !== 'string' ||
    value.trim().length < 2 ||
    value.length > 120 ||
    hasControlCharacters(value)
  ) {
    throw new Error('QR label or purpose is invalid.')
  }
  return value.trim()
}

export function createQrManager({
  frontendUrl,
  tableEnabled = false,
}) {
  const frontend = new URL(frontendUrl)
  const codes = new Map()
  const codeIndex = new Map()
  const analytics = []
  const uniqueVisitors = new Map()
  const eventIds = new Set()
  const orderIds = new Set()

  function generateCode() {
    let code
    do {
      code = `HAV-${randomUUID().slice(0, 8).toUpperCase()}`
    } while (codeIndex.has(code))
    return code
  }

  function publicRecord(record) {
    return {
      id: record.id,
      code: record.code,
      label: record.label,
      purpose: record.purpose,
      destination: record.destination,
      campaignId: record.campaignId,
      placement: record.placement,
      tableId: record.tableId,
      active: record.active,
      stableUrl: `${frontend.origin}/qr/${record.code}`,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
    }
  }

  function create(input) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      throw new Error('QR code details are invalid.')
    }
    const label = safeTextInput(input.label)
    const campaignId = safeCodeInput(input.campaignId)
    const purpose = safeTextInput(input.purpose)
    const placement = safeTextInput(input.placement)
    const tableId =
      input.tableId === undefined || input.tableId === ''
        ? null
        : safeCodeInput(input.tableId)

    if (purpose.toLowerCase() === 'table' && !tableEnabled) {
      throw new Error('Table QR ordering is not enabled.')
    }
    if (purpose.toLowerCase() === 'table' && !tableId) {
      throw new Error('A table identifier is required for table QR codes.')
    }
    if (purpose.toLowerCase() !== 'table' && tableId) {
      throw new Error('A table identifier is only valid for table QR codes.')
    }
    if (input.active !== undefined && typeof input.active !== 'boolean') {
      throw new Error('QR active status must be true or false.')
    }

    const code = generateCode()
    let destination = validateDestination(input.destination, frontendUrl)
    if (purpose.toLowerCase() === 'table') {
      const parsed = new URL(destination)
      parsed.searchParams.set('table', tableId)
      destination = parsed.toString()
    }
    destination = appendAttribution(destination, code, campaignId)
    const now = new Date().toISOString()
    const record = {
      id: `QR-${randomUUID().slice(0, 8).toUpperCase()}`,
      code,
      label,
      purpose,
      destination,
      campaignId,
      placement,
      tableId,
      active: input.active !== false,
      createdAt: now,
      updatedAt: now,
    }
    codes.set(record.id, record)
    codeIndex.set(record.code, record)
    uniqueVisitors.set(record.code, new Set())
    return publicRecord(record)
  }

  function update(id, patch) {
    const record = codes.get(id)
    if (!record) throw new Error('QR code was not found.')
    if (!patch || typeof patch !== 'object' || Array.isArray(patch)) {
      throw new Error('QR code changes are invalid.')
    }
    const updated = { ...record }
    if (patch.destination !== undefined) {
      updated.destination = validateDestination(patch.destination, frontendUrl)
    }
    if (patch.label !== undefined) updated.label = safeTextInput(patch.label)
    if (patch.purpose !== undefined) {
      updated.purpose = safeTextInput(patch.purpose)
    }
    if (patch.campaignId !== undefined) {
      updated.campaignId = safeCodeInput(patch.campaignId)
    }
    if (patch.placement !== undefined) {
      updated.placement = safeTextInput(patch.placement)
    }
    if (patch.tableId !== undefined) {
      updated.tableId =
        patch.tableId === '' ? null : safeCodeInput(patch.tableId)
    }
    const isTableCode = updated.purpose.toLowerCase() === 'table'
    if (isTableCode && !tableEnabled) {
      throw new Error('Table QR ordering is not enabled.')
    }
    if (isTableCode && !updated.tableId) {
      throw new Error('A table identifier is required for table QR codes.')
    }
    if (!isTableCode && updated.tableId) {
      throw new Error('A table identifier is only valid for table QR codes.')
    }
    if (patch.active !== undefined) {
      if (typeof patch.active !== 'boolean') {
        throw new Error('QR active status must be true or false.')
      }
      updated.active = patch.active
    }
    const destination = new URL(
      validateDestination(updated.destination, frontendUrl),
    )
    if (isTableCode) {
      destination.searchParams.set('table', updated.tableId)
    } else {
      destination.searchParams.delete('table')
    }
    updated.destination = appendAttribution(
      destination.toString(),
      updated.code,
      updated.campaignId,
    )
    Object.assign(record, updated)
    record.updatedAt = new Date().toISOString()
    return publicRecord(record)
  }

  function list() {
    return [...codes.values()].map(publicRecord)
  }

  function getById(id) {
    const record = codes.get(id)
    if (!record) throw new Error('QR code was not found.')
    return record
  }

  function getByCode(code) {
    return codeIndex.get(code) ?? null
  }

  function getVisitorId(request) {
    const cookies = parseCookies(request.headers.cookie)
    return cookies.haven_qr_visitor ?? null
  }

  function redirect(request, response) {
    const record = codeIndex.get(request.params.code)
    if (!record || !record.active) {
      response.status(404).json({ error: 'QR campaign is not active.' })
      return
    }

    const cookies = parseCookies(request.headers.cookie)
    const existingVisitor = cookies.haven_qr_visitor
    const visitorId = existingVisitor ?? randomUUID()
    const cookieOptions = {
      httpOnly: true,
      sameSite: 'lax',
      secure: Boolean(request.secure),
      maxAge: 31536000000,
      path: '/',
    }
    if (!existingVisitor) {
      response.cookie('haven_qr_visitor', visitorId, cookieOptions)
    }
    response.cookie('haven_campaign', record.code, cookieOptions)

    analytics.push({
      type: 'raw_scan',
      code: record.code,
      campaignId: record.campaignId,
      visitorHash: hash(visitorId),
      occurredAt: new Date().toISOString(),
    })
    if (!existingVisitor || !uniqueVisitors.get(record.code).has(visitorId)) {
      uniqueVisitors.get(record.code).add(visitorId)
      analytics.push({
        type: 'unique_scan',
        code: record.code,
        campaignId: record.campaignId,
        visitorHash: hash(visitorId),
        occurredAt: new Date().toISOString(),
      })
    }
    response.redirect(record.destination)
  }

  function recordEvent({
    event,
    code,
    eventId,
    visitorId,
  }) {
    if (!allowedEvents.has(event)) {
      throw new Error('Analytics event is not supported.')
    }
    const record = codeIndex.get(code)
    if (!record) throw new Error('QR campaign was not found.')
    const dedupeKey =
      eventId ??
      `${code}:${visitorId ?? 'anonymous'}:${event}:${Math.floor(Date.now() / 60000)}`
    if (eventIds.has(dedupeKey)) return false
    eventIds.add(dedupeKey)
    analytics.push({
      type: event,
      code,
      campaignId: record.campaignId,
      visitorHash: visitorId ? hash(visitorId) : null,
      occurredAt: new Date().toISOString(),
    })
    return true
  }

  function recordOrder({ code, orderId, amountKobo }) {
    const record = codeIndex.get(code)
    if (!record || orderIds.has(orderId)) return false
    orderIds.add(orderId)
    analytics.push({
      type: 'order_completed',
      code,
      campaignId: record.campaignId,
      orderId,
      amountKobo,
      occurredAt: new Date().toISOString(),
    })
    return true
  }

  function report() {
    return [...codes.values()].map((record) => {
      const events = analytics.filter((event) => event.code === record.code)
      const count = (type) =>
        events.filter((event) => event.type === type).length
      return {
        id: record.id,
        code: record.code,
        label: record.label,
        campaignId: record.campaignId,
        placement: record.placement,
        active: record.active,
        rawScans: count('raw_scan'),
        uniqueVisitors: count('unique_scan'),
        landingVisits: count('landing'),
        menuViews: count('menu_view'),
        addToCartEvents: count('add_to_cart'),
        completedOrders: count('order_completed'),
        identifiedCustomers: new Set(
          events
            .filter((event) => event.type === 'order_completed')
            .map((event) => event.orderId),
        ).size,
        attributedSalesKobo: events
          .filter((event) => event.type === 'order_completed')
          .reduce((sum, event) => sum + event.amountKobo, 0),
      }
    })
  }

  async function svg(id) {
    const record = getById(id)
    return QRCode.toString(record.stableUrl ?? `${frontend.origin}/qr/${record.code}`, {
      type: 'svg',
      errorCorrectionLevel: 'M',
      margin: 2,
      color: {
        dark: '#18332C',
        light: '#FFFFFF',
      },
    })
  }

  async function png(id) {
    const record = getById(id)
    return QRCode.toBuffer(
      `${frontend.origin}/qr/${record.code}`,
      {
        type: 'png',
        width: 1024,
        margin: 2,
        errorCorrectionLevel: 'M',
        color: {
          dark: '#18332C',
          light: '#FFFFFF',
        },
      },
    )
  }

  return {
    create,
    update,
    list,
    getById,
    getByCode,
    getVisitorId,
    redirect,
    recordEvent,
    recordOrder,
    report,
    svg,
    png,
  }
}

export { parseCookies, validateDestination }

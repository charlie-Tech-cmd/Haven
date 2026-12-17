import test from 'node:test'
import assert from 'node:assert/strict'
import { createHmac, randomUUID } from 'node:crypto'
import { spawn } from 'node:child_process'
import { createServer } from 'node:http'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const catalog = JSON.parse(
  readFileSync(join(root, 'server', 'catalog.json'), 'utf8'),
)
const item = catalog.find((entry) => entry.available)
const paymentSecret = 'security-test-only-secret'
let refundCalls = 0

async function listen(server) {
  await new Promise((resolveListen, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolveListen)
  })
  return server.address().port
}

async function close(server) {
  await new Promise((resolveClose, reject) => {
    server.close((error) => (error ? reject(error) : resolveClose()))
  })
}

async function startHaven(t, providerPort) {
  const directory = mkdtempSync(join(tmpdir(), 'haven-security-'))
  const addressServer = createServer()
  const serverPort = await listen(addressServer)
  await close(addressServer)

  const child = spawn(process.execPath, ['server.js'], {
    cwd: root,
    env: {
      ...process.env,
      PORT: String(serverPort),
      HAVEN_DATA_DIR: directory,
      HAVEN_ADMIN_TOKEN: 'security-test-admin-token',
      HAVEN_API_RATE_LIMIT_MAX: '120',
      HAVEN_CHECKOUT_RATE_LIMIT_MAX: '8',
      HAVEN_PAYMENT_PROVIDER: 'paystack',
      PAYSTACK_SECRET_KEY: paymentSecret,
      PAYSTACK_API_URL: `http://127.0.0.1:${providerPort}`,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  let output = ''
  child.stdout.on('data', (chunk) => {
    output += chunk.toString()
  })
  child.stderr.on('data', (chunk) => {
    output += chunk.toString()
  })
  t.after(async () => {
    child.kill()
    await new Promise((resolveClose) => {
      if (child.exitCode !== null) {
        resolveClose()
      } else {
        child.once('exit', resolveClose)
      }
    })
    rmSync(directory, { recursive: true, force: true })
  })

  const baseUrl = `http://127.0.0.1:${serverPort}`
  for (let attempt = 0; attempt < 100; attempt += 1) {
    if (child.exitCode !== null) {
      throw new Error(`Haven server exited before starting:\n${output}`)
    }
    try {
      const response = await fetch(`${baseUrl}/api/checkout/config`)
      if (response.ok)                   return { baseUrl, dataDirectory: directory }
    } catch {}
    await new Promise((resolveWait) => setTimeout(resolveWait, 100))
  }
  throw new Error(`Haven server did not start:\n${output}`)
}

function orderBody(paymentMethod = 'pay_on_pickup') {
  return {
    items: [{ id: item.id, quantity: 1, extras: [], modifiers: {} }],
    fulfillment: { type: 'pickup', scheduledAt: null },
    customer: {
      name: 'Test Customer',
      phone: '+2348012345678',
      email: paymentMethod === 'card' ? 'customer@example.com' : '',
      address: '',
      notes: '',
      paymentMethod,
    },
  }
}

async function postJson(baseUrl, path, body, headers = {}) {
  const response = await fetch(`${baseUrl}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  })
  const contentType = response.headers.get('content-type') ?? ''
  const responseBody = contentType.includes('application/json')
    ? await response.json()
    : { error: await response.text() }
  return { response, body: responseBody }
}

test('guest order status requires a capability, idempotency is enforced, and payment events are deduplicated', async (t) => {
  refundCalls = 0
  const providerServer = createServer((request, response) => {
    let raw = ''
    request.setEncoding('utf8')
    request.on('data', (chunk) => {
      raw += chunk
    })
    request.on('end', () => {
      if (request.url === '/refund') {
        refundCalls += 1
        response.writeHead(200, { 'Content-Type': 'application/json' })
        response.end(
          JSON.stringify({
            status: true,
            data: { id: 8437, status: 'processed' },
          }),
        )
        return
      }
      const body = JSON.parse(raw)
      response.writeHead(200, { 'Content-Type': 'application/json' })
      response.end(
        JSON.stringify({
          status: true,
          data: {
            reference: body.reference,
            authorization_url: 'https://payments.example.test/authorize',
          },
        }),
      )
    })
  })
  const providerPort = await listen(providerServer)
  t.after(() => close(providerServer))
  const { baseUrl, dataDirectory } = await startHaven(t, providerPort)

  const configResponse = await fetch(`${baseUrl}/api/checkout/config`)
  assert.equal(configResponse.headers.get('cache-control'), 'no-store')
  assert.equal(configResponse.headers.get('x-content-type-options'), 'nosniff')
  assert.equal(configResponse.headers.get('x-powered-by'), null)

  const quote = await postJson(baseUrl, '/api/checkout/quote', {
    items: [{ id: item.id, quantity: 1, extras: [], modifiers: {} }],
    fulfillment: { type: 'pickup' },
    clientTotalKobo: 1,
  })
  assert.equal(quote.response.status, 200)
  assert.equal(quote.body.quote.totalKobo, item.priceKobo)

  const cashBody = orderBody()
  const missingIdempotencyKey = await postJson(
    baseUrl,
    '/api/checkout/order',
    cashBody,
  )
  assert.equal(missingIdempotencyKey.response.status, 400)
  const cashKey = 'cash-order-key-123456'
  const cashOrder = await postJson(
    baseUrl,
    '/api/checkout/order',
    cashBody,
    { 'Idempotency-Key': cashKey },
  )
  assert.equal(cashOrder.response.status, 201)
  assert.equal(cashOrder.body.trackingToken.length, 64)
  assert.equal(cashOrder.body.order.trackingToken, undefined)

  const { orderId } = cashOrder.body.order
  const unauthorized = await fetch(`${baseUrl}/api/orders/${orderId}`)
  assert.equal(unauthorized.status, 404)
  const wrongToken = await fetch(`${baseUrl}/api/orders/${orderId}`, {
    headers: { 'X-Haven-Order-Token': '0'.repeat(64) },
  })
  assert.equal(wrongToken.status, 404)
  const authorized = await fetch(`${baseUrl}/api/orders/${orderId}`, {
    headers: { 'X-Haven-Order-Token': cashOrder.body.trackingToken },
  })
  assert.equal(authorized.status, 200)
  const publicStatus = await authorized.json()
  assert.equal(publicStatus.statusHistory[0].reason, undefined)
  assert.equal(publicStatus.statusHistory[0].actor, undefined)
  assert.equal(publicStatus.customer, undefined)

  const paymentStatus = await fetch(
    `${baseUrl}/api/payments/status/${orderId}`,
    { headers: { 'X-Haven-Order-Token': cashOrder.body.trackingToken } },
  )
  assert.equal(paymentStatus.status, 200)

  const replay = await postJson(
    baseUrl,
    '/api/checkout/order',
    cashBody,
    { 'Idempotency-Key': cashKey },
  )
  assert.equal(replay.response.status, 200)
  assert.equal(replay.body.order.orderId, orderId)
  assert.equal(replay.body.trackingToken, cashOrder.body.trackingToken)

  const conflictingBody = orderBody()
  conflictingBody.customer.name = 'Different Customer'
  const conflict = await postJson(
    baseUrl,
    '/api/checkout/order',
    conflictingBody,
    { 'Idempotency-Key': cashKey },
  )
  assert.equal(conflict.response.status, 409)

  const analyticsForgery = await postJson(baseUrl, '/api/analytics/event', {
    event: 'order_completed',
    eventId: 'forged-completion-event',
    orderId,
    valueKobo: 1,
  })
  assert.equal(analyticsForgery.response.status, 400)
  const clientAnalyticsEventId = randomUUID()
  const clientAnalytics = await postJson(baseUrl, '/api/analytics/event', {
    event: 'menu_view',
    eventId: clientAnalyticsEventId,
    source: 'direct',
    page: '/account?email=customer@example.com',
    momentId: 'private-customer-value',
    itemId: item.id,
    orderId: 'HAV-PRIVATE-ORDER',
    valueKobo: 1,
  })
  assert.equal(clientAnalytics.response.status, 200)
  const persistedAnalytics = JSON.parse(
    readFileSync(join(dataDirectory, 'restaurant-admin.json'), 'utf8'),
  ).analyticsEvents.find((event) => event.eventId === clientAnalyticsEventId)
  assert.equal(persistedAnalytics.page, '/')
  assert.equal(persistedAnalytics.momentId, null)
  assert.equal(persistedAnalytics.orderId, undefined)
  assert.equal(persistedAnalytics.valueKobo, undefined)

  const providerOrder = await postJson(
    baseUrl,
    '/api/checkout/order',
    orderBody('card'),
    { 'Idempotency-Key': 'provider-order-key-123456' },
  )
  assert.equal(providerOrder.response.status, 201)
  const providerOrderData = providerOrder.body.order
  const webhook = {
    event: 'charge.success',
    data: {
      id: 473829,
      reference: providerOrderData.payment.reference,
      amount: providerOrderData.quote.totalKobo,
      currency: 'NGN',
    },
  }
  const signedWebhook = async (payload) => {
    const raw = JSON.stringify(payload)
    return fetch(`${baseUrl}/api/payments/webhook`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-paystack-signature': createHmac('sha512', paymentSecret)
          .update(raw)
          .digest('hex'),
      },
      body: raw,
    })
  }
  assert.equal((await signedWebhook(webhook)).status, 200)
  assert.equal((await signedWebhook(webhook)).status, 200)
  const conflictingWebhook = structuredClone(webhook)
  conflictingWebhook.data.amount += 1
  assert.equal((await signedWebhook(conflictingWebhook)).status, 400)
  const providerOrderStatus = await fetch(
    `${baseUrl}/api/payments/status/${providerOrderData.orderId}`,
    {
      headers: {
        'X-Haven-Order-Token': providerOrder.body.trackingToken,
      },
    },
  )
  assert.equal((await providerOrderStatus.json()).paymentStatus, 'paid')

  const refundHeaders = {
    'X-Haven-Admin-Token': 'security-test-admin-token',
    'Idempotency-Key': 'refund-order-key-123456',
  }
  const refund = await postJson(
    baseUrl,
    '/api/payments/refund',
    { orderId: providerOrderData.orderId },
    refundHeaders,
  )
  assert.equal(refund.response.status, 201, JSON.stringify(refund.body))
  const refundReplay = await postJson(
    baseUrl,
    '/api/payments/refund',
    { orderId: providerOrderData.orderId },
    refundHeaders,
  )
  assert.equal(refundReplay.response.status, 200)
  assert.equal(refundReplay.body.refund.providerRefundId, '8437')
  assert.equal(refundCalls, 1)
  const refundConflict = await postJson(
    baseUrl,
    '/api/payments/refund',
    {
      orderId: providerOrderData.orderId,
      amountKobo: providerOrderData.quote.totalKobo - 1,
    },
    refundHeaders,
  )
  assert.equal(refundConflict.response.status, 409)
  const auditResponse = await fetch(`${baseUrl}/api/admin/audit`, {
    headers: { 'X-Haven-Admin-Token': 'security-test-admin-token' },
  })
  assert.equal(auditResponse.status, 200)
  const auditEvents = (await auditResponse.json()).events
  assert.ok(auditEvents.some((event) => event.action === 'payment.refund.requested'))
  assert.equal(JSON.stringify(auditEvents).includes(paymentSecret), false)

  const limiterResponses = []
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const result = await postJson(
      baseUrl,
      '/api/checkout/order',
      {},
      { 'Idempotency-Key': `rate-limit-key-${attempt}-123456` },
    )
    limiterResponses.push(result.response.status)
  }
  assert.ok(limiterResponses.includes(429))
})

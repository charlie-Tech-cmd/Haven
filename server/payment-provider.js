import { createHmac, timingSafeEqual } from 'node:crypto'

function requireSecret(name, value) {
  if (!value) {
    throw new Error(`${name} is required for the configured payment provider.`)
  }
  return value
}

function safeEqual(left, right) {
  const leftBuffer = Buffer.from(left)
  const rightBuffer = Buffer.from(right)
  if (leftBuffer.length !== rightBuffer.length) return false
  return timingSafeEqual(leftBuffer, rightBuffer)
}

function normalizeProviderMethod(method) {
  if (method === 'bank') return 'bank'
  if (method === 'bank_transfer') return 'bank_transfer'
  if (method === 'card') return 'card'
  return method
}

function paystackProvider(env) {
  const secretKey = env.PAYSTACK_SECRET_KEY
  const baseUrl = env.PAYSTACK_API_URL ?? 'https://api.paystack.co'

  async function request(path, options = {}) {
    const response = await fetch(`${baseUrl}${path}`, {
      ...options,
      headers: {
        Authorization: `Bearer ${requireSecret('PAYSTACK_SECRET_KEY', secretKey)}`,
        'Content-Type': 'application/json',
        ...options.headers,
      },
    })
    const body = await response.json()
    if (!response.ok || body.status === false) {
      throw new Error(body.message ?? 'Paystack request failed.')
    }
    return body
  }

  return {
    name: 'paystack',
    configured: Boolean(secretKey),
    async initialize({
      amountKobo,
      email,
      reference,
      callbackUrl,
      providerMethod,
    }) {
      const channels = {
        card: ['card'],
        bank: ['bank'],
        bank_transfer: ['bank_transfer'],
      }[normalizeProviderMethod(providerMethod)] ?? ['card', 'bank', 'bank_transfer']
      const result = await request('/transaction/initialize', {
        method: 'POST',
        body: JSON.stringify({
          email,
          amount: amountKobo,
          currency: 'NGN',
          reference,
          callback_url: callbackUrl,
          channels,
          metadata: {
            haven_reference: reference,
            payment_method: providerMethod,
          },
        }),
      })
      return {
        reference: result.data.reference,
        authorizationUrl: result.data.authorization_url,
        providerTransactionId: result.data.reference,
      }
    },
    async verify({ reference, amountKobo }) {
      const result = await request(
        `/transaction/verify/${encodeURIComponent(reference)}`,
      )
      const transaction = result.data
      return {
        reference: transaction.reference,
        providerTransactionId: String(transaction.id),
        amountKobo: transaction.amount,
        currency: transaction.currency,
        status:
          transaction.status === 'success'
            ? 'paid'
            : transaction.status === 'failed'
              ? 'failed'
              : 'pending',
        expectedAmountKobo: amountKobo,
      }
    },
    verifyWebhook(rawBody, headers) {
      const signature = headers['x-paystack-signature']
      if (!signature) return false
      const expected = createHmac('sha512', requireSecret(
        'PAYSTACK_SECRET_KEY',
        secretKey,
      ))
        .update(rawBody)
        .digest('hex')
      return safeEqual(signature, expected)
    },
    normalizeWebhook(body) {
      const data = body.data
      if (!data || body.event !== 'charge.success') return null
      return {
        eventId: `paystack:${data.id}:${body.event}`,
        reference: data.reference,
        providerTransactionId: String(data.id),
        amountKobo: data.amount,
        currency: data.currency,
        status: 'paid',
      }
    },
    async refund({ providerTransactionId, amountKobo, reason }) {
      const result = await request('/refund', {
        method: 'POST',
        body: JSON.stringify({
          transaction: providerTransactionId,
          amount: amountKobo,
          merchant_note: reason,
          customer_note: reason,
        }),
      })
      return {
        providerRefundId: String(result.data.id),
        status:
          result.data.status === 'processed' ||
          result.data.status === 'success'
            ? 'refunded'
            : 'pending',
      }
    },
  }
}

function flutterwaveProvider(env) {
  const secretKey = env.FLUTTERWAVE_SECRET_KEY
  const webhookHash = env.FLUTTERWAVE_WEBHOOK_HASH
  const baseUrl = env.FLUTTERWAVE_API_URL ?? 'https://api.flutterwave.com/v3'

  async function request(path, options = {}) {
    const response = await fetch(`${baseUrl}${path}`, {
      ...options,
      headers: {
        Authorization: `Bearer ${requireSecret(
          'FLUTTERWAVE_SECRET_KEY',
          secretKey,
        )}`,
        'Content-Type': 'application/json',
        ...options.headers,
      },
    })
    const body = await response.json()
    if (!response.ok || body.status === 'error') {
      throw new Error(body.message ?? 'Flutterwave request failed.')
    }
    return body
  }

  return {
    name: 'flutterwave',
    configured: Boolean(secretKey),
    async initialize({
      amountKobo,
      email,
      reference,
      callbackUrl,
      providerMethod,
      customer,
    }) {
      const paymentOptions = {
        card: 'card',
        bank: 'banktransfer',
        bank_transfer: 'banktransfer',
      }[normalizeProviderMethod(providerMethod)] ?? 'card,banktransfer'
      const result = await request('/payments', {
        method: 'POST',
        body: JSON.stringify({
          tx_ref: reference,
          amount: amountKobo / 100,
          currency: 'NGN',
          redirect_url: callbackUrl,
          payment_options: paymentOptions,
          customer: {
            email: email || undefined,
            name: customer.name,
            phonenumber: customer.phone,
          },
          customizations: {
            title: 'Haven Kitchen Concept',
            description: 'Haven order payment',
          },
          meta: {
            haven_reference: reference,
            payment_method: providerMethod,
          },
        }),
      })
      return {
        reference,
        authorizationUrl: result.data.link,
        providerTransactionId: '',
      }
    },
    async verify({ reference, providerTransactionId, amountKobo }) {
      if (!providerTransactionId) {
        throw new Error('Flutterwave transaction id is required for verification.')
      }
      const result = await request(
        `/transactions/${encodeURIComponent(providerTransactionId)}/verify`,
      )
      const transaction = result.data
      return {
        reference: transaction.tx_ref ?? reference,
        providerTransactionId: String(transaction.id),
        amountKobo: Math.round(Number(transaction.amount) * 100),
        currency: transaction.currency,
        status:
          transaction.status === 'successful'
            ? 'paid'
            : transaction.status === 'failed'
              ? 'failed'
              : 'pending',
        expectedAmountKobo: amountKobo,
      }
    },
    verifyWebhook(rawBody, headers) {
      const signature = headers['verif-hash']
      if (!signature || !webhookHash) return false
      return safeEqual(signature, webhookHash)
    },
    normalizeWebhook(body) {
      const data = body.data
      if (!data || data.status !== 'successful') return null
      return {
        eventId: `flutterwave:${data.id}:${data.status}`,
        reference: data.tx_ref,
        providerTransactionId: String(data.id),
        amountKobo: Math.round(Number(data.amount) * 100),
        currency: data.currency,
        status: 'paid',
      }
    },
    async refund({ providerTransactionId, amountKobo, reason }) {
      const result = await request(
        `/transactions/${encodeURIComponent(providerTransactionId)}/refund`,
        {
          method: 'POST',
          body: JSON.stringify({
            amount: amountKobo / 100,
            reason,
          }),
        },
      )
      return {
        providerRefundId: String(result.data.id ?? result.data.refund_id ?? ''),
        status:
          result.data.status === 'success' ||
          result.data.status === 'processed'
            ? 'refunded'
            : 'pending',
      }
    },
  }
}

function manualProvider() {
  return {
    name: 'manual',
    configured: true,
    async initialize() {
      throw new Error('Manual payment does not initialize a provider checkout.')
    },
    async verify() {
      throw new Error('Manual payment cannot be verified by a provider.')
    },
    verifyWebhook() {
      return false
    },
    normalizeWebhook() {
      return null
    },
    async refund() {
      throw new Error('Manual payment refunds must be handled by an operator.')
    },
  }
}

export function createPaymentProvider(name, env = process.env) {
  if (name === 'paystack') return paystackProvider(env)
  if (name === 'flutterwave') return flutterwaveProvider(env)
  return manualProvider()
}

export function getConfiguredProviderName(env = process.env) {
  const provider = env.HAVEN_PAYMENT_PROVIDER ?? 'manual'
  if (!['manual', 'paystack', 'flutterwave'].includes(provider)) {
    throw new Error('HAVEN_PAYMENT_PROVIDER is not supported.')
  }
  return provider
}

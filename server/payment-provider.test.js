import test from 'node:test'
import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import {
  createPaymentProvider,
  getConfiguredProviderName,
} from './payment-provider.js'

test('Paystack verifies a signed webhook and normalizes success', () => {
  const provider = createPaymentProvider('paystack', {
    PAYSTACK_SECRET_KEY: 'test-secret',
  })
  const rawBody = Buffer.from(JSON.stringify({
    event: 'charge.success',
    data: {
      id: 123,
      reference: 'HAV-TEST',
      amount: 480000,
      currency: 'NGN',
    },
  }))
  const signature = createHmac('sha512', 'test-secret')
    .update(rawBody)
    .digest('hex')

  assert.equal(provider.verifyWebhook(rawBody, {
    'x-paystack-signature': signature,
  }), true)
  assert.deepEqual(provider.normalizeWebhook(JSON.parse(rawBody.toString())),
    {
      eventId: 'paystack:123:charge.success',
      reference: 'HAV-TEST',
      providerTransactionId: '123',
      amountKobo: 480000,
      currency: 'NGN',
      status: 'paid',
    })
})

test('Flutterwave verifies a configured webhook hash', () => {
  const provider = createPaymentProvider('flutterwave', {
    FLUTTERWAVE_SECRET_KEY: 'test-secret',
    FLUTTERWAVE_WEBHOOK_HASH: 'test-hash',
  })
  assert.equal(provider.verifyWebhook(Buffer.from('{}'), {
    'verif-hash': 'test-hash',
  }), true)
  assert.equal(provider.verifyWebhook(Buffer.from('{}'), {
    'verif-hash': 'wrong-hash',
  }), false)
})

test('Manual provider is configured but cannot initialize a provider payment', async () => {
  const provider = createPaymentProvider('manual', {})
  assert.equal(provider.name, 'manual')
  assert.equal(provider.configured, true)
  await assert.rejects(
    provider.initialize(),
    /does not initialize/,
  )
})

test('Unsupported provider names are rejected', () => {
  assert.throws(
    () => getConfiguredProviderName({ HAVEN_PAYMENT_PROVIDER: 'unknown' }),
    /not supported/,
  )
})

import test from 'node:test'
import assert from 'node:assert/strict'
import { createNotificationProvider } from './notification-provider.js'

test('notification provider is disabled unless Resend is configured', () => {
  const provider = createNotificationProvider({
    HAVEN_NOTIFICATION_PROVIDER: 'disabled',
  })
  assert.equal(provider.configured, false)
  assert.equal(provider.name, 'disabled')
})

test('Resend provider requires API key and sender', () => {
  const provider = createNotificationProvider({
    HAVEN_NOTIFICATION_PROVIDER: 'resend',
  })
  assert.equal(provider.configured, false)
  assert.equal(provider.name, 'resend')
})

import test from 'node:test'
import assert from 'node:assert/strict'
import { createQrManager, validateDestination } from './qr-module.js'

test('QR destinations remain on the Haven origin', () => {
  assert.equal(
    validateDestination('/menu', 'http://localhost:5173'),
    'http://localhost:5173/menu',
  )
  assert.throws(
    () => validateDestination('https://example.com/menu', 'http://localhost:5173'),
    /Haven origin/,
  )
  assert.throws(
    () => validateDestination('//example.com/menu', 'http://localhost:5173'),
    /Protocol-relative/,
  )
})

test('QR manager creates stable campaign redirects and deduplicates events', async () => {
  const manager = createQrManager({
    frontendUrl: 'http://localhost:5173',
    tableEnabled: true,
  })
  const record = manager.create({
    label: 'Packaging campaign',
    purpose: 'Packaging',
    destination: '/packaging',
    campaignId: 'PACKAGING_2026',
    placement: 'Takeaway bag',
    active: true,
  })
  assert.equal(record.active, true)
  assert.match(record.stableUrl, /\/qr\/HAV-/)
  assert.match(record.destination, /campaign=/)
  assert.match(record.destination, /campaignId=PACKAGING_2026/)
  assert.equal(manager.recordEvent({
    event: 'landing',
    code: record.code,
    eventId: 'landing-1',
    visitorId: 'visitor-1',
  }), true)
  assert.equal(manager.recordEvent({
    event: 'landing',
    code: record.code,
    eventId: 'landing-1',
    visitorId: 'visitor-1',
  }), false)
  manager.recordOrder({
    code: record.code,
    orderId: 'HAV-ORDER',
    amountKobo: 480000,
  })
  const report = manager.report()[0]
  assert.equal(report.completedOrders, 1)
  assert.equal(report.attributedSalesKobo, 480000)
  assert.equal((await manager.svg(record.id)).includes('<svg'), true)
  assert.equal((await manager.png(record.id)).length > 100, true)
})

test('table QR codes require table-enabled configuration', () => {
  const manager = createQrManager({
    frontendUrl: 'http://localhost:5173',
    tableEnabled: false,
  })
  assert.throws(
    () =>
      manager.create({
        label: 'Table 01',
        purpose: 'Table',
        destination: '/menu',
        campaignId: 'TABLE_01',
        placement: 'Table',
        tableId: 'T01',
      }),
    /Table QR ordering is not enabled/,
  )
})

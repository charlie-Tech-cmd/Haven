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
  assert.throws(
    () => validateDestination('/account/orders', 'http://localhost:5173'),
    /private customer or admin/,
  )
  assert.throws(
    () => validateDestination('/Account%2FOrders', 'http://localhost:5173'),
    /private customer or admin/,
  )
  assert.throws(
    () =>
      validateDestination(
        '/menu%5C..%5Caccount',
        'http://localhost:5173',
      ),
    /QR destination is invalid/,
  )
  assert.throws(
    () =>
      validateDestination(
        '/menu?orderId=HAV-PRIVATE',
        'http://localhost:5173',
      ),
    /private query parameters/,
  )
  assert.throws(
      () =>
        validateDestination(
          '/menu?token_id=private',
          'http://localhost:5173',
        ),
      /private query parameters/,
  )
  assert.throws(
      () =>
        validateDestination(
          '/menu#access_token=private',
          'http://localhost:5173',
        ),
      /private query parameters/,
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
  assert.throws(
    () =>
      manager.recordEvent({
        event: 'order_completed',
        code: record.code,
        eventId: 'forged-order-completion',
        visitorId: 'visitor-1',
      }),
    /not supported/,
  )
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

test('QR updates enforce private destinations and table rules atomically', () => {
  const manager = createQrManager({
    frontendUrl: 'http://localhost:5173',
    tableEnabled: false,
  })
  const record = manager.create({
    label: 'Menu campaign',
    purpose: 'Menu',
    destination: '/menu',
    campaignId: 'MENU_2026',
    placement: 'Storefront',
  })

  assert.throws(
    () => manager.update(record.id, { destination: '/account' }),
    /private customer or admin/,
  )
  assert.equal(manager.getById(record.id).destination.includes('/menu'), true)
  assert.throws(
    () => manager.update(record.id, { purpose: 'Table', tableId: 'T01' }),
    /Table QR ordering is not enabled/,
  )
  assert.equal(manager.getById(record.id).purpose, 'Menu')
})

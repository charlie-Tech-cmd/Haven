import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createAdminManager } from './admin-manager.js'

function createManager(t, options = {}) {
  const directory = mkdtempSync(join(tmpdir(), 'haven-admin-'))
  t.after(() => rmSync(directory, { recursive: true, force: true }))
  const menuItems = [
    {
      id: 1,
      slug: 'rice',
      name: 'Rice',
      description: '',
      category: 'Rice',
      priceKobo: 10000,
      available: true,
      image: '',
      portion: 'One',
      ingredients: ['Rice'],
      allergens: [],
      dietary: [],
      extras: [],
      modifiers: [],
      suggestedItemIds: [],
    },
  ]
  const initialState = {
    site: {
      brand: { mission: 'Mission', vision: 'Vision', story: '', values: [] },
      settings: {
        categories: ['Rice'],
        optionalServices: {
          promotions: false,
          giftMeals: false,
          reservations: false,
          catering: false,
        },
        contact: {
          email: '',
          phone: '',
          address: '',
          hours: '',
          serviceArea: '',
          whatsapp: '',
        },
        socialLinks: {},
      },
      seo: {},
      policies: {},
    },
    menuItems,
    moments: [],
  }
  return {
    filePath: join(directory, 'admin.json'),
    staffFilePath: join(directory, 'staff.json'),
    initialState,
    manager: createAdminManager({
      filePath: join(directory, 'admin.json'),
      staffFilePath: join(directory, 'staff.json'),
      adminToken: 'owner-secret',
      initialState,
      ...options,
    }),
  }
}

test('staff tokens are scoped, stored as hashes and revocable', (t) => {
  const { manager } = createManager(t)
  const created = manager.createStaff({
    name: 'Kitchen team',
    permissions: ['kitchen'],
  })

  assert.equal(manager.authorize('owner-secret', 'staff').isOwner, true)
  assert.equal(manager.authorize(created.token, 'kitchen').authorized, true)
  assert.equal(manager.authorize(created.token, 'payments').authorized, false)
  assert.equal('tokenHash' in manager.listStaff()[0], false)

  manager.revokeStaff(created.account.id)
  assert.equal(manager.authorize(created.token, 'kitchen').authorized, false)
})

test('legacy menu records receive safe owner-editor defaults', (t) => {
  const { manager } = createManager(t)
  assert.deepEqual(manager.getSite().menuItems[0].suggestedItemIds, [])
  assert.equal(manager.getSite().menuItems[0].popularity, 0)

  const current = manager.getSite()
  const updated = manager.updateSite({
    site: current.site,
    menuItems: current.menuItems,
    moments: current.moments,
  })

  assert.deepEqual(updated.menuItems[0].suggestedItemIds, [])
  assert.equal(updated.menuItems[0].popularity, 0)
})

test('legacy site settings receive safe owner-editor defaults', (t) => {
  const { manager } = createManager(t)
  assert.deepEqual(manager.getSite().site.settings.deliveryZones, [])
  assert.deepEqual(manager.getSite().site.settings.optionalServices, {
    promotions: false,
    giftMeals: false,
    reservations: false,
    catering: false,
  })
})

test('existing blank contact settings inherit newly supplied defaults', (t) => {
  const { manager, filePath, staffFilePath, initialState } = createManager(t)
  const current = manager.getSite()
  manager.updateSite({
    site: current.site,
    menuItems: current.menuItems,
    moments: current.moments,
  })

  const withContactDefaults = createAdminManager({
    filePath,
    staffFilePath,
    adminToken: 'owner-secret',
    initialState: {
      ...initialState,
      site: {
        ...initialState.site,
        settings: {
          ...initialState.site.settings,
          contact: {
            ...initialState.site.settings.contact,
            email: 'havenkitchenhub@gmail.com',
            phone: '07075345206',
            whatsapp: '+2347075345206',
          },
          socialLinks: {
            instagram: 'https://www.instagram.com/havenkitchenhubng',
            facebook: 'https://www.facebook.com/HavenKitchenHub',
          },
        },
      },
    },
  })

  assert.deepEqual(withContactDefaults.getSite().site.settings.contact, {
    email: 'havenkitchenhub@gmail.com',
    phone: '07075345206',
    address: '',
    hours: '',
    serviceArea: '',
    whatsapp: '+2347075345206',
  })
  assert.deepEqual(withContactDefaults.getSite().site.settings.socialLinks, {
    instagram: 'https://www.instagram.com/havenkitchenhubng',
    facebook: 'https://www.facebook.com/HavenKitchenHub',
  })
})

test('inventory adjustments are audited and affect menu availability', (t) => {
  const { manager } = createManager(t)
  const ingredient = manager.saveIngredient({
    name: 'Rice',
    unit: 'kg',
    supplier: 'Local supplier',
    stockQuantity: 2,
    lowStockThreshold: 1,
    recipe: [{ itemId: 1, quantityPerServing: 1 }],
  })

  assert.equal(manager.getSite().menuItems[0].available, true)
  manager.adjustInventory(
    ingredient.id,
    { delta: -1.5, reason: 'Stock count correction' },
    'manager-1',
  )
  assert.equal(manager.getSite().menuItems[0].available, false)
  assert.throws(
    () =>
      manager.adjustInventory(
        ingredient.id,
        { delta: -1, reason: 'Invalid count' },
        'manager-1',
      ),
    /below zero/i,
  )
  const { items, ledger, menuItems } = manager.listInventory()
  assert.equal(items[0].lowStock, true)
  assert.equal(menuItems[0].name, 'Rice')
  assert.deepEqual(
    ledger.map((entry) => entry.delta),
    [2, -1.5],
  )
  assert.equal(ledger[1].actor, 'manager-1')
})

test('promotion codes and destinations are validated and time bounded', (t) => {
  const { manager } = createManager(t)
  const current = manager.getSite()
  manager.updateSite({
    menuItems: current.menuItems,
    moments: current.moments,
    site: {
      ...current.site,
      settings: {
        ...current.site.settings,
        optionalServices: {
          ...current.site.settings.optionalServices,
          promotions: true,
        },
      },
    },
  })
  const promotion = manager.savePromotion({
    title: 'Lunch',
    description: 'Lunch offer',
    code: 'lunch10',
    percent: 10,
    destination: '/menu',
    active: true,
  })
  assert.equal(manager.promotionForCode('LUNCH10').id, promotion.id)
  assert.equal(manager.promotionForCode('OTHER'), null)
  assert.throws(
    () =>
      manager.savePromotion({
        title: 'Unsafe',
        code: 'BAD',
        percent: 10,
        destination: '//example.com',
        active: true,
      }),
    /safe Haven site paths/i,
  )
})

test('administrative changes persist and reservations remain disabled by default', (t) => {
  const { manager, filePath, staffFilePath, initialState } = createManager(t)
  const updated = manager.updateSite({
    site: {
      ...initialState.site,
      settings: {
        ...initialState.site.settings,
        optionalServices: {
          ...initialState.site.settings.optionalServices,
          reservations: true,
        },
      },
    },
    menuItems: initialState.menuItems,
    moments: [],
  })
  assert.equal(updated.site.settings.optionalServices.reservations, false)

  const restored = createAdminManager({
    filePath,
    staffFilePath,
    adminToken: 'owner-secret',
    initialState,
  })
  assert.equal(restored.getSite().site.brand.mission, 'Mission')
})

test('delivery zones are normalized, configurable and uniquely identified', (t) => {
  const { manager } = createManager(t)
  const current = manager.getSite()
  assert.deepEqual(current.site.settings.deliveryZones ?? [], [])

  const deliveryZones = [
    {
      id: 'zone-area-1',
      name: 'Verified service area',
      feeKobo: 250000,
      active: true,
    },
    {
      id: 'zone-area-2',
      name: 'Paused service area',
      feeKobo: 0,
      active: false,
    },
  ]
  const updated = manager.updateSite({
    ...current,
    site: {
      ...current.site,
      settings: { ...current.site.settings, deliveryZones },
    },
  })
  assert.deepEqual(updated.site.settings.deliveryZones, deliveryZones)
  assert.throws(
    () =>
      manager.updateSite({
        ...updated,
        site: {
          ...updated.site,
          settings: {
            ...updated.site.settings,
            deliveryZones: [
              deliveryZones[0],
              { ...deliveryZones[1], id: deliveryZones[0].id },
            ],
          },
        },
      }),
    /delivery zone identifiers must be unique/i,
  )
})

test('customer policies require complete content before publication', (t) => {
  const { manager } = createManager(t)
  const current = manager.getSite()
  const policies = {
    published: true,
    ordering: 'Orders are accepted after server confirmation.',
    cancellations: 'Contact Haven to request a cancellation.',
    delivery: 'Verified delivery details are shown at checkout.',
    refunds: 'Refunds are reviewed against order and payment status.',
    privacy: 'Customer information is used for stated order purposes.',
    feedback: 'Feedback is reviewed by authorized Haven staff.',
  }
  assert.throws(
    () =>
      manager.updateSite({
        ...current,
        site: {
          ...current.site,
          policies: { ...policies, feedback: '' },
        },
      }),
    /all policy sections must be completed/i,
  )

  const updated = manager.updateSite({
    ...current,
    site: { ...current.site, policies },
  })
  assert.deepEqual(updated.site.policies, policies)
})

test('WhatsApp contact must be a phone number', (t) => {
  const { manager } = createManager(t)
  const current = manager.getSite()
  assert.throws(
    () =>
      manager.updateSite({
        ...current,
        site: {
          ...current.site,
          settings: {
            ...current.site.settings,
            contact: {
              ...current.site.settings.contact,
              whatsapp: 'https://example.com',
            },
          },
        },
      }),
    /WhatsApp contact must be a phone number/i,
  )
})

test('an unset administrator token never authenticates an empty token', (t) => {
  const { filePath, staffFilePath, initialState } = createManager(t, {
    adminToken: '',
  })
  const manager = createAdminManager({
    filePath,
    staffFilePath,
    adminToken: '',
    initialState,
  })
  assert.equal(manager.authorize('', 'settings').authorized, false)
})

test('security audit events persist with only actor, action and resource metadata', (t) => {
  const { manager, filePath, staffFilePath, initialState } = createManager(t)
  const event = manager.recordAuditEvent({
    actor: 'owner',
    action: 'payment.refund.requested',
    resourceId: 'HAV-ORDER-123',
    token: 'must-not-be-recorded',
  })

  assert.deepEqual(Object.keys(event).sort(), [
    'action',
    'actor',
    'id',
    'occurredAt',
    'resourceId',
  ])
  assert.equal(
    JSON.stringify(manager.auditEvents()).includes('must-not-be-recorded'),
    false,
  )

  const restored = createAdminManager({
    filePath,
    staffFilePath,
    adminToken: 'owner-token',
    initialState,
  })
  assert.deepEqual(restored.auditEvents(), [event])
})

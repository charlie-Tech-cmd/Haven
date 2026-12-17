import test from 'node:test'
import assert from 'node:assert/strict'
import {
  canTransition,
  createOrderLifecycle,
  publicOrderStatus,
  transitionOrder,
} from './order-lifecycle.js'

function order(type = 'delivery', provider = 'manual') {
  return createOrderLifecycle({
    orderId: 'HAV-TEST',
    payment: {
      method: type === 'delivery' ? 'pay_on_delivery' : 'pay_on_pickup',
      provider,
    },
    paymentStatus: 'pending',
    fulfillment: { type },
  })
}

test('delivery lifecycle advances in the required sequence', () => {
  const delivery = order()
  transitionOrder(delivery, 'accepted', '', 'admin')
  transitionOrder(delivery, 'preparing', '', 'admin')
  transitionOrder(delivery, 'ready', '', 'admin')
  transitionOrder(delivery, 'out_for_delivery', '', 'admin')
  transitionOrder(delivery, 'delivered', '', 'admin')
  assert.equal(delivery.status, 'delivered')
})

test('provider delivery requires payment confirmation before acceptance', () => {
  const delivery = order('delivery', 'paystack')
  assert.equal(canTransition(delivery, 'accepted'), false)
  transitionOrder(delivery, 'payment_confirmed', '', 'payment')
  assert.equal(canTransition(delivery, 'accepted'), true)
})

test('pickup lifecycle uses pickup-specific statuses', () => {
  const pickup = order('pickup')
  transitionOrder(pickup, 'accepted', '', 'admin')
  transitionOrder(pickup, 'preparing', '', 'admin')
  transitionOrder(pickup, 'ready_for_pickup', '', 'admin')
  transitionOrder(pickup, 'collected', '', 'admin')
  assert.equal(pickup.status, 'collected')
})

test('terminal lifecycle statuses cannot advance', () => {
  const delivery = order()
  transitionOrder(delivery, 'accepted', '', 'admin')
  transitionOrder(delivery, 'preparing', '', 'admin')
  transitionOrder(delivery, 'ready', '', 'admin')
  transitionOrder(delivery, 'out_for_delivery', '', 'admin')
  transitionOrder(delivery, 'delivered', '', 'admin')
  assert.equal(canTransition(delivery, 'cancelled'), false)
})

test('public order status omits internal history reasons and actors', () => {
  const delivery = order()
  transitionOrder(delivery, 'accepted', 'Private staff note', 'admin-user-1')

  const status = publicOrderStatus(delivery)

  assert.deepEqual(
    status.statusHistory.map((entry) => Object.keys(entry).sort()),
    [['occurredAt', 'status'], ['occurredAt', 'status']],
  )
  assert.equal(JSON.stringify(status).includes('Private staff note'), false)
  assert.equal(JSON.stringify(status).includes('admin-user-1'), false)
})

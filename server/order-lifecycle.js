export const statusLabels = {
  order_placed: 'Order placed',
  payment_confirmed: 'Payment confirmed',
  payment_failed: 'Payment failed',
  accepted: 'Accepted',
  preparing: 'Preparing',
  ready: 'Ready',
  out_for_delivery: 'Out for delivery',
  delivered: 'Delivered',
  ready_for_pickup: 'Ready for pickup',
  collected: 'Collected',
  served: 'Served',
  cancelled: 'Cancelled',
  rejected: 'Rejected',
  refund_pending: 'Refund pending',
  refunded: 'Refunded',
  partially_refunded: 'Partially refunded',
}

const deliveryFlow = [
  'order_placed',
  'payment_confirmed',
  'accepted',
  'preparing',
  'ready',
  'out_for_delivery',
  'delivered',
]

const pickupFlow = [
  'order_placed',
  'accepted',
  'preparing',
  'ready_for_pickup',
  'collected',
]

const tableFlow = [
  'order_placed',
  'accepted',
  'preparing',
  'ready',
  'served',
]

const exceptionStatuses = [
  'payment_failed',
  'cancelled',
  'rejected',
  'refund_pending',
  'refunded',
  'partially_refunded',
]

export function initialOrderStatus(order) {
  return order.payment.method === 'pay_on_delivery' ||
    order.payment.method === 'pay_on_pickup'
    ? 'order_placed'
    : 'order_placed'
}

export function canTransition(order, nextStatus) {
  if (!statusLabels[nextStatus]) return false
  if (order.status === nextStatus) return false
  const isRefundCompletion =
    order.status === 'refund_pending' &&
    ['refunded', 'partially_refunded'].includes(nextStatus)
  const isPaymentFailureCancellation =
    order.status === 'payment_failed' && nextStatus === 'cancelled'
  if (
    exceptionStatuses.includes(order.status) &&
    !isRefundCompletion &&
    !isPaymentFailureCancellation
  ) {
    return false
  }

  if (nextStatus === 'cancelled' || nextStatus === 'rejected') {
    return !['delivered', 'collected', 'refunded', 'partially_refunded'].includes(
      order.status,
    )
  }

  if (nextStatus === 'refund_pending') {
    return ['paid', 'refunded', 'partially_refunded'].includes(
      order.paymentStatus,
    )
  }

  if (nextStatus === 'refunded' || nextStatus === 'partially_refunded') {
    return order.status === 'refund_pending'
  }

  if (nextStatus === 'payment_failed') {
    return order.status === 'order_placed'
  }

  if (nextStatus === 'payment_confirmed') {
    return (
      order.status === 'order_placed' &&
      order.payment.provider !== 'manual'
    )
  }

  const flow =
    order.fulfillment.type === 'delivery'
      ? deliveryFlow.filter(
          (status) =>
            status !== 'payment_confirmed' ||
            order.payment.provider !== 'manual',
        )
      : order.fulfillment.type === 'pickup'
        ? pickupFlow
        : tableFlow
  const currentIndex = flow.indexOf(order.status)
  const nextIndex = flow.indexOf(nextStatus)
  if (currentIndex < 0 || nextIndex < 0) return false

  if (
    order.fulfillment.type === 'delivery' &&
    order.payment.provider !== 'manual' &&
    order.status === 'order_placed' &&
    nextStatus === 'accepted'
  ) {
    return false
  }

  return nextIndex === currentIndex + 1
}

export function transitionOrder(order, nextStatus, reason, actor = 'system') {
  if (!canTransition(order, nextStatus)) {
    throw new Error(
      `Cannot change order ${order.orderId} from ${order.status} to ${nextStatus}.`,
    )
  }
  const previousStatus = order.status
  order.status = nextStatus
  order.statusHistory.push({
    status: nextStatus,
    previousStatus,
    reason: reason ?? '',
    actor,
    occurredAt: new Date().toISOString(),
  })
  return order
}

export function createOrderLifecycle(order) {
  const status = initialOrderStatus(order)
  order.status = status
  order.statusHistory = [
    {
      status,
      previousStatus: '',
      reason: 'Order created',
      actor: 'customer',
      occurredAt: new Date().toISOString(),
    },
  ]
  return order
}

export function publicOrderStatus(order) {
  return {
    orderId: order.orderId,
    status: order.status,
    statusLabel: statusLabels[order.status] ?? order.status,
    paymentStatus: order.paymentStatus,
    refundStatus: order.payment.refundStatus ?? null,
    fulfillmentType: order.fulfillment.type,
    statusHistory: order.statusHistory.map(({ status, occurredAt }) => ({
      status,
      occurredAt,
    })),
    riderTrackingUrl:
      order.status === 'out_for_delivery'
        ? order.riderTrackingUrl ?? null
        : null,
  }
}

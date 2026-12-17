from django.core.exceptions import ValidationError
from django.db import transaction

from apps.orders.models import Order


ALLOWED_STATUS_TRANSITIONS = {
    Order.Status.PENDING: {Order.Status.CONFIRMED, Order.Status.CANCELLED},
    Order.Status.CONFIRMED: {Order.Status.PREPARING, Order.Status.CANCELLED},
    Order.Status.PREPARING: {Order.Status.READY, Order.Status.CANCELLED},
    Order.Status.READY: {Order.Status.DISPATCHED, Order.Status.COMPLETED},
    Order.Status.DISPATCHED: {Order.Status.COMPLETED},
    Order.Status.COMPLETED: set(),
    Order.Status.CANCELLED: set(),
}


@transaction.atomic
def transition_order(*, order_id, new_status):
    order = Order.objects.select_for_update().get(pk=order_id)
    if new_status not in Order.Status.values:
        raise ValidationError({"status": "Unknown order status."})
    if new_status not in ALLOWED_STATUS_TRANSITIONS[order.status]:
        raise ValidationError(
            {"status": f"Cannot move an order from {order.status} to {new_status}."}
        )
    order.status = new_status
    order.full_clean()
    order.save(update_fields=["status", "updated_at"])
    return order

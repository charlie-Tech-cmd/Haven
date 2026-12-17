from django.core.exceptions import ValidationError
from django.test import TestCase

from apps.orders.models import Order
from apps.orders.services import transition_order


class OrderTransitionTests(TestCase):
    def setUp(self):
        self.order = Order.objects.create(
            fulfillment=Order.Fulfillment.PICKUP,
            customer_name="Customer",
            customer_phone="08012345678",
        )

    def test_order_moves_through_allowed_statuses(self):
        transition_order(order_id=self.order.pk, new_status=Order.Status.CONFIRMED)
        order = transition_order(
            order_id=self.order.pk,
            new_status=Order.Status.CANCELLED,
        )

        self.assertEqual(order.status, Order.Status.CANCELLED)

    def test_terminal_order_status_cannot_be_reopened(self):
        transition_order(order_id=self.order.pk, new_status=Order.Status.CANCELLED)

        with self.assertRaises(ValidationError):
            transition_order(order_id=self.order.pk, new_status=Order.Status.COMPLETED)

        self.order.refresh_from_db()
        self.assertEqual(self.order.status, Order.Status.CANCELLED)

import uuid

from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import models


class Order(models.Model):
    class Status(models.TextChoices):
        PENDING = "pending", "Pending"
        CONFIRMED = "confirmed", "Confirmed"
        PREPARING = "preparing", "Preparing"
        READY = "ready", "Ready"
        DISPATCHED = "dispatched", "Dispatched"
        COMPLETED = "completed", "Completed"
        CANCELLED = "cancelled", "Cancelled"

    class Fulfillment(models.TextChoices):
        PICKUP = "pickup", "Pickup"
        DELIVERY = "delivery", "Delivery"

    public_id = models.UUIDField(default=uuid.uuid4, unique=True, editable=False)
    customer = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="haven_orders",
    )
    status = models.CharField(max_length=12, choices=Status.choices, default=Status.PENDING)
    fulfillment = models.CharField(max_length=10, choices=Fulfillment.choices)
    customer_name = models.CharField(max_length=140)
    customer_phone = models.CharField(max_length=20)
    customer_email = models.EmailField(blank=True)
    delivery_zone = models.ForeignKey(
        "administration.DeliveryZone",
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="orders",
    )
    delivery_address = models.TextField(blank=True)
    currency = models.CharField(max_length=3, default="NGN")
    subtotal_kobo = models.PositiveBigIntegerField(default=0)
    discount_kobo = models.PositiveBigIntegerField(default=0)
    delivery_fee_kobo = models.PositiveBigIntegerField(default=0)
    service_fee_kobo = models.PositiveBigIntegerField(default=0)
    total_kobo = models.PositiveBigIntegerField(default=0)
    refunded_kobo = models.PositiveBigIntegerField(default=0)
    customer_note = models.CharField(max_length=500, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [models.Index(fields=["status", "created_at"])]

    def clean(self):
        expected_total = (
            self.subtotal_kobo
            - self.discount_kobo
            + self.delivery_fee_kobo
            + self.service_fee_kobo
        )
        errors = {}
        if self.discount_kobo > self.subtotal_kobo:
            errors["discount_kobo"] = "Discount cannot exceed the item subtotal."
        elif self.total_kobo != expected_total:
            errors["total_kobo"] = "Total must equal subtotal less discounts plus fees."
        if self.refunded_kobo > self.total_kobo:
            errors["refunded_kobo"] = "Refund cannot exceed the total paid."
        if errors:
            raise ValidationError(errors)

    def __str__(self):
        return str(self.public_id)


class OrderLine(models.Model):
    order = models.ForeignKey(Order, on_delete=models.CASCADE, related_name="lines")
    menu_item = models.ForeignKey(
        "menu.MenuItem",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="order_lines",
    )
    item_name = models.CharField(max_length=140)
    quantity = models.PositiveSmallIntegerField()
    unit_price_kobo = models.PositiveBigIntegerField()
    selected_extras = models.JSONField(default=list, blank=True)
    selected_modifiers = models.JSONField(default=dict, blank=True)

    def clean(self):
        if self.quantity < 1:
            raise ValidationError({"quantity": "Order line quantity must be at least one."})

    @property
    def line_total_kobo(self):
        return self.quantity * self.unit_price_kobo

    def __str__(self):
        return f"{self.quantity} × {self.item_name}"

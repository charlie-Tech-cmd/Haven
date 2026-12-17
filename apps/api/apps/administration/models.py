from django.core.exceptions import ValidationError
from django.db import models


class RestaurantSettings(models.Model):
    id = models.PositiveSmallIntegerField(primary_key=True, default=1, editable=False)
    business_name = models.CharField(max_length=160, default="Haven Kitchen Concept")
    telephone = models.CharField(max_length=32, blank=True)
    email = models.EmailField(blank=True)
    service_area = models.CharField(max_length=200, blank=True)
    opening_hours = models.JSONField(default=dict, blank=True)
    social_links = models.JSONField(default=dict, blank=True)
    delivery_enabled = models.BooleanField(default=False)
    dine_in_enabled = models.BooleanField(default=False)
    reservations_enabled = models.BooleanField(default=False)
    updated_at = models.DateTimeField(auto_now=True)

    def clean(self):
        if self.reservations_enabled and not self.dine_in_enabled:
            raise ValidationError(
                {"reservations_enabled": "Reservations require dine-in service to be enabled."}
            )

    def __str__(self):
        return self.business_name


class DeliveryZone(models.Model):
    name = models.CharField(max_length=100)
    slug = models.SlugField(max_length=110, unique=True)
    delivery_fee_kobo = models.PositiveBigIntegerField(default=0)
    is_active = models.BooleanField(default=False)
    display_order = models.PositiveSmallIntegerField(default=0)

    class Meta:
        ordering = ["display_order", "name"]

    def __str__(self):
        return self.name

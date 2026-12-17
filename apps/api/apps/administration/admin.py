from django.contrib import admin

from apps.administration.models import DeliveryZone, RestaurantSettings


@admin.register(RestaurantSettings)
class RestaurantSettingsAdmin(admin.ModelAdmin):
    list_display = ["business_name", "delivery_enabled", "dine_in_enabled", "reservations_enabled"]


@admin.register(DeliveryZone)
class DeliveryZoneAdmin(admin.ModelAdmin):
    list_display = ["name", "delivery_fee_kobo", "is_active", "display_order"]
    list_editable = ["is_active", "display_order"]
    prepopulated_fields = {"slug": ["name"]}

from django.contrib import admin

from apps.orders.models import Order, OrderLine


class OrderLineInline(admin.TabularInline):
    model = OrderLine
    extra = 0
    readonly_fields = ["item_name", "quantity", "unit_price_kobo", "selected_extras", "selected_modifiers"]


@admin.register(Order)
class OrderAdmin(admin.ModelAdmin):
    list_display = ["public_id", "status", "fulfillment", "total_kobo", "currency", "created_at"]
    list_filter = ["status", "fulfillment", "created_at"]
    readonly_fields = [field.name for field in Order._meta.fields]
    inlines = [OrderLineInline]

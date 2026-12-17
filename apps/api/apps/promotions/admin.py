from django.contrib import admin

from apps.promotions.models import Promotion


@admin.register(Promotion)
class PromotionAdmin(admin.ModelAdmin):
    list_display = ["code", "is_active", "starts_at", "ends_at", "use_count", "max_uses"]
    list_filter = ["is_active"]
    search_fields = ["code", "description"]

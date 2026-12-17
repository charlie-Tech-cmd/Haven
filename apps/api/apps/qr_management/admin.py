from django.contrib import admin

from apps.qr_management.models import QrCampaign, QrCode


class QrCodeInline(admin.TabularInline):
    model = QrCode
    extra = 0


@admin.register(QrCampaign)
class QrCampaignAdmin(admin.ModelAdmin):
    list_display = ["name", "source", "is_active", "starts_at", "ends_at"]
    list_filter = ["is_active"]
    inlines = [QrCodeInline]

from django.contrib import admin

from apps.analytics.models import AnalyticsEvent


@admin.register(AnalyticsEvent)
class AnalyticsEventAdmin(admin.ModelAdmin):
    list_display = ["event_type", "occurred_at", "order", "amount_kobo"]
    list_filter = ["event_type", "occurred_at"]
    readonly_fields = [field.name for field in AnalyticsEvent._meta.fields]

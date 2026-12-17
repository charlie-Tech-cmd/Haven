from django.contrib import admin

from apps.notifications.models import NotificationDelivery


@admin.register(NotificationDelivery)
class NotificationDeliveryAdmin(admin.ModelAdmin):
    list_display = ["channel", "event_type", "recipient", "status", "attempt_count", "created_at"]
    list_filter = ["channel", "status", "event_type"]
    readonly_fields = [field.name for field in NotificationDelivery._meta.fields]

    def has_add_permission(self, request):
        return False

from django.contrib import admin

from apps.staff.models import StaffProfile


@admin.register(StaffProfile)
class StaffProfileAdmin(admin.ModelAdmin):
    list_display = ["user", "role", "telephone", "is_active"]
    list_filter = ["role", "is_active"]
    search_fields = ["user__username", "user__email", "telephone"]

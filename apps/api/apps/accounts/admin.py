from django.contrib import admin

from apps.accounts.models import CustomerProfile


@admin.register(CustomerProfile)
class CustomerProfileAdmin(admin.ModelAdmin):
    list_display = ["user", "phone", "marketing_opt_in", "created_at"]
    search_fields = ["user__username", "user__email", "phone"]

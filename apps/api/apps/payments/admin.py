from django.contrib import admin

from apps.payments.models import PaymentTransaction


@admin.register(PaymentTransaction)
class PaymentTransactionAdmin(admin.ModelAdmin):
    list_display = ["reference", "provider", "status", "amount_kobo", "currency", "created_at"]
    list_filter = ["provider", "status", "created_at"]
    readonly_fields = [field.name for field in PaymentTransaction._meta.fields]

    def has_add_permission(self, request):
        return False

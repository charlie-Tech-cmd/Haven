from django.contrib import admin

from apps.rewards.models import RewardAccount, RewardLedgerEntry


@admin.register(RewardAccount)
class RewardAccountAdmin(admin.ModelAdmin):
    list_display = ["customer", "points_balance", "updated_at"]
    readonly_fields = ["points_balance", "updated_at"]


@admin.register(RewardLedgerEntry)
class RewardLedgerEntryAdmin(admin.ModelAdmin):
    list_display = ["account", "points_delta", "event_key", "order", "created_at"]
    readonly_fields = [field.name for field in RewardLedgerEntry._meta.fields]

    def has_add_permission(self, request):
        return False

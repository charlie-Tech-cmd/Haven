from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import models


class RewardAccount(models.Model):
    customer = models.OneToOneField(
        "accounts.CustomerProfile",
        on_delete=models.CASCADE,
        related_name="rewards",
    )
    points_balance = models.PositiveIntegerField(default=0)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return f"Rewards for {self.customer}"


class RewardLedgerEntry(models.Model):
    account = models.ForeignKey(
        RewardAccount,
        on_delete=models.PROTECT,
        related_name="entries",
    )
    points_delta = models.IntegerField()
    event_key = models.CharField(max_length=140, unique=True)
    description = models.CharField(max_length=240)
    order = models.ForeignKey(
        "orders.Order",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="reward_entries",
    )
    actor = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="haven_reward_entries",
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]

    def clean(self):
        if self.points_delta == 0:
            raise ValidationError({"points_delta": "A ledger entry must change the balance."})

    def __str__(self):
        return f"{self.points_delta:+} points ({self.event_key})"

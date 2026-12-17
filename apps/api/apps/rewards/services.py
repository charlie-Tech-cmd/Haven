from django.core.exceptions import ValidationError
from django.db import transaction

from apps.rewards.models import RewardAccount, RewardLedgerEntry


@transaction.atomic
def post_reward_entry(*, account_id, points_delta, event_key, description, order=None, actor=None):
    account = RewardAccount.objects.select_for_update().get(pk=account_id)
    if points_delta == 0:
        raise ValidationError({"points_delta": "A ledger entry must change the balance."})
    if account.points_balance + points_delta < 0:
        raise ValidationError({"points_delta": "Reward balance cannot become negative."})

    entry = RewardLedgerEntry(
        account=account,
        points_delta=points_delta,
        event_key=event_key,
        description=description,
        order=order,
        actor=actor,
    )
    entry.full_clean()
    entry.save()
    account.points_balance += points_delta
    account.save(update_fields=["points_balance", "updated_at"])
    return entry

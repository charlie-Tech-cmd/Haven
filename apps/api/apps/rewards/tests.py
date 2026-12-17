from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.test import TestCase

from apps.accounts.models import CustomerProfile
from apps.rewards.models import RewardAccount, RewardLedgerEntry
from apps.rewards.services import post_reward_entry


class RewardLedgerTests(TestCase):
    def setUp(self):
        user = get_user_model().objects.create_user(username="customer")
        profile = CustomerProfile.objects.create(user=user)
        self.account = RewardAccount.objects.create(customer=profile)

    def test_reward_entry_updates_balance_and_refuses_overspending(self):
        post_reward_entry(
            account_id=self.account.pk,
            points_delta=25,
            event_key="order-earned-1",
            description="Completed order reward",
        )

        with self.assertRaises(ValidationError):
            post_reward_entry(
                account_id=self.account.pk,
                points_delta=-26,
                event_key="overspend-1",
                description="Invalid redemption",
            )

        self.account.refresh_from_db()
        self.assertEqual(self.account.points_balance, 25)
        self.assertEqual(RewardLedgerEntry.objects.count(), 1)

from decimal import Decimal

from django.core.exceptions import ValidationError
from django.test import TestCase

from apps.inventory.models import Ingredient, StockAdjustment
from apps.inventory.services import adjust_stock


class StockAdjustmentTests(TestCase):
    def setUp(self):
        self.ingredient = Ingredient.objects.create(
            name="Rice",
            unit=Ingredient.Unit.KILOGRAM,
            stock_on_hand=Decimal("5"),
            low_stock_threshold=Decimal("2"),
        )

    def test_adjustment_updates_stock_and_records_audit_entry(self):
        adjustment = adjust_stock(
            ingredient_id=self.ingredient.pk,
            quantity_delta=Decimal("1.5"),
            reason="Supplier delivery",
        )

        self.ingredient.refresh_from_db()
        self.assertEqual(self.ingredient.stock_on_hand, Decimal("6.500"))
        self.assertEqual(adjustment.quantity_delta, Decimal("1.500"))
        self.assertEqual(StockAdjustment.objects.count(), 1)

    def test_adjustment_cannot_make_stock_negative(self):
        with self.assertRaises(ValidationError):
            adjust_stock(
                ingredient_id=self.ingredient.pk,
                quantity_delta=Decimal("-6"),
                reason="Incorrect count",
            )

        self.ingredient.refresh_from_db()
        self.assertEqual(self.ingredient.stock_on_hand, Decimal("5.000"))
        self.assertEqual(StockAdjustment.objects.count(), 0)

from decimal import Decimal

from django.core.exceptions import ValidationError
from django.db import transaction

from apps.inventory.models import Ingredient, StockAdjustment


@transaction.atomic
def adjust_stock(*, ingredient_id, quantity_delta, reason, actor=None):
    delta = Decimal(str(quantity_delta))
    ingredient = Ingredient.objects.select_for_update().get(pk=ingredient_id)
    new_stock = ingredient.stock_on_hand + delta
    if delta == 0:
        raise ValidationError({"quantity_delta": "An adjustment must change stock."})
    if new_stock < 0:
        raise ValidationError({"quantity_delta": "Stock adjustment cannot make stock negative."})

    adjustment = StockAdjustment(
        ingredient=ingredient,
        quantity_delta=delta,
        reason=reason,
        actor=actor,
    )
    adjustment.full_clean()
    adjustment.save()
    ingredient.stock_on_hand = new_stock
    ingredient.full_clean()
    ingredient.save(update_fields=["stock_on_hand", "updated_at"])
    return adjustment

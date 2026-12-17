from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import models


class Ingredient(models.Model):
    class Unit(models.TextChoices):
        GRAM = "g", "Gram"
        KILOGRAM = "kg", "Kilogram"
        MILLILITRE = "ml", "Millilitre"
        LITRE = "l", "Litre"
        EACH = "each", "Each"
        PACK = "pack", "Pack"

    name = models.CharField(max_length=140, unique=True)
    unit = models.CharField(max_length=8, choices=Unit.choices)
    stock_on_hand = models.DecimalField(max_digits=12, decimal_places=3, default=0)
    low_stock_threshold = models.DecimalField(max_digits=12, decimal_places=3, default=0)
    supplier_name = models.CharField(max_length=140, blank=True)
    supplier_contact = models.CharField(max_length=80, blank=True)
    is_active = models.BooleanField(default=True)
    updated_at = models.DateTimeField(auto_now=True)

    def clean(self):
        if self.stock_on_hand < 0:
            raise ValidationError({"stock_on_hand": "Stock cannot be negative."})
        if self.low_stock_threshold < 0:
            raise ValidationError(
                {"low_stock_threshold": "The low-stock threshold cannot be negative."}
            )

    @property
    def is_low_stock(self):
        return self.stock_on_hand <= self.low_stock_threshold

    def __str__(self):
        return f"{self.name} ({self.get_unit_display()})"


class StockAdjustment(models.Model):
    ingredient = models.ForeignKey(
        Ingredient,
        on_delete=models.PROTECT,
        related_name="adjustments",
    )
    quantity_delta = models.DecimalField(max_digits=12, decimal_places=3)
    reason = models.CharField(max_length=240)
    actor = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="haven_stock_adjustments",
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]

    def clean(self):
        if self.quantity_delta == 0:
            raise ValidationError({"quantity_delta": "An adjustment must change stock."})

    def __str__(self):
        return f"{self.ingredient.name}: {self.quantity_delta}"


class RecipeIngredient(models.Model):
    menu_item = models.ForeignKey(
        "menu.MenuItem",
        on_delete=models.CASCADE,
        related_name="recipe_ingredients",
    )
    ingredient = models.ForeignKey(
        Ingredient,
        on_delete=models.PROTECT,
        related_name="recipes",
    )
    quantity = models.DecimalField(max_digits=12, decimal_places=3)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["menu_item", "ingredient"],
                name="unique_recipe_ingredient",
            )
        ]

    def clean(self):
        if self.quantity <= 0:
            raise ValidationError({"quantity": "Recipe quantities must be positive."})

    def __str__(self):
        return f"{self.quantity} {self.ingredient.unit} {self.ingredient.name}"

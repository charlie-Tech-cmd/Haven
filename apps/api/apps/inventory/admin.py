from django.contrib import admin

from apps.inventory.models import Ingredient, RecipeIngredient, StockAdjustment


@admin.register(Ingredient)
class IngredientAdmin(admin.ModelAdmin):
    list_display = ["name", "unit", "stock_on_hand", "low_stock_threshold", "is_low_stock", "is_active"]
    list_filter = ["unit", "is_active"]
    search_fields = ["name", "supplier_name"]
    readonly_fields = ["stock_on_hand", "updated_at"]


@admin.register(StockAdjustment)
class StockAdjustmentAdmin(admin.ModelAdmin):
    list_display = ["ingredient", "quantity_delta", "reason", "actor", "created_at"]
    readonly_fields = [field.name for field in StockAdjustment._meta.fields]

    def has_add_permission(self, request):
        return False


@admin.register(RecipeIngredient)
class RecipeIngredientAdmin(admin.ModelAdmin):
    list_display = ["menu_item", "ingredient", "quantity"]

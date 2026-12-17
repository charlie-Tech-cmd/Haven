from django.core.exceptions import ValidationError
from django.db import models


class MenuCategory(models.Model):
    name = models.CharField(max_length=100, unique=True)
    slug = models.SlugField(max_length=110, unique=True)
    is_active = models.BooleanField(default=True)
    display_order = models.PositiveSmallIntegerField(default=0)

    class Meta:
        ordering = ["display_order", "name"]
        verbose_name_plural = "menu categories"

    def __str__(self):
        return self.name


class MenuItem(models.Model):
    category = models.ForeignKey(
        MenuCategory,
        on_delete=models.PROTECT,
        related_name="items",
    )
    slug = models.SlugField(max_length=140, unique=True)
    name = models.CharField(max_length=140)
    description = models.TextField(blank=True)
    portion = models.CharField(max_length=100, blank=True)
    ingredients = models.JSONField(default=list, blank=True)
    allergens = models.JSONField(default=list, blank=True)
    dietary = models.JSONField(default=list, blank=True)
    preparation_minutes = models.PositiveSmallIntegerField(default=0)
    image_url = models.URLField(max_length=500, blank=True)
    price_kobo = models.PositiveBigIntegerField()
    extras = models.JSONField(default=list, blank=True)
    modifiers = models.JSONField(default=list, blank=True)
    is_featured = models.BooleanField(default=False)
    is_available = models.BooleanField(default=True)
    is_published = models.BooleanField(default=False)
    display_order = models.PositiveSmallIntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["display_order", "name"]

    def clean(self):
        for field_name in ("ingredients", "allergens", "dietary", "extras", "modifiers"):
            if not isinstance(getattr(self, field_name), list):
                raise ValidationError({field_name: "This value must be a list."})
        for extra in self.extras:
            if not isinstance(extra, dict) or not extra.get("id") or not extra.get("name"):
                raise ValidationError({"extras": "Each extra needs an id and name."})
            if not isinstance(extra.get("price_kobo"), int) or extra["price_kobo"] < 0:
                raise ValidationError({"extras": "Each extra needs a non-negative price_kobo."})

    def __str__(self):
        return self.name

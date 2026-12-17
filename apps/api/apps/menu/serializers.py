from rest_framework import serializers

from apps.menu.models import MenuItem


class MenuItemSerializer(serializers.ModelSerializer):
    category = serializers.CharField(source="category.name", read_only=True)
    available = serializers.BooleanField(source="is_available", read_only=True)
    featured = serializers.BooleanField(source="is_featured", read_only=True)

    class Meta:
        model = MenuItem
        fields = [
            "id",
            "slug",
            "name",
            "description",
            "category",
            "portion",
            "ingredients",
            "allergens",
            "dietary",
            "preparation_minutes",
            "image_url",
            "price_kobo",
            "extras",
            "modifiers",
            "featured",
            "available",
        ]

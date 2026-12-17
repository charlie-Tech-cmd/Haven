from rest_framework import status
from rest_framework.test import APITestCase

from apps.menu.models import MenuCategory, MenuItem


class PublicMenuApiTests(APITestCase):
    def test_menu_only_returns_published_items_and_uses_naira_subunits(self):
        category = MenuCategory.objects.create(name="Rice", slug="rice")
        published = MenuItem.objects.create(
            category=category,
            slug="jollof",
            name="Party jollof",
            price_kobo=480000,
            is_published=True,
        )
        MenuItem.objects.create(
            category=category,
            slug="draft",
            name="Draft item",
            price_kobo=100000,
        )

        response = self.client.get("/api/v1/menu/")

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(response.data), 1)
        self.assertEqual(response.data[0]["id"], published.pk)
        self.assertEqual(response.data[0]["price_kobo"], 480000)
        self.assertEqual(response.data[0]["category"], "Rice")

    def test_health_endpoint_is_public(self):
        response = self.client.get("/api/v1/health/")

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data, {"status": "ok"})

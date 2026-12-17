from rest_framework import status
from rest_framework.test import APITestCase

from apps.administration.models import DeliveryZone, RestaurantSettings
from apps.menu.models import MenuCategory, MenuItem


class CheckoutQuoteTests(APITestCase):
    def setUp(self):
        self.category = MenuCategory.objects.create(name="Rice", slug="rice")
        self.item = MenuItem.objects.create(
            category=self.category,
            slug="jollof",
            name="Party jollof",
            description="Smoky tomato rice.",
            price_kobo=480000,
            extras=[
                {"id": "chicken", "name": "Grilled chicken", "price_kobo": 180000}
            ],
            is_published=True,
        )

    def test_quote_recalculates_item_and_extra_prices_on_the_server(self):
        response = self.client.post(
            "/api/v1/checkout/quote/",
            {
                "fulfillment": "pickup",
                "items": [
                    {
                        "menu_item_id": self.item.pk,
                        "quantity": 2,
                        "extra_ids": ["chicken"],
                    }
                ],
            },
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["subtotal_kobo"], 1320000)
        self.assertEqual(response.data["total_kobo"], 1320000)
        self.assertEqual(response.data["items"][0]["unit_price_kobo"], 660000)

    def test_unavailable_items_cannot_be_quoted(self):
        self.item.is_available = False
        self.item.save(update_fields=["is_available"])

        response = self.client.post(
            "/api/v1/checkout/quote/",
            {
                "fulfillment": "pickup",
                "items": [{"menu_item_id": self.item.pk, "quantity": 1}],
            },
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_delivery_requires_enabled_service_and_active_zone(self):
        response = self.client.post(
            "/api/v1/checkout/quote/",
            {
                "fulfillment": "delivery",
                "delivery_zone": "verified-zone",
                "items": [{"menu_item_id": self.item.pk, "quantity": 1}],
            },
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

        RestaurantSettings.objects.create(delivery_enabled=True)
        DeliveryZone.objects.create(
            name="Verified zone",
            slug="verified-zone",
            delivery_fee_kobo=25000,
            is_active=True,
        )
        response = self.client.post(
            "/api/v1/checkout/quote/",
            {
                "fulfillment": "delivery",
                "delivery_zone": "verified-zone",
                "items": [{"menu_item_id": self.item.pk, "quantity": 1}],
            },
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["delivery_fee_kobo"], 25000)
        self.assertEqual(response.data["total_kobo"], 505000)

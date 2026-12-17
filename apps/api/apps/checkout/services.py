from django.core.exceptions import ValidationError

from apps.administration.models import DeliveryZone, RestaurantSettings
from apps.menu.models import MenuItem


def build_quote(*, lines, fulfillment, delivery_zone_slug=None):
    menu_items = MenuItem.objects.in_bulk(
        {line["menu_item_id"] for line in lines}
    )
    quote_lines = []
    subtotal_kobo = 0

    for line in lines:
        item = menu_items.get(line["menu_item_id"])
        if item is None or not item.is_published or not item.is_available:
            raise ValidationError(
                {"items": f"Menu item {line['menu_item_id']} is not currently available."}
            )

        extras_by_id = {extra["id"]: extra for extra in item.extras}
        selected_extras = []
        extra_total_kobo = 0
        for extra_id in line.get("extra_ids", []):
            extra = extras_by_id.get(extra_id)
            if extra is None:
                raise ValidationError(
                    {"items": f"Extra {extra_id} is not available for {item.name}."}
                )
            extra_price = extra.get("price_kobo")
            if not isinstance(extra_price, int) or isinstance(extra_price, bool) or extra_price < 0:
                raise ValidationError(
                    {"items": f"Extra pricing is not configured for {item.name}."}
                )
            selected_extras.append(
                {
                    "id": extra["id"],
                    "name": extra["name"],
                    "price_kobo": extra_price,
                }
            )
            extra_total_kobo += extra_price

        quantity = line["quantity"]
        unit_price_kobo = item.price_kobo + extra_total_kobo
        line_total_kobo = unit_price_kobo * quantity
        subtotal_kobo += line_total_kobo
        quote_lines.append(
            {
                "menu_item_id": item.pk,
                "slug": item.slug,
                "name": item.name,
                "quantity": quantity,
                "selected_extras": selected_extras,
                "unit_price_kobo": unit_price_kobo,
                "total_kobo": line_total_kobo,
            }
        )

    delivery_fee_kobo = 0
    if fulfillment == "delivery":
        if not RestaurantSettings.objects.filter(pk=1, delivery_enabled=True).exists():
            raise ValidationError({"fulfillment": "Delivery is not currently enabled."})
        if not delivery_zone_slug:
            raise ValidationError({"delivery_zone": "Choose an active delivery zone."})
        try:
            zone = DeliveryZone.objects.get(slug=delivery_zone_slug, is_active=True)
        except DeliveryZone.DoesNotExist as error:
            raise ValidationError(
                {"delivery_zone": "The selected delivery zone is not available."}
            ) from error
        delivery_fee_kobo = zone.delivery_fee_kobo

    return {
        "currency": "NGN",
        "fulfillment": fulfillment,
        "items": quote_lines,
        "subtotal_kobo": subtotal_kobo,
        "discount_kobo": 0,
        "delivery_fee_kobo": delivery_fee_kobo,
        "service_fee_kobo": 0,
        "total_kobo": subtotal_kobo + delivery_fee_kobo,
    }

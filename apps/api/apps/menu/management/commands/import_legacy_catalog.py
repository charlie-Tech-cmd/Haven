import json
from pathlib import Path

from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.utils.text import slugify

from apps.menu.models import MenuCategory, MenuItem


def _convert_price_keys(values):
    return [
        {
            "id": value["id"],
            "name": value["name"],
            "price_kobo": value.get("priceKobo", value.get("price_kobo", 0)),
        }
        for value in values
    ]


class Command(BaseCommand):
    help = "Import the existing Express menu catalog into Django without overwriting by default."

    def add_arguments(self, parser):
        parser.add_argument("source", type=Path, help="Path to the existing catalog.json file.")
        parser.add_argument(
            "--update",
            action="store_true",
            help="Update matching menu items with values from the source catalog.",
        )

    @transaction.atomic
    def handle(self, *args, **options):
        source = options["source"]
        if not source.is_file():
            raise CommandError(f"Catalog file does not exist: {source}")
        try:
            rows = json.loads(source.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError) as error:
            raise CommandError(f"Could not read catalog file {source}: {error}") from error
        if not isinstance(rows, list):
            raise CommandError("Catalog JSON must contain a list of menu items.")

        imported = 0
        unchanged = 0
        for row in rows:
            if not isinstance(row, dict) or not row.get("slug") or not row.get("name"):
                raise CommandError("Every catalog item must be an object with a slug and name.")
            category_name = str(row.get("category") or "Other").strip()
            category, _ = MenuCategory.objects.get_or_create(
                slug=slugify(category_name) or "other",
                defaults={"name": category_name},
            )
            values = {
                "category": category,
                "name": row["name"],
                "description": row.get("description", ""),
                "portion": row.get("portion", ""),
                "ingredients": row.get("ingredients", []),
                "allergens": row.get("allergens", []),
                "dietary": row.get("dietary", []),
                "preparation_minutes": row.get("preparationMinutes", 0),
                "image_url": row.get("image", ""),
                "price_kobo": row.get("priceKobo"),
                "extras": _convert_price_keys(row.get("extras", [])),
                "modifiers": row.get("modifiers", []),
                "is_featured": row.get("featured", False),
                "is_available": row.get("available", True),
                "is_published": True,
            }
            if values["price_kobo"] is None:
                raise CommandError(f"Menu item {row['slug']} has no priceKobo value.")
            item, created = MenuItem.objects.get_or_create(
                slug=row["slug"],
                defaults=values,
            )
            if created:
                item.full_clean()
                item.save()
                imported += 1
            elif options["update"]:
                for field, value in values.items():
                    setattr(item, field, value)
                item.full_clean()
                item.save()
                imported += 1
            else:
                unchanged += 1

        self.stdout.write(
            self.style.SUCCESS(
                f"Catalog import complete: {imported} imported or updated, {unchanged} unchanged."
            )
        )

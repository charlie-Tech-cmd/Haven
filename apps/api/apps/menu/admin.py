from django.contrib import admin

from apps.menu.models import MenuCategory, MenuItem


@admin.register(MenuCategory)
class MenuCategoryAdmin(admin.ModelAdmin):
    list_display = ["name", "is_active", "display_order"]
    list_editable = ["is_active", "display_order"]
    prepopulated_fields = {"slug": ["name"]}


@admin.register(MenuItem)
class MenuItemAdmin(admin.ModelAdmin):
    list_display = ["name", "category", "price_kobo", "is_available", "is_published", "is_featured"]
    list_filter = ["category", "is_available", "is_published", "is_featured"]
    list_editable = ["price_kobo", "is_available", "is_published", "is_featured"]
    search_fields = ["name", "description", "slug"]
    prepopulated_fields = {"slug": ["name"]}

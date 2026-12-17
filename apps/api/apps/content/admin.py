from django.contrib import admin

from apps.content.models import PublishedPage


@admin.register(PublishedPage)
class PublishedPageAdmin(admin.ModelAdmin):
    list_display = ["title", "slug", "status", "published_at"]
    list_filter = ["status"]
    prepopulated_fields = {"slug": ["title"]}

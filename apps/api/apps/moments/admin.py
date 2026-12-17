from django.contrib import admin

from apps.moments.models import HavenMoment


@admin.register(HavenMoment)
class HavenMomentAdmin(admin.ModelAdmin):
    list_display = ["title", "is_published", "published_at", "created_at"]
    list_filter = ["is_published"]
    filter_horizontal = ["menu_items"]
    prepopulated_fields = {"slug": ["title"]}

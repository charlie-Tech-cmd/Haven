from django.db import models


class HavenMoment(models.Model):
    title = models.CharField(max_length=160)
    slug = models.SlugField(max_length=170, unique=True)
    description = models.TextField(blank=True)
    image_url = models.URLField(max_length=500, blank=True)
    menu_items = models.ManyToManyField("menu.MenuItem", blank=True, related_name="moments")
    is_published = models.BooleanField(default=False)
    published_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-published_at", "title"]

    def __str__(self):
        return self.title

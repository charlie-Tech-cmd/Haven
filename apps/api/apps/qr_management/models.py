import uuid

from django.db import models


class QrCampaign(models.Model):
    name = models.CharField(max_length=140)
    source = models.CharField(max_length=100, blank=True)
    starts_at = models.DateTimeField(null=True, blank=True)
    ends_at = models.DateTimeField(null=True, blank=True)
    is_active = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return self.name


class QrCode(models.Model):
    public_id = models.UUIDField(default=uuid.uuid4, unique=True, editable=False)
    campaign = models.ForeignKey(
        QrCampaign,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="codes",
    )
    label = models.CharField(max_length=120)
    destination_path = models.CharField(max_length=300)
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return self.label

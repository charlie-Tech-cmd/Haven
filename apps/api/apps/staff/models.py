from django.conf import settings
from django.db import models


class StaffProfile(models.Model):
    class Role(models.TextChoices):
        ADMIN = "admin", "Administrator"
        MANAGER = "manager", "Manager"
        KITCHEN = "kitchen", "Kitchen"
        DELIVERY = "delivery", "Delivery"

    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="haven_staff_profile",
    )
    role = models.CharField(max_length=12, choices=Role.choices)
    telephone = models.CharField(max_length=20, blank=True)
    is_active = models.BooleanField(default=True)

    def __str__(self):
        return f"{self.user.get_username()} ({self.get_role_display()})"

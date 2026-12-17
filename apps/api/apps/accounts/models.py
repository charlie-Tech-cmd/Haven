from django.conf import settings
from django.core.validators import RegexValidator
from django.db import models


class CustomerProfile(models.Model):
    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="haven_customer_profile",
    )
    phone = models.CharField(
        max_length=14,
        blank=True,
        validators=[
            RegexValidator(
                r"^(?:\+234|0)[789]\d{9}$",
                "Enter a Nigerian mobile number, for example 08012345678 or +2348012345678.",
            )
        ],
    )
    marketing_opt_in = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return self.user.get_username()

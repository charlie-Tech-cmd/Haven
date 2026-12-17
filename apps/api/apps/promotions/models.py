from django.core.exceptions import ValidationError
from django.db import models
from django.utils import timezone


class Promotion(models.Model):
    code = models.CharField(max_length=40, unique=True)
    description = models.CharField(max_length=240, blank=True)
    percentage_basis_points = models.PositiveSmallIntegerField(default=0)
    fixed_discount_kobo = models.PositiveBigIntegerField(default=0)
    starts_at = models.DateTimeField(null=True, blank=True)
    ends_at = models.DateTimeField(null=True, blank=True)
    max_uses = models.PositiveIntegerField(null=True, blank=True)
    use_count = models.PositiveIntegerField(default=0)
    is_active = models.BooleanField(default=False)

    def clean(self):
        if self.percentage_basis_points > 10000:
            raise ValidationError(
                {"percentage_basis_points": "Percentage discount cannot exceed 100%."}
            )
        if self.starts_at and self.ends_at and self.ends_at <= self.starts_at:
            raise ValidationError({"ends_at": "Promotion end must be after its start."})

    @property
    def is_current(self):
        now = timezone.now()
        return (
            self.is_active
            and (self.starts_at is None or self.starts_at <= now)
            and (self.ends_at is None or self.ends_at > now)
            and (self.max_uses is None or self.use_count < self.max_uses)
        )

    def __str__(self):
        return self.code

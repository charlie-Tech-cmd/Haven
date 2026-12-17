from django.contrib.auth import get_user_model
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework import serializers

from apps.accounts.models import CustomerProfile, nigerian_mobile_validator


class RegistrationSerializer(serializers.Serializer):
    username = serializers.CharField(min_length=3, max_length=150)
    email = serializers.EmailField(max_length=254)
    password = serializers.CharField(
        min_length=12,
        max_length=256,
        trim_whitespace=False,
        write_only=True,
    )
    phone = serializers.CharField(max_length=14, required=False, allow_blank=True)

    def validate_username(self, value):
        username = value.strip()
        if len(username) < 3:
            raise serializers.ValidationError(
                "Enter a username with at least 3 characters."
            )
        user_model = get_user_model()
        if user_model.objects.filter(username__iexact=username).exists():
            raise serializers.ValidationError("This username is unavailable.")
        return username

    def validate_password(self, value):
        candidate = get_user_model()(
            username=self.initial_data.get("username", ""),
            email=self.initial_data.get("email", ""),
        )
        try:
            validate_password(value, user=candidate)
        except DjangoValidationError as error:
            raise serializers.ValidationError(error.messages) from error
        return value

    def validate_phone(self, value):
        if value:
            try:
                nigerian_mobile_validator(value)
            except DjangoValidationError as error:
                raise serializers.ValidationError(error.messages) from error
        return value

    def create(self, validated_data):
        phone = validated_data.pop("phone", "")
        user = get_user_model().objects.create_user(**validated_data)
        CustomerProfile.objects.create(user=user, phone=phone)
        return user

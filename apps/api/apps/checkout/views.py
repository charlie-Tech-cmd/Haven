from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.checkout.serializers import CheckoutQuoteSerializer
from apps.checkout.services import build_quote


class CheckoutQuoteView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []

    def post(self, request):
        serializer = CheckoutQuoteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            quote = build_quote(
                lines=serializer.validated_data["items"],
                fulfillment=serializer.validated_data["fulfillment"],
                delivery_zone_slug=serializer.validated_data.get("delivery_zone"),
            )
        except DjangoValidationError as error:
            detail = error.message_dict if hasattr(error, "message_dict") else error.messages
            raise ValidationError(detail) from error
        return Response(quote)

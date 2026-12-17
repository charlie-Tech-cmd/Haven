from rest_framework import serializers


class CartLineSerializer(serializers.Serializer):
    menu_item_id = serializers.IntegerField(min_value=1)
    quantity = serializers.IntegerField(min_value=1, max_value=99)
    extra_ids = serializers.ListField(
        child=serializers.CharField(max_length=80),
        required=False,
        default=list,
        max_length=20,
    )

    def validate_extra_ids(self, value):
        if len(value) != len(set(value)):
            raise serializers.ValidationError("An extra can only be selected once per item.")
        return value


class CheckoutQuoteSerializer(serializers.Serializer):
    items = CartLineSerializer(many=True, allow_empty=False, max_length=50)
    fulfillment = serializers.ChoiceField(choices=("pickup", "delivery"))
    delivery_zone = serializers.SlugField(max_length=110, required=False, allow_blank=False)

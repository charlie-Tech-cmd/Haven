from rest_framework.generics import ListAPIView, RetrieveAPIView
from rest_framework.permissions import AllowAny

from apps.menu.models import MenuItem
from apps.menu.serializers import MenuItemSerializer


class MenuItemListView(ListAPIView):
    serializer_class = MenuItemSerializer
    permission_classes = [AllowAny]
    authentication_classes = []

    def get_queryset(self):
        return (
            MenuItem.objects.filter(is_published=True, category__is_active=True)
            .select_related("category")
            .order_by("category__display_order", "display_order", "name")
        )


class MenuItemDetailView(RetrieveAPIView):
    serializer_class = MenuItemSerializer
    permission_classes = [AllowAny]
    authentication_classes = []
    lookup_field = "slug"

    def get_queryset(self):
        return MenuItem.objects.filter(
            is_published=True,
            category__is_active=True,
        ).select_related("category")

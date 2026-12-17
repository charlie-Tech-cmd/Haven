from django.urls import path
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.views import (
    CsrfTokenView,
    CurrentUserView,
    LoginView,
    LogoutView,
    RegistrationView,
)
from apps.checkout.views import CheckoutQuoteView
from apps.menu.views import MenuItemDetailView, MenuItemListView


class HealthView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []

    def get(self, request):
        return Response({"status": "ok"})


urlpatterns = [
    path("health/", HealthView.as_view(), name="health"),
    path("auth/csrf/", CsrfTokenView.as_view(), name="auth-csrf"),
    path("auth/register/", RegistrationView.as_view(), name="auth-register"),
    path("auth/login/", LoginView.as_view(), name="auth-login"),
    path("auth/me/", CurrentUserView.as_view(), name="auth-me"),
    path("auth/logout/", LogoutView.as_view(), name="auth-logout"),
    path("menu/", MenuItemListView.as_view(), name="menu-list"),
    path("menu/<slug:slug>/", MenuItemDetailView.as_view(), name="menu-detail"),
    path("checkout/quote/", CheckoutQuoteView.as_view(), name="checkout-quote"),
]

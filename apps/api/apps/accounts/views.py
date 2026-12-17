from django.contrib.auth import authenticate, login, logout
from django.db import IntegrityError, transaction
from django.http import JsonResponse
from django.utils.decorators import method_decorator
from django.views.decorators.csrf import csrf_protect, ensure_csrf_cookie
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.throttling import AnonRateThrottle, ScopedRateThrottle
from rest_framework.exceptions import ValidationError
from rest_framework.views import APIView

from apps.accounts.models import CustomerProfile
from apps.accounts.serializers import RegistrationSerializer


def public_user(user):
    profile = CustomerProfile.objects.filter(user=user).only("phone").first()
    return {
        "id": user.pk,
        "username": user.get_username(),
        "email": user.email,
        "phone": profile.phone if profile else "",
    }


class CsrfTokenView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]
    throttle_classes = [AnonRateThrottle]

    @method_decorator(ensure_csrf_cookie)
    def get(self, request):
        from django.middleware.csrf import get_token

        return JsonResponse({"csrfToken": get_token(request)})


@method_decorator(csrf_protect, name="dispatch")
class RegistrationView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]
    throttle_classes = [AnonRateThrottle, ScopedRateThrottle]
    throttle_scope = "authentication"

    def post(self, request):
        serializer = RegistrationSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            with transaction.atomic():
                user = serializer.save()
        except IntegrityError as error:
            raise ValidationError(
                {"username": "This username is unavailable."}
            ) from error
        login(request, user)
        return JsonResponse({"user": public_user(user)}, status=201)


@method_decorator(csrf_protect, name="dispatch")
class LoginView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]
    throttle_classes = [AnonRateThrottle, ScopedRateThrottle]
    throttle_scope = "authentication"

    def post(self, request):
        username = request.data.get("username")
        password = request.data.get("password")
        if (
            not isinstance(username, str)
            or not username.strip()
            or len(username) > 150
            or not isinstance(password, str)
            or not password
            or len(password) > 256
        ):
            raise ValidationError("Enter a username and password.")
        user = authenticate(
            request,
            username=username.strip(),
            password=password,
        )
        if user is None or not user.is_active:
            raise ValidationError("The username or password is incorrect.")
        login(request, user)
        return JsonResponse({"user": public_user(user)})


class CurrentUserView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        return JsonResponse({"user": public_user(request.user)})


@method_decorator(csrf_protect, name="dispatch")
class LogoutView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        logout(request)
        return JsonResponse({"loggedOut": True})

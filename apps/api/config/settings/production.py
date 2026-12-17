import os

from django.core.exceptions import ImproperlyConfigured

from .base import *


if DEBUG:
    raise ImproperlyConfigured("DJANGO_DEBUG must be false in production.")
if SECRET_KEY == DEVELOPMENT_SECRET or len(SECRET_KEY) < 50:
    raise ImproperlyConfigured("Set a unique DJANGO_SECRET_KEY of at least 50 characters.")
if not DATABASE_URL or not DATABASES["default"]["ENGINE"].endswith("postgresql"):
    raise ImproperlyConfigured("Production requires a PostgreSQL DATABASE_URL.")
if not os.getenv("DJANGO_ALLOWED_HOSTS", "").strip():
    raise ImproperlyConfigured("Set DJANGO_ALLOWED_HOSTS for production.")

SECURE_SSL_REDIRECT = os.getenv("DJANGO_SECURE_SSL_REDIRECT", "true").lower() in {
    "1",
    "true",
    "yes",
}
SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
SESSION_COOKIE_SECURE = True
CSRF_COOKIE_SECURE = True
SECURE_HSTS_SECONDS = int(os.getenv("DJANGO_HSTS_SECONDS", "31536000"))
SECURE_HSTS_INCLUDE_SUBDOMAINS = True
SECURE_HSTS_PRELOAD = True

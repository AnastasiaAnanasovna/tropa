"""Production settings for deployment behind the trusted Nginx proxy."""

from django.core.exceptions import ImproperlyConfigured

from .base import *  # noqa: F403
from .base import BACKEND_DIR, DATABASES, REST_FRAMEWORK, SECRET_KEY, SIMPLE_JWT, env

DEBUG = False
ENABLE_DEMO_DATA = False

if "CHANGE_ME" in (SECRET_KEY, SIMPLE_JWT["SIGNING_KEY"], DATABASES["default"]["PASSWORD"]):
    raise ImproperlyConfigured("Replace the production secret placeholders before starting Django.")

USE_X_FORWARDED_HOST = True
SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
SECURE_SSL_ENABLED = env.bool("SECURE_SSL_ENABLED", default=True)
SECURE_SSL_REDIRECT = SECURE_SSL_ENABLED
SECURE_REDIRECT_EXEMPT = [r"^healthz/$"]
SESSION_COOKIE_SECURE = SECURE_SSL_ENABLED
CSRF_COOKIE_SECURE = SECURE_SSL_ENABLED
SECURE_HSTS_SECONDS = 31536000 if SECURE_SSL_ENABLED else 0
SECURE_HSTS_INCLUDE_SUBDOMAINS = SECURE_SSL_ENABLED
SECURE_HSTS_PRELOAD = SECURE_SSL_ENABLED

# The shared volumes are written by Django and served read-only by Nginx.
STATIC_URL = "/static/"
STATIC_ROOT = BACKEND_DIR / "staticfiles"
MEDIA_ROOT = BACKEND_DIR / "media"

# Swagger provides an interactive API UI with the local sidecar assets.
REST_FRAMEWORK = {
    **REST_FRAMEWORK,
    "DEFAULT_RENDERER_CLASSES": ["rest_framework.renderers.JSONRenderer"],
}

EMAIL_HOST_USER = env("EMAIL_HOST_USER", default="")
EMAIL_HOST_PASSWORD = env("EMAIL_HOST_PASSWORD", default="")
EMAIL_USE_TLS = env.bool("EMAIL_USE_TLS", default=False)
EMAIL_USE_SSL = env.bool("EMAIL_USE_SSL", default=False)
EMAIL_TIMEOUT = env.int("EMAIL_TIMEOUT", default=10)

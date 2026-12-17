"""Local development settings."""

import socket

from .base import *  # noqa: F403
from .base import env

DEBUG = True
ENABLE_DEMO_DATA = True
DEMO_PASSWORDS = {
    role: env(f"DEMO_{role.upper()}_PASSWORD", default="") for role in ("buyer", "manager", "admin")
}

INSTALLED_APPS += ["debug_toolbar"]  # noqa: F405
MIDDLEWARE.insert(1, "debug_toolbar.middleware.DebugToolbarMiddleware")  # noqa: F405

CORS_ALLOWED_ORIGINS = env.list(
    "CORS_ALLOWED_ORIGINS",
    default=["http://localhost:5173"],
)

INTERNAL_IPS = env.list(
    "INTERNAL_IPS",
    default=["127.0.0.1", "10.0.2.2", "172.17.0.1"],
)

try:
    container_ip = socket.gethostbyname(socket.gethostname())
    INTERNAL_IPS.append(f"{container_ip.rsplit('.', 1)[0]}.1")
except OSError:
    pass

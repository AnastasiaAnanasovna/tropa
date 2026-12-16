"""Lightweight application health checks."""

import logging

from django.db import DatabaseError, connection
from django.http import JsonResponse
from django.views.decorators.http import require_GET

from config import __version__

logger = logging.getLogger(__name__)


@require_GET
def healthz(_request):
    """Return service status after checking the database connection."""
    try:
        with connection.cursor() as cursor:
            cursor.execute("SELECT 1")
            cursor.fetchone()
    except DatabaseError:
        logger.exception("database_health_check_failed")
        return JsonResponse({"status": "error", "version": __version__}, status=503)

    return JsonResponse({"status": "ok", "version": __version__})


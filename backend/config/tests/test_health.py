from unittest.mock import patch

from django.db import DatabaseError
from django.test import TestCase
from django.urls import reverse

from config import __version__


class HealthCheckTests(TestCase):
    def test_returns_status_and_version_when_database_is_available(self):
        response = self.client.get(reverse("healthz"))

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {"status": "ok", "version": __version__})

    @patch("config.health.connection.cursor", side_effect=DatabaseError)
    def test_returns_service_unavailable_when_database_is_unavailable(self, _cursor):
        response = self.client.get(reverse("healthz"))

        self.assertEqual(response.status_code, 503)
        self.assertEqual(response.json(), {"status": "error", "version": __version__})

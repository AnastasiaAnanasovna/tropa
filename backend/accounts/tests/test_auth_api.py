from rest_framework.test import APITestCase

from accounts.models import User


class JWTTests(APITestCase):
    def test_login_rejects_invalid_credentials_in_russian(self):
        password = "Test-only-strong-93#"
        User.objects.create_user(username="jwt-customer", password=password)
        User.objects.create_user(username="jwt-disabled", password=password, is_active=False)

        for username, submitted_password in (
            ("jwt-customer", "incorrect-password"),
            ("jwt-unknown", password),
            ("jwt-disabled", password),
        ):
            with self.subTest(username=username):
                response = self.client.post(
                    "/api/auth/token/", {"username": username, "password": submitted_password}
                )
                self.assertEqual(response.status_code, 401)
                self.assertEqual(response.json()["detail"], "Неверное имя пользователя или пароль.")

    def test_registration_login_refresh_and_me(self):
        credentials = {"username": "jwt-customer", "password": "Test-only-strong-93#"}
        self.assertEqual(self.client.get("/api/auth/me/").status_code, 401)
        registered = self.client.post("/api/auth/register/", {**credentials, "is_manager": True})
        self.assertEqual(registered.status_code, 201)
        self.assertFalse(registered.json()["is_manager"])
        self.assertNotIn("password", registered.json())
        pair = self.client.post("/api/auth/token/", credentials)
        self.assertEqual(pair.status_code, 200)
        refreshed = self.client.post(
            "/api/auth/token/refresh/", {"refresh": pair.json()["refresh"]}
        )
        self.assertEqual(refreshed.status_code, 200)
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {refreshed.json()['access']}")
        self.assertEqual(
            self.client.get("/api/auth/me/").json()["username"], credentials["username"]
        )

    def test_register_rejects_weak_password(self):
        response = self.client.post(
            "/api/auth/register/", {"username": "invalid", "password": "12345"}
        )
        self.assertEqual(response.status_code, 400)
        self.assertIn("password", response.json())

    def test_registration_rejects_equivalent_unicode_username(self):
        password = "Different-test-only-92#"
        url = "/api/auth/register/"
        self.assertEqual(
            self.client.post(url, {"username": "customer", "password": password}).status_code, 201
        )
        response = self.client.post(url, {"username": "ｃustomer", "password": password})
        self.assertEqual(response.status_code, 400)
        self.assertIn("username", response.json())

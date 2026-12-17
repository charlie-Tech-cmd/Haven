import json

from django.contrib.auth import get_user_model
from django.test import Client, TestCase


class CustomerAuthenticationTests(TestCase):
    def setUp(self):
        self.client = Client(enforce_csrf_checks=True)

    def csrf_token(self):
        response = self.client.get("/api/v1/auth/csrf/")
        self.assertEqual(response.status_code, 200)
        self.assertIn("csrftoken", self.client.cookies)
        return response.json()["csrfToken"]

    def test_registration_hashes_password_and_authenticates_the_customer(self):
        response = self.client.post(
            "/api/v1/auth/register/",
            data=json.dumps(
                {
                    "username": "haven-customer",
                    "email": "customer@example.com",
                    "password": "River!Stone-Copper-2026",
                    "phone": "+2348012345678",
                }
            ),
            content_type="application/json",
            HTTP_X_CSRFTOKEN=self.csrf_token(),
        )

        self.assertEqual(response.status_code, 201)
        user = get_user_model().objects.get(username="haven-customer")
        self.assertNotEqual(user.password, "River!Stone-Copper-2026")
        self.assertTrue(user.check_password("River!Stone-Copper-2026"))
        self.assertNotIn("password", response.json()["user"])
        self.assertEqual(self.client.get("/api/v1/auth/me/").status_code, 200)

    def test_registration_requires_csrf_and_rejects_weak_passwords(self):
        without_csrf = self.client.post(
            "/api/v1/auth/register/",
            data=json.dumps(
                {
                    "username": "haven-customer",
                    "email": "customer@example.com",
                    "password": "weak",
                }
            ),
            content_type="application/json",
        )
        self.assertEqual(without_csrf.status_code, 403)

        response = self.client.post(
            "/api/v1/auth/register/",
            data=json.dumps(
                {
                    "username": "haven-customer",
                    "email": "customer@example.com",
                    "password": "weak",
                }
            ),
            content_type="application/json",
            HTTP_X_CSRFTOKEN=self.csrf_token(),
        )
        self.assertEqual(response.status_code, 400)
        self.assertEqual(get_user_model().objects.count(), 0)

    def test_registration_rejects_usernames_that_become_too_short_after_trim(self):
        response = self.client.post(
            "/api/v1/auth/register/",
            data=json.dumps(
                {
                    "username": " a ",
                    "email": "customer@example.com",
                    "password": "River!Stone-Copper-2026",
                }
            ),
            content_type="application/json",
            HTTP_X_CSRFTOKEN=self.csrf_token(),
        )

        self.assertEqual(response.status_code, 400)
        self.assertEqual(get_user_model().objects.count(), 0)

    def test_login_logout_and_anonymous_access(self):
        user = get_user_model().objects.create_user(
            username="existing-customer",
            email="existing@example.com",
            password="River!Stone-Copper-2026",
        )
        response = self.client.get("/api/v1/auth/me/")
        self.assertEqual(response.status_code, 403)

        response = self.client.post(
            "/api/v1/auth/login/",
            data=json.dumps(
                {"username": user.username, "password": "wrong password"}
            ),
            content_type="application/json",
            HTTP_X_CSRFTOKEN=self.csrf_token(),
        )
        self.assertEqual(response.status_code, 400)
        self.assertNotIn("existing@example.com", response.content.decode())

        response = self.client.post(
            "/api/v1/auth/login/",
            data=json.dumps(
                {"username": user.username, "password": "River!Stone-Copper-2026"}
            ),
            content_type="application/json",
            HTTP_X_CSRFTOKEN=self.csrf_token(),
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(self.client.get("/api/v1/auth/me/").status_code, 200)

        response = self.client.post(
            "/api/v1/auth/logout/",
            data="{}",
            content_type="application/json",
            HTTP_X_CSRFTOKEN=self.csrf_token(),
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(self.client.get("/api/v1/auth/me/").status_code, 403)

    def test_repeated_login_attempts_are_throttled(self):
        from django.core.cache import cache

        cache.clear()
        token = self.csrf_token()
        responses = [
            self.client.post(
                "/api/v1/auth/login/",
                data=json.dumps({"username": "unknown", "password": "incorrect"}),
                content_type="application/json",
                HTTP_X_CSRFTOKEN=token,
            )
            for _ in range(6)
        ]

        self.assertEqual(
            [response.status_code for response in responses],
            [400, 400, 400, 400, 400, 429],
        )

    def test_api_does_not_accept_multipart_file_uploads(self):
        response = self.client.post(
            "/api/v1/checkout/quote/",
            {"file": "not accepted"},
        )

        self.assertEqual(response.status_code, 415)

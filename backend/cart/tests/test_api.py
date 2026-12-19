from accounts.models import User
from catalog.models import Category, Product
from rest_framework.test import APITestCase


class CartTests(APITestCase):
    url = "/api/cart/"

    @classmethod
    def setUpTestData(cls):
        category = Category.objects.create(name="Газ", slug="fuel")
        values = {
            "category": category,
            "name": "Баллон",
            "season": "all_season",
            "price": "100",
            "weight_kg": "0.50",
            "stock": 5,
        }
        cls.product = Product.objects.create(**values, sku="gas", slug="gas", is_hazardous=True)
        cls.inactive = Product.objects.create(**values, sku="old", slug="old", is_active=False)
        cls.buyer = User.objects.create_user(username="cart-buyer")

    def setUp(self):
        self.client.force_authenticate(self.buyer)

    @property
    def item_url(self):
        return f"{self.url}items/{self.product.pk}/"

    def add(self, qty, product=None):
        product = product or self.product
        return self.client.post(f"{self.url}items/", {"product_id": product.pk, "quantity": qty})

    def test_anonymous_has_no_cart(self):
        self.client.force_authenticate(None)
        self.assertEqual(self.client.get(self.url).status_code, 401)

    def test_add_patch_delete_and_totals(self):
        self.assertEqual(self.client.get(self.url).json()["items"], [])
        self.assertEqual(self.add(1).status_code, 201)
        self.assertEqual(self.add(2).json()["items"][0]["quantity"], 3)
        result = self.client.patch(self.item_url, {"quantity": 4}, format="json")
        self.assertEqual(result.json()["total_weight_kg"], "2.00")
        self.assertTrue(result.json()["has_hazardous"])
        self.assertEqual(result.json()["total"], "400.00")
        self.assertEqual(result.json()["items"][0]["stock"], 5)
        self.assertEqual(result.json()["items"][0]["slug"], "gas")
        self.assertEqual(self.client.delete(self.item_url).status_code, 204)
        self.assertEqual(self.client.delete(self.item_url).status_code, 404)
        self.assertEqual(self.client.patch(self.item_url, {"quantity": 1}).status_code, 404)
        self.assertFalse(self.client.get(self.url).json()["has_hazardous"])

    def test_quantity_and_availability_validation(self):
        self.assertEqual(self.add(0).status_code, 400)
        self.assertEqual(self.add(6).status_code, 400)
        self.assertEqual(self.add(1, self.inactive).status_code, 400)
        self.add(1)
        self.assertEqual(self.client.patch(self.item_url, {"quantity": 6}).status_code, 400)
        self.assertEqual(self.client.get(self.url).json()["items"][0]["quantity"], 1)

    def test_merge_combines_duplicates_caps_stock_and_skips_unavailable(self):
        self.add(1)
        response = self.client.post(
            f"{self.url}merge/",
            {
                "items": [
                    {"product_id": self.product.pk, "quantity": 3},
                    {"product_id": self.product.pk, "quantity": 3},
                    {"product_id": self.inactive.pk, "quantity": 2},
                    {"product_id": self.inactive.pk + 100, "quantity": 2},
                ]
            },
            format="json",
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            [(row["product_id"], row["quantity"]) for row in response.json()["items"]],
            [(self.product.pk, 5)],
        )
        self.product.refresh_from_db()
        self.assertEqual(self.product.stock, 5)

    def test_cart_only_includes_own_products(self):
        self.add(2)
        other = User.objects.create_user(username="other-cart-buyer")
        self.client.force_authenticate(other)
        self.assertEqual(self.client.get(self.url).json()["items"], [])
        self.assertEqual(self.client.delete(self.item_url).status_code, 404)

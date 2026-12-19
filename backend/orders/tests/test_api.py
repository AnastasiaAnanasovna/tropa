from concurrent.futures import ThreadPoolExecutor
from threading import Barrier
from unittest.mock import patch

from accounts.models import User
from cart.models import Cart, CartItem
from catalog.models import Category, Product
from django.contrib.auth.models import Permission
from django.core import mail
from django.db import IntegrityError, connections, transaction
from django.test import SimpleTestCase
from rest_framework.test import APIClient, APITestCase, APITransactionTestCase

from orders.models import Order, OrderStatusLog
from orders.services import OrderError, normalize_phone

CHECKOUT = {
    "recipient_name": "Покупатель для теста",
    "contact_email": "buyer@example.test",
    "delivery_method": "pickup",
}


def make_product(*, slug="gear", stock=5, price="2499.50", weight="10.00", hazardous=False):
    category, _ = Category.objects.get_or_create(slug="gear", defaults={"name": "Снаряжение"})
    return Product.objects.create(
        category=category,
        name="Тестовое снаряжение",
        slug=slug,
        sku=slug,
        price=price,
        weight_kg=weight,
        stock=stock,
        is_hazardous=hazardous,
        season=Product.Season.ALL_SEASON,
    )


class OrderTests(APITestCase):
    orders = "/api/orders/"

    @classmethod
    def setUpTestData(cls):
        cls.buyer = User.objects.create_user(username="checkout-buyer")
        cls.other = User.objects.create_user(username="checkout-other")
        cls.manager = User.objects.create_user(username="checkout-manager")
        cls.manager.user_permissions.add(
            Permission.objects.get(content_type__app_label="orders", codename="change_order")
        )
        cls.cart = Cart.objects.create(user=cls.buyer)
        cls.product = make_product()
        cls.item = CartItem.objects.create(cart=cls.cart, product=cls.product, quantity=1)

    def setUp(self):
        self.client.force_authenticate(self.buyer)

    def checkout(self, **kwargs):
        return self.client.post(self.orders, {**CHECKOUT, **kwargs}, format="json")

    def test_anonymous_orders_require_authentication(self):
        self.client.force_authenticate(None)
        self.assertEqual(self.client.get(self.orders).status_code, 401)

    def test_checkout_ignores_client_price_and_drops_pickup_address(self):
        with self.captureOnCommitCallbacks(execute=True) as callbacks:
            result = self.checkout(
                price="1.00",
                total="1.00",
                delivery_fee="0.01",
                address="Лишний адрес",
                phone="8 (923) 000-00-00",
                items=[{"product_id": self.product.pk, "price": "1.00"}],
            )
            self.assertEqual(len(mail.outbox), 0)
        self.assertEqual(len(callbacks), 1)
        self.assertEqual(len(mail.outbox), 1)
        self.assertEqual(result.status_code, 201, result.data)
        self.assertEqual(result.json()["total"], "2499.50")
        self.assertEqual(result.json()["total_weight_kg"], "10.00")
        self.assertEqual(result.json()["items"][0]["price"], "2499.50")
        self.assertEqual(result.json()["phone"], "+79230000000")
        self.assertEqual(result.json()["address"], "")
        self.assertTrue(result.json()["can_cancel"])
        self.assertNotIn("allowed_transitions", result.json())
        self.assertFalse(self.cart.items.exists())
        self.product.refresh_from_db()
        self.assertEqual(self.product.stock, 4)
        self.assertEqual(OrderStatusLog.objects.get().status, "new")

    def test_email_network_error_does_not_undo_stock(self):
        with (
            patch("orders.services.send_mail", side_effect=OSError),
            self.captureOnCommitCallbacks(execute=True),
        ):
            self.assertEqual(self.checkout().status_code, 201)
        self.product.refresh_from_db()
        self.assertEqual(self.product.stock, 4)

    def test_shortage_leaves_other_stock_and_cart_intact(self):
        unavailable = make_product(slug="second", stock=1)
        CartItem.objects.create(cart=self.cart, product=unavailable, quantity=2)
        result = self.checkout()
        self.assertEqual(result.status_code, 400)
        self.assertEqual(self.cart.items.count(), 2)
        self.product.refresh_from_db()
        unavailable.refresh_from_db()
        self.assertEqual((self.product.stock, unavailable.stock), (5, 1))
        self.assertFalse(Order.objects.exists())

    def test_database_failure_rolls_back_order_stock_and_cart(self):
        with (
            patch("orders.services.OrderStatusLog.objects.create", side_effect=IntegrityError),
            self.captureOnCommitCallbacks() as callbacks,
            self.assertRaises(IntegrityError),
        ):
            self.checkout()
        self.assertEqual(callbacks, [])
        self.product.refresh_from_db()
        self.assertEqual(self.product.stock, 5)
        self.assertTrue(self.cart.items.exists())
        self.assertFalse(Order.objects.exists())

    def test_courier_requires_address_in_api_and_database(self):
        result = self.checkout(delivery_method="courier", address="   ")
        self.assertEqual(result.status_code, 400)
        order_id = self.checkout().json()["id"]
        with self.assertRaises(IntegrityError), transaction.atomic():
            Order.objects.filter(pk=order_id).update(delivery_method="courier", address="  ")

    def test_hazardous_goods_cannot_ship_by_courier(self):
        Product.objects.filter(pk=self.product.pk).update(is_hazardous=True)
        result = self.checkout(delivery_method="courier", address="Тестовый адрес")
        self.assertEqual(result.status_code, 400)
        self.assertIn("самовывоз", result.json()["detail"])
        self.assertTrue(self.checkout().json()["has_hazardous"])

    def test_weight_over_twenty_kg_blocks_courier(self):
        CartItem.objects.filter(pk=self.item.pk).update(quantity=2)
        Product.objects.filter(pk=self.product.pk).update(weight_kg="10.01")
        result = self.checkout(delivery_method="courier", address="Тестовый адрес")
        self.assertEqual(result.status_code, 400)
        self.assertIn("самовывоз", result.json()["detail"])
        self.assertEqual(self.checkout().status_code, 201)

    def test_twenty_kg_is_allowed_and_shipping_fee_calculated(self):
        CartItem.objects.filter(pk=self.item.pk).update(quantity=2)
        result = self.checkout(delivery_method="courier", address="Тестовый адрес")
        self.assertEqual(result.status_code, 201)
        self.assertEqual(result.json()["delivery_fee"], "500.00")
        self.assertEqual(result.json()["total"], "5499.00")

    def test_shipping_is_free_at_threshold(self):
        Product.objects.filter(pk=self.product.pk).update(price="5000.00")
        result = self.checkout(delivery_method="courier", address="Тестовый адрес")
        self.assertEqual(result.json()["delivery_fee"], "0.00")
        self.assertEqual(result.json()["total"], "5000.00")

    def test_invalid_phone_and_empty_cart(self):
        self.assertEqual(self.checkout(phone="not-a-number").status_code, 400)
        self.cart.items.all().delete()
        self.assertEqual(self.checkout().status_code, 400)

    def test_foreign_order_is_hidden_and_status_is_staff_only(self):
        pk = self.checkout().json()["id"]
        manager_url = f"/api/manager/orders/{pk}/"
        self.assertEqual(
            self.client.post(f"{manager_url}status/", {"status": "confirmed"}).status_code, 403
        )
        self.client.force_authenticate(self.other)
        self.assertEqual(self.client.get(self.orders).json()["results"], [])
        self.assertEqual(self.client.get(f"{self.orders}{pk}/").status_code, 404)
        self.assertEqual(self.client.post(f"{self.orders}{pk}/cancel/").status_code, 404)
        self.assertEqual(self.client.get(manager_url).status_code, 403)

    def test_customer_cancellation_restores_stock_once(self):
        pk = self.checkout().json()["id"]
        url = f"{self.orders}{pk}/cancel/"
        cancelled = self.client.post(url)
        self.assertEqual(cancelled.json()["status"], "cancelled")
        self.assertFalse(cancelled.json()["can_cancel"])
        self.assertEqual(self.client.post(url).status_code, 400)
        self.product.refresh_from_db()
        self.assertEqual(self.product.stock, 5)
        self.assertEqual(OrderStatusLog.objects.filter(order_id=pk).count(), 2)
        self.assertEqual(
            [entry["status"] for entry in cancelled.json()["status_history"]], ["new", "cancelled"]
        )
        self.assertNotIn("changed_by", cancelled.json()["status_history"][0])

    def test_manager_transitions_and_customer_cancellation_rule(self):
        pk = self.checkout().json()["id"]
        staff = APIClient()
        staff.force_authenticate(self.manager)
        url = f"/api/manager/orders/{pk}/"
        detail = staff.get(url).json()
        self.assertEqual(detail["allowed_transitions"], ["cancelled", "confirmed"])
        self.assertEqual(staff.post(f"{url}status/", {"status": "shipped"}).status_code, 400)
        self.assertEqual(staff.post(f"{url}status/", {"status": "confirmed"}).status_code, 200)
        self.assertEqual(self.client.post(f"{self.orders}{pk}/cancel/").status_code, 400)
        self.assertEqual(staff.post(f"{url}status/", {"status": "shipped"}).status_code, 200)
        self.assertEqual(
            staff.post(f"{url}status/", {"status": "delivered"}).json()["allowed_transitions"], []
        )
        self.assertEqual(staff.post(f"{url}status/", {"status": "cancelled"}).status_code, 400)
        self.assertEqual(OrderStatusLog.objects.filter(changed_by=self.manager).count(), 3)

    def test_manager_can_cancel_confirmed_order_and_snapshot_survives_product_edit(self):
        pk = self.checkout().json()["id"]
        self.client.force_authenticate(self.manager)
        url = f"/api/manager/orders/{pk}/status/"
        self.client.post(url, {"status": "confirmed"})
        Product.objects.filter(pk=self.product.pk).update(
            price="2999", name="Новое имя", weight_kg="2"
        )
        response = self.client.post(url, {"status": "cancelled"})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["items"][0]["price"], "2499.50")
        self.assertEqual(response.json()["items"][0]["product_name"], self.product.name)
        self.assertEqual(response.json()["items"][0]["weight_kg"], "10.00")
        self.product.refresh_from_db()
        self.assertEqual(self.product.stock, 5)
        self.assertEqual(
            self.client.delete(f"/api/manager/products/{self.product.pk}/").status_code, 400
        )

    def test_manager_filters_orders_and_records_private_cancellation_reason(self):
        pk = self.checkout().json()["id"]
        staff = APIClient()
        staff.force_authenticate(self.manager)
        url = "/api/manager/orders/"
        self.assertEqual(staff.get(url, {"status": "new"}).json()["count"], 1)
        self.assertEqual(staff.get(url, {"status": "cancelled"}).json()["count"], 0)
        self.assertEqual(staff.get(url, {"status": "unknown"}).status_code, 400)
        response = staff.post(
            f"{url}{pk}/status/", {"status": "cancelled", "reason": "Ошибка комплектации"}
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["status_history"][-1]["reason"], "Ошибка комплектации")
        self.assertEqual(staff.get(url, {"status": "new"}).json()["count"], 0)
        self.assertEqual(staff.get(url, {"status": "cancelled"}).json()["count"], 1)
        self.assertEqual(
            OrderStatusLog.objects.get(order_id=pk, status="cancelled").reason,
            "Ошибка комплектации",
        )
        self.assertNotIn(
            "reason", self.client.get(f"{self.orders}{pk}/").json()["status_history"][-1]
        )


class PhoneTests(SimpleTestCase):
    def test_phone_normalization(self):
        for raw in ("8(923)000-00-00", "79230000000", "9230000000", "+7 923 000 00 00"):
            with self.subTest(raw=raw):
                self.assertEqual(normalize_phone(raw), "+79230000000")
        self.assertEqual(normalize_phone(""), "")
        with self.assertRaises(OrderError):
            normalize_phone("+1 555 010 1234")


class CheckoutConcurrencyTests(APITransactionTestCase):
    def test_only_one_customer_can_buy_the_last_unit(self):
        product = make_product(stock=1)
        users = [User.objects.create_user(username=f"concurrent-{num}") for num in range(2)]
        for user in users:
            CartItem.objects.create(
                cart=Cart.objects.create(user=user), product=product, quantity=1
            )
        barrier = Barrier(len(users), timeout=10)

        def submit(user):
            client = APIClient()
            client.force_authenticate(user)
            try:
                barrier.wait()
                return client.post("/api/orders/", CHECKOUT, format="json").status_code
            finally:
                connections.close_all()

        with ThreadPoolExecutor(max_workers=2) as executor:
            self.assertCountEqual(list(executor.map(submit, users)), [201, 400])
        product.refresh_from_db()
        self.assertEqual(product.stock, 0)
        self.assertEqual(Order.objects.count(), 1)
        self.assertEqual(CartItem.objects.count(), 1)

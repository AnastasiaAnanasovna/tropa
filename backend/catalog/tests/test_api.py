from io import BytesIO
from tempfile import TemporaryDirectory

from accounts.models import User
from django.contrib.auth.models import Group
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from PIL import Image
from rest_framework.test import APITestCase

from catalog.models import Category, Product, Review


class CatalogTests(APITestCase):
    products = "/api/catalog/products/"
    staff_reviews = "/api/manager/reviews/"

    @classmethod
    def setUpTestData(cls):
        cls.root = Category.objects.create(name="Снаряжение", slug="gear")
        cls.child = Category.objects.create(name="Палатки", slug="tents", parent=cls.root)
        cls.product = Product.objects.create(
            category=cls.child,
            name="Палатка Альпина 2",
            slug="alpina",
            sku="TENT-01",
            description="Палатка для походов и горных экспедиций",
            price="8990",
            stock=8,
            season=Product.Season.SUMMER,
            weight_kg="2.50",
        )
        cls.buyer = User.objects.create_user(username="review-buyer")
        cls.manager = User.objects.create_user(username="review-manager")
        cls.manager.groups.add(Group.objects.create(name="Менеджеры"))

    @property
    def detail(self):
        return f"{self.products}{self.product.slug}/"

    @property
    def reviews(self):
        return f"{self.detail}reviews/"

    def make_review(self, index, status, rating=5):
        return Review.objects.create(
            product=self.product,
            author=User.objects.create_user(username=f"demo-reviewer-{index}"),
            rating=rating,
            text=f"Тестовый отзыв {index}",
            status=status,
        )

    def test_categories_show_nullable_parent_and_subcategory_filter(self):
        categories = self.client.get("/api/catalog/categories/").json()
        self.assertIsNone(next(row for row in categories if row["slug"] == "gear")["parent"])
        self.assertEqual(self.client.get(self.products, {"category": "gear"}).json()["count"], 1)
        self.assertEqual(self.client.get(self.products, {"category": "unknown"}).json()["count"], 0)

    def test_russian_search_matches_inflected_words(self):
        response = self.client.get(self.products, {"q": "палатками"})
        self.assertEqual(response.status_code, 200)
        self.assertEqual([row["slug"] for row in response.json()["results"]], ["alpina"])

    def test_manager_product_search_includes_unpublished_products(self):
        Product.objects.filter(pk=self.product.pk).update(is_active=False)
        self.client.force_authenticate(self.manager)
        response = self.client.get("/api/manager/products/", {"q": "ал"})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            [(row["slug"], row["is_active"]) for row in response.json()],
            [
                ("alpina", False),
            ],
        )

    def test_partial_word_search_prioritizes_name_matches_over_description(self):
        common = {
            "category": self.child,
            "price": "1000",
            "weight_kg": "1.00",
            "stock": 3,
            "season": Product.Season.SUMMER,
        }
        Product.objects.create(
            **common, name="Альпийский коврик", slug="mat", sku="MAT-01", description="Коврик"
        )
        Product.objects.create(
            **common,
            name="Рюкзак",
            slug="pack",
            sku="PACK-AL",
            description="Для альпийских маршрутов",
        )
        response = self.client.get(self.products, {"q": "ал"})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            [row["name"] for row in response.json()["results"]],
            ["Альпийский коврик", "Палатка Альпина 2", "Рюкзак"],
        )
        self.assertEqual(
            self.client.get(self.products, {"q": "tent-01"}).json()["results"][0]["slug"],
            "alpina",
        )

    def test_search_returns_trigram_suggestion_for_typo(self):
        for typo in ("палаткка", "полатка"):
            with self.subTest(typo=typo):
                response = self.client.get(self.products, {"q": typo})
                self.assertEqual(response.json()["results"], [])
                self.assertEqual(response.json()["suggestions"][0]["slug"], "alpina")

    def test_filters_season_weight_stock_sale_and_ordering(self):
        self.assertEqual(self.client.get(self.products, {"season": "winter"}).json()["count"], 0)
        self.assertEqual(self.client.get(self.products, {"weight_max": "2.49"}).json()["count"], 0)
        response = self.client.get(
            self.products,
            {"season": "summer", "weight_max": "2.50", "in_stock": "true", "ordering": "-rating"},
        )
        self.assertEqual(response.json()["count"], 1)
        self.assertEqual(self.client.get(self.products, {"on_sale": "true"}).json()["count"], 0)
        self.assertEqual(self.client.get(self.products, {"on_sale": "false"}).json()["count"], 1)

    def test_list_and_detail_query_budget(self):
        for index in range(4):
            self.make_review(index, Review.Status.APPROVED)
        with self.assertNumQueries(2):
            self.assertEqual(
                self.client.get(self.products).json()["results"][0]["reviews_count"], 4
            )
        self.client.force_authenticate(self.buyer)
        with self.assertNumQueries(1):
            self.assertTrue(self.client.get(self.detail).json()["can_review"])

    def test_anonymous_cannot_submit_review(self):
        self.assertEqual(
            self.client.post(self.reviews, {"rating": 4, "text": "Тест"}).status_code, 401
        )
        self.assertFalse(self.client.get(self.detail).json()["can_review"])

    def test_review_is_pending_and_changes_can_review(self):
        self.client.force_authenticate(self.buyer)
        self.assertTrue(self.client.get(self.detail).json()["can_review"])
        response = self.client.post(
            self.reviews, {"rating": 4, "text": "Удобная палатка", "status": "approved"}
        )
        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.json()["status"], "pending")
        self.assertFalse(self.client.get(self.detail).json()["can_review"])

    def test_review_rating_is_validated(self):
        self.client.force_authenticate(self.buyer)
        self.assertEqual(
            self.client.post(self.reviews, {"rating": 6, "text": "Тест"}).status_code, 400
        )

    def test_duplicate_review_returns_explanation(self):
        self.client.force_authenticate(self.buyer)
        payload = {"rating": 4, "text": "Удобная палатка"}
        self.assertEqual(self.client.post(self.reviews, payload).status_code, 201)
        response = self.client.post(self.reviews, payload)
        self.assertEqual(response.status_code, 400)
        self.assertIn("уже оставили", response.json()["detail"])

    def test_only_approved_reviews_appear_and_contribute_to_rating(self):
        self.make_review(1, Review.Status.PENDING, 1)
        self.make_review(2, Review.Status.REJECTED, 2)
        self.assertIsNone(self.client.get(self.detail).json()["rating"])
        approved = self.make_review(3, Review.Status.APPROVED, 5)
        detail = self.client.get(self.detail).json()
        self.assertEqual((detail["rating"], detail["reviews_count"]), (5.0, 1))
        self.assertEqual(
            [row["id"] for row in self.client.get(self.reviews).json()["results"]], [approved.pk]
        )

    def test_review_pagination_has_five_items_per_page(self):
        for index in range(7):
            self.make_review(index, Review.Status.APPROVED)
        page = self.client.get(self.reviews).json()
        page_two = self.client.get(self.reviews, {"page": 2}).json()
        self.assertEqual((page["count"], len(page["results"]), len(page_two["results"])), (7, 5, 2))
        self.assertTrue(page["next"])
        self.assertFalse(
            {row["id"] for row in page["results"]} & {row["id"] for row in page_two["results"]}
        )

    def test_manager_routes_require_manager(self):
        review = self.make_review(1, Review.Status.PENDING)
        self.assertEqual(self.client.get(self.staff_reviews).status_code, 401)
        self.client.force_authenticate(self.buyer)
        self.assertEqual(self.client.get(self.staff_reviews).status_code, 403)
        self.assertEqual(
            self.client.post(f"{self.staff_reviews}{review.pk}/approve/").status_code, 403
        )
        self.assertEqual(self.client.get("/api/manager/products/").status_code, 403)

    def test_approval_updates_moderation_fields_and_public_rating(self):
        review = self.make_review(1, Review.Status.PENDING, 4)
        self.client.force_authenticate(self.manager)
        pending = self.client.get(self.staff_reviews).json()
        self.assertEqual(pending[0]["author_username"], review.author.username)
        self.assertEqual(pending[0]["product_slug"], "alpina")
        response = self.client.post(f"{self.staff_reviews}{review.pk}/approve/")
        self.assertEqual(response.status_code, 200)
        review.refresh_from_db()
        self.assertEqual(review.moderated_by, self.manager)
        self.assertIsNotNone(review.moderated_at)
        self.assertEqual(self.client.get(self.staff_reviews).json(), [])
        self.assertEqual(self.client.get(self.detail).json()["rating"], 4.0)
        self.assertEqual(self.client.get(self.reviews).json()["count"], 1)

    def test_rejection_and_status_filter(self):
        review = self.make_review(1, Review.Status.PENDING)
        self.client.force_authenticate(self.manager)
        self.assertEqual(
            self.client.post(f"{self.staff_reviews}{review.pk}/reject/").json()["status"],
            "rejected",
        )
        self.assertEqual(len(self.client.get(self.staff_reviews, {"status": "rejected"}).json()), 1)
        self.assertEqual(self.client.get(self.staff_reviews, {"status": "other"}).status_code, 400)
        self.assertEqual(
            self.client.post(f"{self.staff_reviews}{review.pk}/approve/").status_code, 400
        )
        self.assertEqual(self.client.get(self.reviews).json()["count"], 0)

    def test_manager_can_upload_photo_and_update_delete_product(self):
        self.client.force_authenticate(self.manager)
        png = BytesIO()
        Image.new("RGB", (20, 20), "green").save(png, "PNG")
        url = "/api/manager/products/"
        with TemporaryDirectory() as media, override_settings(MEDIA_ROOT=media):
            response = self.client.post(
                url,
                {
                    "category": self.child.pk,
                    "name": "Рюкзак для теста",
                    "slug": "test-pack",
                    "sku": "TEST-PACK",
                    "description": "Для походов",
                    "price": "520",
                    "stock": 3,
                    "season": "all_season",
                    "weight_kg": "1.00",
                    "image": SimpleUploadedFile(
                        "pack.png", png.getvalue(), content_type="image/png"
                    ),
                },
                format="multipart",
            )
            self.assertEqual(response.status_code, 201, response.data)
            self.assertIn("/media/products/", response.json()["image"])
            detail = f"{url}{response.json()['id']}/"
            self.assertEqual(
                self.client.patch(detail, {"old_price": "500"}, format="json").status_code, 400
            )
            self.assertEqual(
                self.client.patch(detail, {"is_active": False}, format="json").status_code, 200
            )
            self.assertEqual(self.client.get(f"{self.products}test-pack/").status_code, 404)
            self.assertEqual(self.client.delete(detail).status_code, 204)

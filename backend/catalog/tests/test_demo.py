from io import StringIO
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

from accounts.models import User
from django.core.management import call_command
from django.core.management.base import CommandError
from django.test import TestCase, override_settings
from PIL import Image

from catalog.models import Product, Review


class DemoDataTests(TestCase):
    def test_demo_requires_development_settings(self):
        with self.assertRaises(CommandError):
            call_command("seed_demo", stdout=StringIO())

    def test_group_setup_is_repeatable(self):
        for _ in range(2):
            call_command("setup_groups", stdout=StringIO())
        from django.contrib.auth.models import Group

        group = Group.objects.get(name="Менеджеры")
        self.assertTrue(group.permissions.filter(codename="change_order").exists())
        self.assertTrue(group.permissions.filter(codename="view_employee").exists())
        self.assertFalse(group.permissions.filter(codename="change_user").exists())

    def test_seed_is_idempotent_and_preserves_moderation_decisions(self):
        with (
            TemporaryDirectory() as media,
            TemporaryDirectory() as assets,
            patch("catalog.demo.SEED_ASSETS_DIR", Path(assets)),
            override_settings(
                MEDIA_ROOT=media,
                ENABLE_DEMO_DATA=True,
                DEMO_PASSWORDS={
                    "buyer": "demo-buyer",
                    "manager": "demo-manager",
                    "admin": "demo-admin",
                },
            ),
        ):
            call_command("seed_demo", stdout=StringIO())
            popular = Product.objects.get(sku="TR-001")
            self.assertEqual(Product.objects.count(), 24)
            self.assertEqual(Product.objects.filter(is_hazardous=True).count(), 3)
            self.assertEqual(User.objects.count(), 10)
            self.assertEqual(popular.reviews.filter(status="approved").count(), 7)
            self.assertEqual(Review.objects.filter(status="pending").count(), 4)
            with popular.image.open() as uploaded, Image.open(uploaded) as png:
                self.assertEqual(png.format, "PNG")
            review = popular.reviews.get(status="pending")
            review.status = Review.Status.REJECTED
            review.save(update_fields=["status"])
            call_command("seed_demo", stdout=StringIO())
            review.refresh_from_db()
            self.assertEqual(review.status, Review.Status.REJECTED)
            self.assertEqual(Review.objects.count(), 11)
            self.assertEqual(Product.objects.count(), 24)

    def test_seed_replaces_legacy_image_and_refreshes_jpeg_without_duplicates(self):
        with (
            TemporaryDirectory() as media,
            TemporaryDirectory() as assets,
            patch("catalog.demo.SEED_ASSETS_DIR", Path(assets)),
            override_settings(
                MEDIA_ROOT=media,
                ENABLE_DEMO_DATA=True,
                DEMO_PASSWORDS={
                    "buyer": "demo-buyer",
                    "manager": "demo-manager",
                    "admin": "demo-admin",
                },
            ),
        ):
            call_command("seed_demo", stdout=StringIO())
            product = Product.objects.get(sku="TR-001")
            legacy = Path(product.image.path)
            self.assertTrue(legacy.is_file())
            source = Path(assets) / "tr-001.jpeg"
            Image.new("RGB", (1200, 900), "#d93a32").save(source)
            with self.captureOnCommitCallbacks(execute=True):
                call_command("seed_demo", stdout=StringIO())
            product.refresh_from_db()
            self.assertEqual(product.image.name, "products/tr-001.jpg")
            self.assertFalse(legacy.exists())
            with product.image.open() as uploaded, Image.open(uploaded) as photo:
                self.assertEqual(
                    (photo.format, photo.size, photo.mode), ("JPEG", (960, 720), "RGB")
                )
                self.assertGreater(photo.getpixel((480, 360))[0], 180)

            Image.new("RGB", (720, 960), "#24c667").save(source)
            with self.captureOnCommitCallbacks(execute=True):
                call_command("seed_demo", stdout=StringIO())
            product.refresh_from_db()
            self.assertEqual(product.image.name, "products/tr-001.jpg")
            self.assertEqual(
                [path.name for path in Path(media, "products").glob("tr-001*")], ["tr-001.jpg"]
            )
            with product.image.open() as uploaded, Image.open(uploaded) as photo:
                self.assertGreater(photo.getpixel((480, 360))[1], 170)
            current = Path(product.image.path).read_bytes()
            with self.captureOnCommitCallbacks(execute=True):
                call_command("seed_demo", stdout=StringIO())
            product.refresh_from_db()
            self.assertEqual(product.image.name, "products/tr-001.jpg")
            self.assertEqual(Path(product.image.path).read_bytes(), current)
            self.assertEqual(
                [path.name for path in Path(media, "products").glob("tr-001*")], ["tr-001.jpg"]
            )

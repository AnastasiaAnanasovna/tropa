from io import StringIO
from pathlib import Path
from tempfile import TemporaryDirectory

from accounts.models import User
from django.contrib.auth.models import Group
from django.core.management import call_command
from django.test import TestCase, override_settings
from PIL import Image

from catalog.models import Category, Product, Review


class SeedCatalogTests(TestCase):
    def test_production_catalog_is_idempotent_and_creates_no_demo_accounts(self):
        with (
            TemporaryDirectory() as media,
            override_settings(MEDIA_ROOT=media, ENABLE_DEMO_DATA=False),
        ):
            call_command("seed_catalog", stdout=StringIO())
            self.assertEqual(Category.objects.count(), 8)
            self.assertEqual(Product.objects.count(), 24)

            expected_images = {f"products/tr-{index:03}.jpg" for index in range(1, 25)}
            self.assertEqual(set(Product.objects.values_list("image", flat=True)), expected_images)
            for path in sorted(expected_images):
                with Image.open(Path(media, path)) as photo:
                    self.assertEqual(
                        (photo.format, photo.size, photo.mode), ("JPEG", (960, 720), "RGB")
                    )

            product = Product.objects.get(sku="TR-001")
            product.stock = 3
            product.is_active = False
            product.save(update_fields=["stock", "is_active"])

            call_command("seed_catalog", stdout=StringIO())
            self.assertEqual(Category.objects.count(), 8)
            self.assertEqual(Product.objects.count(), 24)
            self.assertEqual(set(Product.objects.values_list("image", flat=True)), expected_images)
            files = {
                path.relative_to(media).as_posix()
                for path in Path(media).rglob("*")
                if path.is_file()
            }
            self.assertEqual(files, expected_images)
            product.refresh_from_db()
            self.assertEqual(product.stock, 3)
            self.assertFalse(product.is_active)
            self.assertFalse(User.objects.exists())
            self.assertFalse(Group.objects.exists())
            self.assertFalse(Review.objects.exists())

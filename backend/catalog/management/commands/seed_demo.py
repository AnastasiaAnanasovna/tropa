from decimal import Decimal
from functools import partial
from pathlib import Path
from tempfile import NamedTemporaryFile

from accounts.management.commands.setup_groups import setup_managers
from accounts.models import User
from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.utils import timezone

from catalog.demo import (
    APPROVED_TEXTS,
    CATEGORIES,
    PENDING_TEXTS,
    PRODUCTS,
    product_photo,
    product_png,
)
from catalog.models import Category, Product, Review


def demo_user(username, password, **flags):
    user, created = User.objects.get_or_create(username=username, defaults=flags)
    if created:
        user.set_password(password)
        user.save(update_fields=["password"])
    elif not user.check_password(password) or any(
        getattr(user, flag) != value for flag, value in flags.items()
    ):
        raise CommandError(f"Имя {username} уже занято другой учётной записью.")
    return user


def delete_unused_image(storage, name):
    if name and not Product.objects.filter(image__in=[name, name.replace("/", "\\")]).exists():
        storage.delete(name)


def replace_local_image(storage, name, photo):
    """Replace an existing JPEG atomically in the local media directory."""
    destination = Path(storage.path(name))
    temporary = None
    try:
        with NamedTemporaryFile(dir=destination.parent, suffix=".tmp", delete=False) as handle:
            temporary = Path(handle.name)
            handle.write(photo.file.getvalue())
        if storage.file_permissions_mode is not None:
            temporary.chmod(storage.file_permissions_mode)
        temporary.replace(destination)
    finally:
        if temporary is not None:
            temporary.unlink(missing_ok=True)


def update_product_image(product):
    photo = product_photo(product.sku)
    image = product.image
    if photo is None:
        if not image or not image.storage.exists(image.name):
            fallback = product_png(product.sku)
            image.save(fallback.name, fallback, save=False)
            product.save(update_fields=["image"])
        return

    previous = (image.name or "").replace("\\", "/")
    storage = image.storage
    destination = image.field.generate_filename(product, photo.name).replace("\\", "/")
    aliases = [destination, destination.replace("/", "\\")]
    if Product.objects.filter(image__in=aliases).exclude(pk=product.pk).exists():
        raise CommandError(f"Изображение {destination} используется другим товаром.")
    if storage.exists(destination):
        # Keep the canonical filename, and skip rewriting an identical photo.
        with storage.open(destination, "rb") as existing:
            unchanged = existing.read() == photo.file.getvalue()
        if not unchanged:
            replace_local_image(storage, destination, photo)
        if image.name != destination:
            image.name = destination
            product.save(update_fields=["image"])
    else:
        image.save(photo.name, photo, save=False)
        product.save(update_fields=["image"])
    if previous and previous != destination:
        transaction.on_commit(partial(delete_unused_image, storage, previous))


class Command(BaseCommand):
    help = "Добавить демо-каталог, тестовые учётные записи и отзывы в среде разработки."

    @transaction.atomic
    def handle(self, *args, **options):
        if not getattr(settings, "ENABLE_DEMO_DATA", False):
            raise CommandError("Команда seed_demo доступна только в настройках разработки.")
        passwords = settings.DEMO_PASSWORDS
        if not all(passwords.values()):
            raise CommandError(
                "Задайте DEMO_BUYER_PASSWORD, DEMO_MANAGER_PASSWORD и DEMO_ADMIN_PASSWORD."
            )

        buyer = demo_user("buyer", passwords["buyer"], is_staff=False, is_superuser=False)
        manager = demo_user("manager", passwords["manager"], is_staff=True, is_superuser=False)
        demo_user("admin", passwords["admin"], is_staff=True, is_superuser=True)
        reviewers = [
            demo_user(f"buyer-{num}", passwords["buyer"], is_staff=False, is_superuser=False)
            for num in range(1, 8)
        ]
        manager.groups.add(setup_managers())

        categories = {}
        for slug, name, parent in CATEGORIES:
            categories[slug], _ = Category.objects.get_or_create(
                slug=slug, defaults={"name": name, "parent": categories.get(parent)}
            )

        products = {}
        for sku, category, name, price, weight, season, stock, hazardous, description in PRODUCTS:
            product, _ = Product.objects.select_for_update().get_or_create(
                sku=sku,
                defaults={
                    "category": categories[category],
                    "slug": sku.lower(),
                    "name": name,
                    "price": Decimal(price),
                    "weight_kg": Decimal(weight),
                    "season": season,
                    "stock": stock,
                    "is_hazardous": hazardous,
                    "description": description,
                    "old_price": Decimal(price) + 1000 if sku in {"TR-001", "TR-010"} else None,
                },
            )
            update_product_image(product)
            products[sku] = product

        for index, (author, text) in enumerate(zip(reviewers, APPROVED_TEXTS, strict=True)):
            Review.objects.get_or_create(
                product=products["TR-001"],
                author=author,
                defaults={
                    "rating": 4 if index % 3 == 1 else 5,
                    "text": text,
                    "status": Review.Status.APPROVED,
                    "moderated_by": manager,
                    "moderated_at": timezone.now(),
                },
            )
        for sku, author, text in zip(
            ("TR-001", "TR-003", "TR-010", "TR-018"),
            [buyer, *reviewers[:3]],
            PENDING_TEXTS,
            strict=True,
        ):
            Review.objects.get_or_create(
                product=products[sku], author=author, defaults={"rating": 4, "text": text}
            )
        self.stdout.write(self.style.SUCCESS("Демо-каталог и отзывы готовы."))

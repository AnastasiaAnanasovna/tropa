"""Idempotent population of the public product catalog."""

from decimal import Decimal
from functools import partial
from pathlib import Path
from tempfile import NamedTemporaryFile

from django.core.management.base import CommandError
from django.db import transaction

from catalog.demo import CATEGORIES, PRODUCTS, product_photo, product_png
from catalog.models import Category, Product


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


@transaction.atomic
def seed_catalog():
    """Create missing products and categories, refreshing photos by SKU."""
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
    return products

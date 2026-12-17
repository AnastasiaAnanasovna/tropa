from collections import Counter

from catalog.models import Product
from django.db import transaction

from cart.models import Cart, CartItem


class CartError(ValueError):
    pass


def lock_cart(user):
    cart, _ = Cart.objects.get_or_create(user=user)
    return Cart.objects.select_for_update().get(pk=cart.pk)


def locked_products(product_ids):
    return {
        product.pk: product
        for product in Product.objects.select_for_update().filter(pk__in=product_ids).order_by("pk")
    }


@transaction.atomic
def change_item(user, product_id, quantity, *, add=False):
    cart = lock_cart(user)
    product = locked_products([product_id]).get(product_id)
    if not product or not product.is_active:
        raise CartError("Товар недоступен.")
    item = CartItem.objects.filter(cart=cart, product=product).first()
    if item is None and not add:
        raise CartItem.DoesNotExist
    if item is not None and add:
        quantity += item.quantity
    if not 1 <= quantity <= product.stock:
        raise CartError("Запрошенное количество превышает остаток товара.")
    CartItem.objects.update_or_create(cart=cart, product=product, defaults={"quantity": quantity})


@transaction.atomic
def remove_item(user, product_id):
    cart = lock_cart(user)
    removed, _ = CartItem.objects.filter(cart=cart, product_id=product_id).delete()
    if not removed:
        raise CartItem.DoesNotExist


@transaction.atomic
def merge_items(user, items):
    cart = lock_cart(user)
    incoming = Counter()
    for entry in items:
        incoming[entry["product_id"]] += entry["quantity"]
    existing = dict(
        cart.items.filter(product_id__in=incoming).values_list("product_id", "quantity")
    )
    for product in locked_products(incoming).values():
        if not product.is_active or not product.stock:
            continue
        quantity = min(product.stock, existing.get(product.pk, 0) + incoming[product.pk])
        CartItem.objects.update_or_create(
            cart=cart, product=product, defaults={"quantity": quantity}
        )

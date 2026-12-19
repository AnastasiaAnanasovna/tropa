import logging
import re
from decimal import Decimal
from functools import partial

from cart.services import lock_cart, locked_products
from catalog.models import Product
from django.conf import settings
from django.core.mail import send_mail
from django.db import transaction
from django.db.models import F

from orders.models import Order, OrderItem, OrderStatusLog

MAX_COURIER_WEIGHT = Decimal("20.00")
COURIER_FEE = Decimal("500.00")
FREE_DELIVERY_FROM = Decimal("5000.00")
logger = logging.getLogger(__name__)


class OrderError(ValueError):
    pass


def normalize_phone(value):
    if not value.strip():
        return ""
    compact = re.sub(r"[\s().-]", "", value)
    if re.fullmatch(r"(?:\+7|7|8)[0-9]{10}", compact):
        return f"+7{compact[-10:]}"
    if re.fullmatch(r"[0-9]{10}", compact):
        return f"+7{compact}"
    raise OrderError("Укажите российский номер телефона в формате +7XXXXXXXXXX.")


def _send_status_email(order_id, recipient, status):
    try:
        send_mail(
            f"Тропа — заказ №{order_id}",
            f"Статус заказа №{order_id}: {Order.Status(status).label}.",
            settings.DEFAULT_FROM_EMAIL,
            [recipient],
        )
    except OSError:
        logger.warning("order_email_failed order_id=%s", order_id)


def _record_status(order, previous, actor, reason=""):
    OrderStatusLog.objects.create(
        order=order, previous_status=previous, status=order.status, changed_by=actor, reason=reason
    )
    transaction.on_commit(partial(_send_status_email, order.pk, order.contact_email, order.status))


@transaction.atomic
def place_order(
    *, user, recipient_name, contact_email, phone="", delivery_method, address="", comment=""
):
    if delivery_method not in Order.DeliveryMethod.values:
        raise OrderError("Неизвестный способ получения заказа.")
    address = address.strip() if delivery_method == Order.DeliveryMethod.COURIER else ""
    if delivery_method == Order.DeliveryMethod.COURIER and not address:
        raise OrderError("Для доставки курьером укажите адрес.")
    phone = normalize_phone(phone)
    cart = lock_cart(user)
    quantities = dict(cart.items.values_list("product_id", "quantity"))
    if not quantities:
        raise OrderError("Корзина пуста.")
    products = locked_products(quantities)
    if len(products) != len(quantities) or any(
        not product.is_active or product.stock < quantities[pk] for pk, product in products.items()
    ):
        raise OrderError("Некоторые товары недоступны или их остаток изменился.")

    subtotal = sum(product.price * quantities[pk] for pk, product in products.items())
    weight = sum(product.weight_kg * quantities[pk] for pk, product in products.items())
    hazardous = any(product.is_hazardous for product in products.values())
    delivery_fee = Decimal("0.00")
    if delivery_method == Order.DeliveryMethod.COURIER:
        if hazardous or weight > MAX_COURIER_WEIGHT:
            raise OrderError(
                "Для опасного груза или заказа тяжелее 20 кг доступен только самовывоз."
            )
        if subtotal < FREE_DELIVERY_FROM:
            delivery_fee = COURIER_FEE

    order = Order.objects.create(
        user=user,
        recipient_name=recipient_name,
        contact_email=contact_email,
        phone=phone,
        delivery_method=delivery_method,
        address=address,
        comment=comment,
        subtotal=subtotal,
        delivery_fee=delivery_fee,
        total=subtotal + delivery_fee,
        total_weight_kg=weight,
        has_hazardous=hazardous,
    )
    OrderItem.objects.bulk_create(
        [
            OrderItem(
                order=order,
                product=product,
                product_name=product.name,
                price=product.price,
                weight_kg=product.weight_kg,
                quantity=quantities[pk],
            )
            for pk, product in products.items()
        ]
    )
    for pk in products:
        Product.objects.filter(pk=pk).update(stock=F("stock") - quantities[pk])
    cart.items.all().delete()
    _record_status(order, "", user)
    return order


def _transition(order, new_status, actor, reason=""):
    previous = order.status
    if new_status not in Order.TRANSITIONS[previous]:
        raise OrderError("Этот переход статуса недоступен.")
    if new_status == Order.Status.CANCELLED:
        quantities = dict(order.items.values_list("product_id", "quantity"))
        for pk in locked_products(quantities):
            Product.objects.filter(pk=pk).update(stock=F("stock") + quantities[pk])
    order.status = new_status
    order.save(update_fields=["status"])
    _record_status(order, previous, actor, reason)
    return order


@transaction.atomic
def change_status(*, order_id, new_status, actor, reason=""):
    order = Order.objects.select_for_update().order_by("pk").get(pk=order_id)
    return _transition(order, new_status, actor, reason)


@transaction.atomic
def cancel_by_customer(*, order_id, user):
    order = Order.objects.select_for_update().order_by("pk").get(pk=order_id, user=user)
    if order.status != Order.Status.NEW:
        raise OrderError("Самостоятельно отменить можно только новый заказ.")
    return _transition(order, Order.Status.CANCELLED, user)

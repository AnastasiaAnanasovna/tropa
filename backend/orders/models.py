from django.conf import settings
from django.db import models
from django.db.models import Q


class Order(models.Model):
    class Status(models.TextChoices):
        NEW = "new", "Новый"
        CONFIRMED = "confirmed", "Подтверждён"
        SHIPPED = "shipped", "Отправлен"
        DELIVERED = "delivered", "Доставлен"
        CANCELLED = "cancelled", "Отменён"

    class DeliveryMethod(models.TextChoices):
        PICKUP = "pickup", "Самовывоз"
        COURIER = "courier", "Курьер"

    TRANSITIONS = {
        Status.NEW: {Status.CONFIRMED, Status.CANCELLED},
        Status.CONFIRMED: {Status.SHIPPED, Status.CANCELLED},
        Status.SHIPPED: {Status.DELIVERED},
        Status.DELIVERED: set(),
        Status.CANCELLED: set(),
    }

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, related_name="orders"
    )
    recipient_name = models.CharField(max_length=150)
    contact_email = models.EmailField()
    phone = models.CharField(max_length=12, blank=True)
    delivery_method = models.CharField(max_length=7, choices=DeliveryMethod.choices)
    address = models.CharField(max_length=350, blank=True)
    comment = models.TextField(blank=True, max_length=1000)
    status = models.CharField(
        max_length=9, choices=Status.choices, default=Status.NEW, db_index=True
    )
    subtotal = models.DecimalField(max_digits=26, decimal_places=2)
    delivery_fee = models.DecimalField(max_digits=8, decimal_places=2)
    total = models.DecimalField(max_digits=26, decimal_places=2)
    total_weight_kg = models.DecimalField(max_digits=26, decimal_places=2)
    has_hazardous = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.CheckConstraint(
                condition=~Q(delivery_method="courier") | Q(address__regex=r"\S"),
                name="order_courier_requires_address",
            ),
        ]

    def __str__(self):
        return f"Заказ {self.pk}"


class OrderItem(models.Model):
    order = models.ForeignKey(Order, on_delete=models.CASCADE, related_name="items")
    product = models.ForeignKey("catalog.Product", on_delete=models.PROTECT)
    product_name = models.CharField(max_length=200)
    price = models.DecimalField(max_digits=12, decimal_places=2)
    weight_kg = models.DecimalField(max_digits=8, decimal_places=2)
    quantity = models.PositiveIntegerField()

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["order", "product"], name="order_product_once"),
            models.CheckConstraint(condition=Q(quantity__gt=0), name="order_quantity_positive"),
        ]

    def __str__(self):
        return f"Позиция заказа {self.pk}"


class OrderStatusLog(models.Model):
    order = models.ForeignKey(Order, on_delete=models.CASCADE, related_name="status_log")
    previous_status = models.CharField(max_length=9, choices=Order.Status.choices, blank=True)
    status = models.CharField(max_length=9, choices=Order.Status.choices)
    reason = models.CharField(max_length=500, blank=True, default="")
    changed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, related_name="+"
    )
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"Смена статуса заказа {self.order_id} на {self.status}"

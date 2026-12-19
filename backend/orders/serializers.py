from drf_spectacular.utils import extend_schema_field
from rest_framework import serializers

from orders.models import Order, OrderItem, OrderStatusLog


class PlaceOrderInput(serializers.Serializer):
    recipient_name = serializers.CharField(max_length=150)
    contact_email = serializers.EmailField()
    phone = serializers.CharField(required=False, allow_blank=True, max_length=40)
    delivery_method = serializers.ChoiceField(choices=Order.DeliveryMethod.choices)
    address = serializers.CharField(required=False, allow_blank=True, max_length=350)
    comment = serializers.CharField(required=False, allow_blank=True, max_length=1000)


class ChangeStatusInput(serializers.Serializer):
    status = serializers.ChoiceField(choices=Order.Status.choices)
    reason = serializers.CharField(max_length=500, required=False, allow_blank=True, default="")

    def validate(self, attrs):
        if attrs["reason"] and attrs["status"] != Order.Status.CANCELLED:
            raise serializers.ValidationError({"reason": "Причина указывается только при отмене."})
        return attrs


class OrderItemOutput(serializers.ModelSerializer):
    product_id = serializers.IntegerField(read_only=True)
    total = serializers.SerializerMethodField()

    class Meta:
        model = OrderItem
        fields = ("product_id", "product_name", "price", "weight_kg", "quantity", "total")

    def get_total(self, item) -> str:
        return f"{item.price * item.quantity:.2f}"


class OrderStatusEntry(serializers.ModelSerializer):
    class Meta:
        model = OrderStatusLog
        fields = ("status", "created_at")
        read_only_fields = fields


class ManagerOrderStatusEntry(OrderStatusEntry):
    class Meta(OrderStatusEntry.Meta):
        fields = (*OrderStatusEntry.Meta.fields, "reason")
        read_only_fields = fields


class OrderOutput(serializers.ModelSerializer):
    items = OrderItemOutput(many=True)
    status_history = serializers.SerializerMethodField()
    can_cancel = serializers.SerializerMethodField()

    class Meta:
        model = Order
        fields = (
            "id",
            "status",
            "recipient_name",
            "contact_email",
            "phone",
            "delivery_method",
            "address",
            "comment",
            "subtotal",
            "delivery_fee",
            "total",
            "total_weight_kg",
            "has_hazardous",
            "created_at",
            "items",
            "status_history",
            "can_cancel",
        )
        read_only_fields = fields

    def get_can_cancel(self, order) -> bool:
        user = self.context["request"].user
        return bool(
            user.is_authenticated and order.user_id == user.pk and order.status == Order.Status.NEW
        )

    @extend_schema_field(OrderStatusEntry(many=True))
    def get_status_history(self, order):
        return OrderStatusEntry(self._status_entries(order), many=True).data

    @staticmethod
    def _status_entries(order):
        return sorted(order.status_log.all(), key=lambda entry: (entry.created_at, entry.pk))


class ManagerOrderOutput(OrderOutput):
    allowed_transitions = serializers.SerializerMethodField()

    class Meta(OrderOutput.Meta):
        fields = (*OrderOutput.Meta.fields, "allowed_transitions")

    @extend_schema_field(
        serializers.ListField(child=serializers.ChoiceField(choices=Order.Status.choices))
    )
    def get_allowed_transitions(self, order) -> list[str]:
        return sorted(Order.TRANSITIONS[order.status])

    @extend_schema_field(ManagerOrderStatusEntry(many=True))
    def get_status_history(self, order):
        return ManagerOrderStatusEntry(self._status_entries(order), many=True).data

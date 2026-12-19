from accounts.permissions import IsManager
from django.db.models import Prefetch
from django.http import Http404
from drf_spectacular.utils import OpenApiParameter, extend_schema, extend_schema_view
from rest_framework import mixins, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError
from rest_framework.pagination import PageNumberPagination
from rest_framework.response import Response

from orders.models import Order, OrderItem, OrderStatusLog
from orders.serializers import ChangeStatusInput, ManagerOrderOutput, OrderOutput, PlaceOrderInput
from orders.services import OrderError, cancel_by_customer, change_status, place_order


class OrderPagination(PageNumberPagination):
    page_size = 20


class OrderViewSet(mixins.ListModelMixin, mixins.RetrieveModelMixin, viewsets.GenericViewSet):
    queryset = Order.objects.prefetch_related(
        Prefetch("items", queryset=OrderItem.objects.order_by("pk")),
        Prefetch("status_log", queryset=OrderStatusLog.objects.order_by("created_at", "pk")),
    ).order_by("-created_at", "-pk")
    serializer_class = OrderOutput
    pagination_class = OrderPagination


@extend_schema_view(
    list=extend_schema(description="Список заказов текущего покупателя."),
    retrieve=extend_schema(description="Состав и состояние собственного заказа."),
)
class CustomerOrders(OrderViewSet):
    def get_queryset(self):
        if getattr(self, "swagger_fake_view", False):
            return self.queryset.none()
        return super().get_queryset().filter(user=self.request.user)

    @extend_schema(
        description="Оформить заказ из корзины. Стоимость и способ доставки проверяет сервер.",
        request=PlaceOrderInput,
        responses={201: OrderOutput},
    )
    def create(self, request):
        serializer = PlaceOrderInput(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            order = place_order(user=request.user, **serializer.validated_data)
        except OrderError as exc:
            raise ValidationError({"detail": str(exc)}) from exc
        return Response(self.get_serializer(order).data, status=status.HTTP_201_CREATED)

    @extend_schema(description="Отменить свой новый заказ и вернуть товары на склад.", request=None)
    @action(detail=True, methods=["post"])
    def cancel(self, request, pk=None):
        try:
            order = cancel_by_customer(order_id=self.get_object().pk, user=request.user)
        except Order.DoesNotExist as exc:
            raise Http404 from exc
        except OrderError as exc:
            raise ValidationError({"detail": str(exc)}) from exc
        return Response(self.get_serializer(order).data)


@extend_schema_view(
    list=extend_schema(
        description="Список заказов для менеджера с фильтрацией по статусу.",
        parameters=[OpenApiParameter("status", str, enum=Order.Status.values)],
    ),
    retrieve=extend_schema(description="Заказ и доступные менеджеру переходы статуса."),
)
class ManagerOrders(OrderViewSet):
    serializer_class = ManagerOrderOutput
    permission_classes = (IsManager,)

    def get_queryset(self):
        queryset = super().get_queryset()
        if self.action == "list":
            order_status = self.request.query_params.get("status")
            if order_status:
                if order_status not in Order.Status.values:
                    raise ValidationError({"status": "Неизвестный статус заказа."})
                queryset = queryset.filter(status=order_status)
        return queryset

    @extend_schema(
        description="Изменить статус заказа по допустимому переходу.",
        request=ChangeStatusInput,
        responses=ManagerOrderOutput,
    )
    @action(detail=True, methods=["post"], url_path="status")
    def set_status(self, request, pk=None):
        serializer = ChangeStatusInput(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            order = change_status(
                order_id=self.get_object().pk,
                new_status=serializer.validated_data["status"],
                actor=request.user,
                reason=serializer.validated_data["reason"],
            )
        except Order.DoesNotExist as exc:
            raise Http404 from exc
        except OrderError as exc:
            raise ValidationError({"detail": str(exc)}) from exc
        return Response(self.get_serializer(order).data)

from django.http import Http404
from drf_spectacular.utils import extend_schema
from rest_framework import generics, status
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response

from cart.models import CartItem
from cart.serializers import CartItemInput, CartMergeInput, CartOutput, QuantityInput
from cart.services import CartError, change_item, merge_items, remove_item


class CartView(generics.GenericAPIView):
    serializer_class = CartOutput

    def cart_data(self):
        items = list(
            CartItem.objects.filter(cart__user=self.request.user)
            .select_related("product")
            .order_by("pk")
        )
        return self.get_serializer({"items": items}).data

    @extend_schema(description="Текущая корзина, её стоимость, вес и признак опасного груза.")
    def get(self, request):
        return Response(self.cart_data())


class CartItemsView(CartView):
    http_method_names = ["post", "options"]

    @extend_schema(
        description="Добавить товар или увеличить его количество.",
        request=CartItemInput,
        responses={201: CartOutput},
    )
    def post(self, request):
        serializer = CartItemInput(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            change_item(request.user, add=True, **serializer.validated_data)
        except CartError as exc:
            raise ValidationError({"detail": str(exc)}) from exc
        return Response(self.cart_data(), status=status.HTTP_201_CREATED)


class CartItemView(CartView):
    http_method_names = ["patch", "delete", "options"]

    @extend_schema(
        description="Установить количество товара в корзине.",
        request=QuantityInput,
        responses=CartOutput,
    )
    def patch(self, request, product_id):
        serializer = QuantityInput(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            change_item(request.user, product_id, **serializer.validated_data)
        except CartError as exc:
            raise ValidationError({"detail": str(exc)}) from exc
        except CartItem.DoesNotExist as exc:
            raise Http404 from exc
        return Response(self.cart_data())

    @extend_schema(description="Удалить товар из корзины.", responses={204: None})
    def delete(self, request, product_id):
        try:
            remove_item(request.user, product_id)
        except CartItem.DoesNotExist as exc:
            raise Http404 from exc
        return Response(status=status.HTTP_204_NO_CONTENT)


class CartMergeView(CartView):
    http_method_names = ["post", "options"]

    @extend_schema(
        description="Объединить корзину с гостевой, учитывая актуальные остатки.",
        request=CartMergeInput,
        responses={200: CartOutput},
    )
    def post(self, request):
        serializer = CartMergeInput(data=request.data)
        serializer.is_valid(raise_exception=True)
        merge_items(request.user, serializer.validated_data["items"])
        return Response(self.cart_data())

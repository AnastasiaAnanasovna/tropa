from accounts.permissions import IsManager
from django.db import transaction
from django.db.models import BooleanField, Exists, OuterRef, Value
from django.db.models.deletion import ProtectedError
from django.shortcuts import get_object_or_404
from django_filters.rest_framework import DjangoFilterBackend
from drf_spectacular.plumbing import build_array_type, build_basic_type, build_object_type
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import OpenApiParameter, extend_schema, extend_schema_view
from rest_framework import generics, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError
from rest_framework.pagination import PageNumberPagination
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response

from catalog.filters import ProductFilter
from catalog.models import Category, Product, Review
from catalog.serializers import (
    CategorySerializer,
    ManagerProductSerializer,
    ManagerReviewSerializer,
    ProductDetailSerializer,
    ProductSerializer,
    PublicReviewSerializer,
    ReviewInputSerializer,
    ReviewReceiptSerializer,
    SuggestionSerializer,
)
from catalog.services import ReviewError, create_review, moderate_review


class CatalogPagination(PageNumberPagination):
    page_size = 12

    def get_paginated_response_schema(self, schema):
        schema = super().get_paginated_response_schema(schema)
        schema["properties"]["suggestions"] = build_array_type(
            build_object_type(
                properties={
                    "name": build_basic_type(OpenApiTypes.STR),
                    "slug": build_basic_type(OpenApiTypes.STR),
                },
                required=["name", "slug"],
            )
        )
        schema["required"].append("suggestions")
        return schema


class ReviewPagination(PageNumberPagination):
    page_size = 5


class CategoryList(generics.ListAPIView):
    """Все категории каталога, включая корневые категории без родителя."""

    queryset = Category.objects.order_by("name", "pk")
    serializer_class = CategorySerializer
    permission_classes = (AllowAny,)


class ProductList(generics.ListAPIView):
    """Активные товары с фильтрами, русскоязычным поиском и подсказками при опечатках."""

    queryset = Product.objects.active().with_rating().order_by("-created_at", "pk")
    serializer_class = ProductSerializer
    permission_classes = (AllowAny,)
    filter_backends = (DjangoFilterBackend,)
    filterset_class = ProductFilter
    pagination_class = CatalogPagination

    def list(self, request, *args, **kwargs):
        queryset = self.filter_queryset(self.get_queryset())
        page = self.paginate_queryset(queryset)
        response = self.get_paginated_response(self.get_serializer(page, many=True).data)
        query = request.query_params.get("q", "").strip()
        response.data["suggestions"] = []
        if query and response.data["count"] == 0:
            filter_data = request.query_params.copy()
            filter_data.pop("q", None)
            filter_data.pop("ordering", None)
            candidates = ProductFilter(filter_data, queryset=self.get_queryset()).qs
            suggestions = candidates.similar_to(query)[:5]
            response.data["suggestions"] = SuggestionSerializer(suggestions, many=True).data
        return response


class ProductDetail(generics.RetrieveAPIView):
    """Карточка товара, рейтинг по одобренным отзывам и право оставить отзыв."""

    queryset = Product.objects.active()
    serializer_class = ProductDetailSerializer
    permission_classes = (AllowAny,)
    lookup_field = "slug"

    def get_queryset(self):
        user = self.request.user
        can_review = Value(False, output_field=BooleanField())
        if user.is_authenticated:
            can_review = ~Exists(Review.objects.filter(product_id=OuterRef("pk"), author=user))
        return super().get_queryset().with_rating().annotate(can_review=can_review).order_by("pk")


@extend_schema_view(
    get=extend_schema(description="Постраничный список одобренных отзывов о товаре."),
    post=extend_schema(
        description="Отправить отзыв на модерацию. Один отзыв на товар для каждого покупателя.",
        request=ReviewInputSerializer,
        responses={201: ReviewReceiptSerializer},
    ),
)
class ProductReviews(generics.ListCreateAPIView):
    queryset = Review.objects.none()
    serializer_class = PublicReviewSerializer
    pagination_class = ReviewPagination

    def get_permissions(self):
        permission = (
            AllowAny if self.request.method in ("GET", "HEAD", "OPTIONS") else IsAuthenticated
        )
        return [permission()]

    def get_product(self):
        return get_object_or_404(Product.objects.active(), slug=self.kwargs["slug"])

    def get_queryset(self):
        return Review.objects.filter(
            product=self.get_product(), status=Review.Status.APPROVED
        ).order_by("-created_at", "-pk")

    def create(self, request, *args, **kwargs):
        input_data = ReviewInputSerializer(data=request.data)
        input_data.is_valid(raise_exception=True)
        try:
            review = create_review(
                product=self.get_product(), author=request.user, **input_data.validated_data
            )
        except ReviewError as exc:
            raise ValidationError({"detail": str(exc)}) from exc
        return Response(ReviewReceiptSerializer(review).data, status=status.HTTP_201_CREATED)


@extend_schema_view(
    list=extend_schema(
        description="Все товары для управления каталогом, включая неопубликованные.",
        parameters=[
            OpenApiParameter("q", str, description="Поиск по названию, артикулу и описанию.")
        ],
    ),
    create=extend_schema(description="Создать товар. Фото можно передать в multipart/form-data."),
    update=extend_schema(description="Заменить данные товара."),
    partial_update=extend_schema(description="Изменить данные или фото товара."),
    retrieve=extend_schema(description="Карточка товара для сотрудника."),
    destroy=extend_schema(description="Удалить товар из каталога."),
)
class ManagerProducts(viewsets.ModelViewSet):
    queryset = Product.objects.order_by("-created_at", "pk")
    serializer_class = ManagerProductSerializer
    permission_classes = (IsManager,)
    parser_classes = (JSONParser, MultiPartParser, FormParser)

    def get_queryset(self):
        queryset = super().get_queryset()
        if self.action == "list":
            query = self.request.query_params.get("q", "").strip()
            if len(query) > 200:
                raise ValidationError({"q": "Поисковый запрос не должен превышать 200 символов."})
            if query:
                queryset = queryset.search(query)
        if self.action in {"update", "partial_update", "destroy"}:
            return queryset.select_for_update()
        return queryset

    @transaction.atomic
    def update(self, request, *args, **kwargs):
        return super().update(request, *args, **kwargs)

    @transaction.atomic
    def destroy(self, request, *args, **kwargs):
        try:
            return super().destroy(request, *args, **kwargs)
        except ProtectedError as exc:
            raise ValidationError(
                {"detail": "Товар уже используется в заказах. Снимите его с публикации."}
            ) from exc


class ManagerReviews(viewsets.GenericViewSet, generics.ListAPIView):
    queryset = Review.objects.select_related("author", "product").order_by("-created_at", "-pk")
    serializer_class = ManagerReviewSerializer
    permission_classes = (IsManager,)

    @extend_schema(
        description="Очередь модерации. По умолчанию показаны отзывы на модерации.",
        responses=ManagerReviewSerializer(many=True),
        parameters=[OpenApiParameter("status", str, enum=Review.Status.values, default="pending")],
    )
    def list(self, request, *args, **kwargs):
        review_status = request.query_params.get("status", Review.Status.PENDING)
        if review_status not in Review.Status.values:
            raise ValidationError({"status": "Неизвестный статус отзыва."})
        queryset = self.get_queryset().filter(status=review_status)
        return Response(self.get_serializer(queryset, many=True).data)

    def _moderate(self, new_status):
        try:
            review = moderate_review(
                review_id=self.get_object().pk, moderator=self.request.user, status=new_status
            )
        except ReviewError as exc:
            raise ValidationError({"detail": str(exc)}) from exc
        return Response(self.get_serializer(review).data)

    @extend_schema(description="Одобрить отзыв и включить его в рейтинг.", request=None)
    @action(detail=True, methods=["post"])
    def approve(self, request, pk=None):
        return self._moderate(Review.Status.APPROVED)

    @extend_schema(description="Отклонить отзыв.", request=None)
    @action(detail=True, methods=["post"])
    def reject(self, request, pk=None):
        return self._moderate(Review.Status.REJECTED)

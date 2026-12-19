from decimal import Decimal
from io import BytesIO
from uuid import uuid4

from django.core.files.base import ContentFile
from PIL import Image, ImageOps
from rest_framework import serializers

from catalog.models import Category, Product, Review


class CategorySerializer(serializers.ModelSerializer):
    class Meta:
        model = Category
        fields = ("id", "parent", "name", "slug")
        read_only_fields = fields


class ProductSerializer(serializers.ModelSerializer):
    rating = serializers.FloatField(read_only=True, allow_null=True)
    reviews_count = serializers.IntegerField(read_only=True)
    image = serializers.ImageField(read_only=True, allow_null=True)

    class Meta:
        model = Product
        fields = (
            "id",
            "category",
            "name",
            "slug",
            "sku",
            "description",
            "price",
            "old_price",
            "stock",
            "image",
            "season",
            "weight_kg",
            "is_hazardous",
            "created_at",
            "rating",
            "reviews_count",
        )
        read_only_fields = fields


class ProductDetailSerializer(ProductSerializer):
    can_review = serializers.BooleanField(read_only=True)

    class Meta(ProductSerializer.Meta):
        fields = (*ProductSerializer.Meta.fields, "can_review")


class ManagerProductSerializer(serializers.ModelSerializer):
    image = serializers.ImageField(required=False, allow_null=True)

    class Meta:
        model = Product
        fields = (
            "id",
            "category",
            "name",
            "slug",
            "sku",
            "description",
            "price",
            "old_price",
            "stock",
            "image",
            "season",
            "weight_kg",
            "is_hazardous",
            "is_active",
            "created_at",
        )

    def validate_image(self, value):
        if value is None:
            return value
        if value.size > 5 * 1024 * 1024:
            raise serializers.ValidationError("Размер изображения не должен превышать 5 МБ.")
        if value.image.format not in {"PNG", "JPEG", "WEBP"}:
            raise serializers.ValidationError("Загрузите изображение в формате PNG, JPEG или WebP.")
        if value.image.width * value.image.height > 16_000_000:
            raise serializers.ValidationError("Разрешение должно быть не выше 16 мегапикселей.")
        output = BytesIO()
        try:
            with Image.open(value) as original:
                photo = ImageOps.exif_transpose(original).convert("RGB")
                photo.thumbnail((2048, 2048))
                photo.info.clear()
                photo.save(output, format="JPEG", quality=90)
        except (OSError, ValueError) as exc:
            raise serializers.ValidationError("Не удалось прочитать изображение.") from exc
        return ContentFile(output.getvalue(), name=f"{uuid4().hex}.jpg")

    def validate(self, attrs):
        for field in ("price", "weight_kg"):
            if field in attrs and attrs[field] < Decimal("0.01"):
                raise serializers.ValidationError({field: "Значение должно быть больше нуля."})
        price = attrs.get("price", getattr(self.instance, "price", None))
        old_price = attrs.get("old_price", getattr(self.instance, "old_price", None))
        if price is not None and old_price is not None and old_price <= price:
            raise serializers.ValidationError(
                {"old_price": "Старая цена должна быть выше текущей."}
            )
        return attrs


class ReviewInputSerializer(serializers.Serializer):
    rating = serializers.IntegerField(min_value=1, max_value=5)
    text = serializers.CharField(max_length=3000)


class PublicReviewSerializer(serializers.ModelSerializer):
    class Meta:
        model = Review
        fields = ("id", "rating", "text", "created_at")
        read_only_fields = fields


class ReviewReceiptSerializer(PublicReviewSerializer):
    class Meta(PublicReviewSerializer.Meta):
        fields = (*PublicReviewSerializer.Meta.fields, "status")
        read_only_fields = fields


class ManagerReviewSerializer(ReviewReceiptSerializer):
    product_name = serializers.CharField(source="product.name", read_only=True)
    product_slug = serializers.SlugField(source="product.slug", read_only=True)
    author_username = serializers.CharField(source="author.username", read_only=True)

    class Meta(ReviewReceiptSerializer.Meta):
        fields = (
            *ReviewReceiptSerializer.Meta.fields,
            "product_name",
            "product_slug",
            "author_username",
            "moderated_at",
            "moderated_by",
        )


class SuggestionSerializer(serializers.ModelSerializer):
    class Meta:
        model = Product
        fields = ("slug", "name")

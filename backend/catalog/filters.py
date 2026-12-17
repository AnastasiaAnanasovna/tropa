import django_filters as filters
from django.db.models import F

from catalog.models import Category, Product


class ProductFilter(filters.FilterSet):
    q = filters.CharFilter(method="search", max_length=200)
    category = filters.CharFilter(method="by_category", max_length=120)
    weight_max = filters.NumberFilter(field_name="weight_kg", lookup_expr="lte")
    price_min = filters.NumberFilter(field_name="price", lookup_expr="gte")
    price_max = filters.NumberFilter(field_name="price", lookup_expr="lte")
    in_stock = filters.BooleanFilter(method="by_stock")
    on_sale = filters.BooleanFilter(field_name="old_price", lookup_expr="isnull", exclude=True)
    ordering = filters.ChoiceFilter(
        method="sort",
        choices=[
            (key, key) for key in ("price", "-price", "-created_at", "-rating", "weight_kg", "name")
        ],
    )

    class Meta:
        model = Product
        fields = ("season",)

    def search(self, queryset, name, value):
        return queryset.search(value).order_by("-rank", "pk")

    def by_category(self, queryset, name, value):
        category = Category.objects.filter(slug=value).first()
        if category is None:
            return queryset.none()
        return queryset.filter(category_id__in=[category.pk, *category.get_descendant_ids()])

    def by_stock(self, queryset, name, value):
        return queryset.filter(stock__gt=0) if value else queryset.filter(stock=0)

    def sort(self, queryset, name, value):
        if value == "-rating":
            return queryset.order_by(F("rating").desc(nulls_last=True), "pk")
        return queryset.order_by(value, "pk")

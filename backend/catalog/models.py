from django.conf import settings
from django.contrib.postgres.indexes import GinIndex, OpClass
from django.contrib.postgres.search import (
    SearchQuery,
    SearchRank,
    SearchVector,
    SearchVectorField,
    TrigramWordSimilarity,
)
from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models
from django.db.models import Avg, Case, Count, F, Q, Value, When
from django.db.models.functions import Upper


class Category(models.Model):
    parent = models.ForeignKey(
        "self", on_delete=models.PROTECT, related_name="children", null=True, blank=True
    )
    name = models.CharField(max_length=120)
    slug = models.SlugField(unique=True)

    def __str__(self):
        return self.name

    def get_descendant_ids(self):
        """Return IDs below this node using PostgreSQL's recursive CTE."""
        from django.db import connection

        table = connection.ops.quote_name(self._meta.db_table)
        with connection.cursor() as cursor:
            cursor.execute(
                f"""
                WITH RECURSIVE descendants(id) AS (
                    SELECT id FROM {table} WHERE parent_id = %s
                    UNION
                    SELECT child.id FROM {table} child
                    JOIN descendants ON child.parent_id = descendants.id
                )
                SELECT id FROM descendants WHERE id <> %s ORDER BY id
                """,
                [self.pk, self.pk],
            )
            return [row[0] for row in cursor.fetchall()]


class ProductQuerySet(models.QuerySet):
    def active(self):
        return self.filter(is_active=True)

    def with_rating(self):
        approved = Q(reviews__status=Review.Status.APPROVED)
        return self.annotate(
            rating=Avg("reviews__rating", filter=approved),
            reviews_count=Count("reviews", filter=approved),
        )

    def search(self, text):
        query = SearchQuery(text, config="russian", search_type="websearch")
        return (
            self.filter(
                Q(search_vector=query)
                | Q(name__icontains=text)
                | Q(sku__icontains=text)
                | Q(description__icontains=text)
            )
            .annotate(
                match_priority=Case(
                    When(name__istartswith=text, then=Value(2)),
                    When(name__icontains=text, then=Value(1)),
                    default=Value(0),
                ),
                rank=SearchRank(F("search_vector"), query),
            )
            .order_by("-match_priority", "-rank", "pk")
        )

    def similar_to(self, text):
        return (
            self.annotate(similarity=TrigramWordSimilarity(text, "name"))
            .filter(similarity__gte=0.3)
            .order_by("-similarity", "name", "pk")
        )


class Product(models.Model):
    class Season(models.TextChoices):
        SUMMER = "summer", "Лето"
        WINTER = "winter", "Зима"
        ALL_SEASON = "all_season", "Всесезон"

    category = models.ForeignKey(Category, on_delete=models.PROTECT, related_name="products")
    name = models.CharField(max_length=200)
    slug = models.SlugField(unique=True, max_length=120)
    sku = models.CharField(max_length=64, unique=True)
    description = models.TextField()
    price = models.DecimalField(max_digits=12, decimal_places=2)
    old_price = models.DecimalField(max_digits=12, decimal_places=2, null=True, blank=True)
    stock = models.PositiveIntegerField(default=0)
    is_active = models.BooleanField(default=True)
    image = models.ImageField(upload_to="products/", blank=True)
    season = models.CharField(max_length=12, choices=Season.choices)
    weight_kg = models.DecimalField(max_digits=8, decimal_places=2)
    is_hazardous = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)
    search_vector = models.GeneratedField(
        expression=SearchVector("name", weight="A", config="russian")
        + SearchVector("description", weight="B", config="russian"),
        output_field=SearchVectorField(),
        db_persist=True,
    )

    objects = ProductQuerySet.as_manager()

    class Meta:
        indexes = [
            GinIndex(fields=["search_vector"], name="product_search_gin"),
            GinIndex(fields=["name"], opclasses=["gin_trgm_ops"], name="product_name_trgm_gin"),
            # Django compiles icontains to UPPER(column) LIKE UPPER(pattern) on PostgreSQL.
            GinIndex(
                OpClass(Upper("name"), name="gin_trgm_ops"), name="product_name_upper_trgm_gin"
            ),
            GinIndex(OpClass(Upper("sku"), name="gin_trgm_ops"), name="product_sku_upper_trgm_gin"),
            GinIndex(
                OpClass(Upper("description"), name="gin_trgm_ops"),
                name="product_desc_upper_trgm_gin",
            ),
        ]
        constraints = [
            models.CheckConstraint(condition=Q(price__gt=0), name="product_price_positive"),
            models.CheckConstraint(
                condition=Q(old_price__isnull=True) | Q(old_price__gt=F("price")),
                name="product_old_price_above_price",
            ),
            models.CheckConstraint(condition=Q(weight_kg__gt=0), name="product_weight_positive"),
        ]

    def __str__(self):
        return self.name


class Review(models.Model):
    class Status(models.TextChoices):
        PENDING = "pending", "На модерации"
        APPROVED = "approved", "Одобрен"
        REJECTED = "rejected", "Отклонён"

    product = models.ForeignKey(Product, on_delete=models.CASCADE, related_name="reviews")
    author = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="reviews"
    )
    rating = models.PositiveSmallIntegerField(
        validators=[MinValueValidator(1), MaxValueValidator(5)]
    )
    text = models.TextField()
    status = models.CharField(
        max_length=8, choices=Status.choices, default=Status.PENDING, db_index=True
    )
    moderated_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )
    moderated_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["product", "author"], name="one_review_per_author"),
            models.CheckConstraint(
                condition=Q(rating__gte=1, rating__lte=5), name="review_rating_1_5"
            ),
        ]

    def __str__(self):
        return f"Отзыв {self.pk}"

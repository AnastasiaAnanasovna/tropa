from django.urls import include, path
from rest_framework.routers import SimpleRouter

from catalog import views

router = SimpleRouter()
router.register("products", views.ManagerProducts, basename="manager-product")
router.register("reviews", views.ManagerReviews, basename="manager-review")

urlpatterns = [
    path("catalog/categories/", views.CategoryList.as_view(), name="catalog-category-list"),
    path("catalog/products/", views.ProductList.as_view(), name="catalog-product-list"),
    path(
        "catalog/products/<slug:slug>/",
        views.ProductDetail.as_view(),
        name="catalog-product-detail",
    ),
    path(
        "catalog/products/<slug:slug>/reviews/",
        views.ProductReviews.as_view(),
        name="catalog-reviews",
    ),
    path("manager/", include(router.urls)),
]

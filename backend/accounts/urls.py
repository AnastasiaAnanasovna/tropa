from django.urls import path
from drf_spectacular.utils import extend_schema
from rest_framework_simplejwt.serializers import TokenObtainPairSerializer
from rest_framework_simplejwt.views import TokenObtainPairView, TokenRefreshView

from accounts.serializers import RussianTokenObtainPairSerializer
from accounts.views import MeView, RegisterView


class ObtainToken(TokenObtainPairView):
    serializer_class = RussianTokenObtainPairSerializer

    @extend_schema(
        description="Получить пару JWT по имени пользователя и паролю.",
        request=TokenObtainPairSerializer,
        responses=TokenObtainPairSerializer,
    )
    def post(self, request, *args, **kwargs):
        return super().post(request, *args, **kwargs)


class RefreshToken(TokenRefreshView):
    @extend_schema(description="Получить новый токен доступа с помощью refresh-токена.")
    def post(self, request, *args, **kwargs):
        return super().post(request, *args, **kwargs)


urlpatterns = [
    path("register/", RegisterView.as_view(), name="register"),
    path("token/", ObtainToken.as_view(), name="token-obtain"),
    path("token/refresh/", RefreshToken.as_view(), name="token-refresh"),
    path("me/", MeView.as_view(), name="me"),
]

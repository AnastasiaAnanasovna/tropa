from rest_framework import serializers


class QuantityInput(serializers.Serializer):
    quantity = serializers.IntegerField(min_value=1, max_value=2_147_483_647)


class CartItemInput(QuantityInput):
    product_id = serializers.IntegerField(min_value=1, max_value=9_223_372_036_854_775_807)


class CartMergeInput(serializers.Serializer):
    items = CartItemInput(many=True, max_length=100)


class CartItemOutput(serializers.Serializer):
    product_id = serializers.IntegerField()
    name = serializers.CharField(source="product.name")
    slug = serializers.SlugField(source="product.slug")
    image = serializers.ImageField(source="product.image", allow_null=True)
    stock = serializers.IntegerField(source="product.stock")
    price = serializers.DecimalField(source="product.price", max_digits=12, decimal_places=2)
    weight_kg = serializers.DecimalField(source="product.weight_kg", max_digits=8, decimal_places=2)
    is_hazardous = serializers.BooleanField(source="product.is_hazardous")
    quantity = serializers.IntegerField()
    total = serializers.SerializerMethodField()

    def get_total(self, item) -> str:
        return f"{item.product.price * item.quantity:.2f}"


class CartOutput(serializers.Serializer):
    items = CartItemOutput(many=True)
    total = serializers.SerializerMethodField()
    total_weight_kg = serializers.SerializerMethodField()
    has_hazardous = serializers.SerializerMethodField()

    def get_total(self, cart) -> str:
        total = sum(item.product.price * item.quantity for item in cart["items"])
        return f"{total:.2f}"

    def get_total_weight_kg(self, cart) -> str:
        weight = sum(item.product.weight_kg * item.quantity for item in cart["items"])
        return f"{weight:.2f}"

    def get_has_hazardous(self, cart) -> bool:
        return any(item.product.is_hazardous for item in cart["items"])

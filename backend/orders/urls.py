from rest_framework.routers import SimpleRouter

from orders.views import CustomerOrders, ManagerOrders

router = SimpleRouter()
router.register("orders", CustomerOrders, basename="order")
router.register("manager/orders", ManagerOrders, basename="manager-order")

urlpatterns = router.urls

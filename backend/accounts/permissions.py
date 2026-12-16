from rest_framework.permissions import BasePermission


class IsManager(BasePermission):
    """Allow superusers, members of the manager group, or order editors."""

    message = "Доступ разрешён только менеджерам."

    def has_permission(self, request, view):
        user = request.user
        if not user or not user.is_authenticated:
            return False

        return (
            user.is_superuser
            or user.groups.filter(name="Менеджеры").exists()
            or user.has_perm("orders.change_order")
        )


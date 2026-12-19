from rest_framework.permissions import BasePermission


def user_is_manager(user) -> bool:
    return bool(
        user
        and user.is_authenticated
        and user.is_active
        and (
            user.is_superuser
            or user.groups.filter(name="Менеджеры").exists()
            or user.has_perm("orders.change_order")
        )
    )


class IsManager(BasePermission):
    """Allow superusers, members of the manager group, or order editors."""

    message = "Доступ разрешён только менеджерам."

    def has_permission(self, request, view):
        return user_is_manager(request.user)

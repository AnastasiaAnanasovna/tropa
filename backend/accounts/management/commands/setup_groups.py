from django.contrib.auth.models import Group, Permission
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

MANAGER_PERMISSIONS = {
    "catalog": {
        "view_category",
        "view_product",
        "add_product",
        "change_product",
        "delete_product",
        "view_review",
        "change_review",
    },
    "orders": {"view_order", "change_order"},
    "employees": {"view_department", "view_employee"},
}


@transaction.atomic
def setup_managers():
    permission_ids = []
    for app, codenames in MANAGER_PERMISSIONS.items():
        permissions = dict(
            Permission.objects.filter(
                content_type__app_label=app, codename__in=codenames
            ).values_list("codename", "pk")
        )
        if codenames - permissions.keys():
            raise CommandError("Сначала выполните миграции, чтобы создать права менеджеров.")
        permission_ids.extend(permissions.values())
    group, _ = Group.objects.get_or_create(name="Менеджеры")
    group.permissions.add(*permission_ids)
    return group


class Command(BaseCommand):
    help = "Создать или дополнить группу «Менеджеры» правами магазина."

    def handle(self, *args, **options):
        setup_managers()
        self.stdout.write(self.style.SUCCESS("Права группы «Менеджеры» настроены."))

from accounts.management.commands.setup_groups import setup_managers
from accounts.models import User
from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.utils import timezone

from catalog.demo import APPROVED_TEXTS, PENDING_TEXTS
from catalog.models import Review
from catalog.seeding import seed_catalog


def demo_user(username, password, **flags):
    user, created = User.objects.get_or_create(username=username, defaults=flags)
    if created:
        user.set_password(password)
        user.save(update_fields=["password"])
    elif not user.check_password(password) or any(
        getattr(user, flag) != value for flag, value in flags.items()
    ):
        raise CommandError(f"Имя {username} уже занято другой учётной записью.")
    return user


class Command(BaseCommand):
    help = "Добавить демо-каталог, тестовые учётные записи и отзывы в среде разработки."

    @transaction.atomic
    def handle(self, *args, **options):
        if not getattr(settings, "ENABLE_DEMO_DATA", False):
            raise CommandError("Команда seed_demo доступна только в настройках разработки.")
        passwords = settings.DEMO_PASSWORDS
        if not all(passwords.values()):
            raise CommandError(
                "Задайте DEMO_BUYER_PASSWORD, DEMO_MANAGER_PASSWORD и DEMO_ADMIN_PASSWORD."
            )

        buyer = demo_user("buyer", passwords["buyer"], is_staff=False, is_superuser=False)
        manager = demo_user("manager", passwords["manager"], is_staff=True, is_superuser=False)
        demo_user("admin", passwords["admin"], is_staff=True, is_superuser=True)
        reviewers = [
            demo_user(f"buyer-{num}", passwords["buyer"], is_staff=False, is_superuser=False)
            for num in range(1, 8)
        ]
        manager.groups.add(setup_managers())

        products = seed_catalog()

        for index, (author, text) in enumerate(zip(reviewers, APPROVED_TEXTS, strict=True)):
            Review.objects.get_or_create(
                product=products["TR-001"],
                author=author,
                defaults={
                    "rating": 4 if index % 3 == 1 else 5,
                    "text": text,
                    "status": Review.Status.APPROVED,
                    "moderated_by": manager,
                    "moderated_at": timezone.now(),
                },
            )
        for sku, author, text in zip(
            ("TR-001", "TR-003", "TR-010", "TR-018"),
            [buyer, *reviewers[:3]],
            PENDING_TEXTS,
            strict=True,
        ):
            Review.objects.get_or_create(
                product=products[sku], author=author, defaults={"rating": 4, "text": text}
            )
        self.stdout.write(self.style.SUCCESS("Демо-каталог и отзывы готовы."))

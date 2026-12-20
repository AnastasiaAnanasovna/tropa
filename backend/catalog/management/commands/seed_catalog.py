from django.core.management.base import BaseCommand

from catalog.seeding import seed_catalog


class Command(BaseCommand):
    help = "Добавить категории и товары с фотографиями без демо-учётных записей и отзывов."

    def handle(self, *args, **options):
        seed_catalog()
        self.stdout.write(self.style.SUCCESS("Каталог товаров готов."))

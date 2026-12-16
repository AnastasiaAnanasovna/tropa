# Тропа

Монорепозиторий дипломной веб-платформы интернет-магазина туристического снаряжения
и товаров для кемпинга. На первом этапе подготовлены Django API и инфраструктура
локальной разработки; клиентское приложение будет добавлено отдельно.

## Быстрый старт

Требования: Git, Docker с плагином Compose.

```bash
cp .env.example .env
docker compose up -d --build
docker compose exec web python manage.py migrate
docker compose exec web python manage.py check
curl http://localhost:8000/healthz/
```

На Windows файл окружения можно создать командой `Copy-Item .env.example .env`.
Mailpit доступен по адресу <http://localhost:8025>, API — по адресу
<http://localhost:8000/api/>.

## Проверки

```bash
docker compose exec web ruff check .
docker compose exec web python manage.py test --settings=config.settings.test
docker compose exec \
  -e DJANGO_SETTINGS_MODULE=config.settings.prod \
  -e SECRET_KEY=replace-with-a-long-random-production-secret \
  -e ALLOWED_HOSTS=example.com \
  -e CSRF_TRUSTED_ORIGINS=https://example.com \
  web python manage.py check --deploy
```

## Конфиденциальность

Проект не хранит реквизиты банковских карт: предполагается оплата при получении.
В Git разрешён только шаблон `.env.example`; локальный `.env` и production-секреты
не должны попадать в историю репозитория.


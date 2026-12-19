# Тропа

Монорепозиторий магазина туристического снаряжения и товаров для кемпинга.
Django API включает каталог с поиском, модуль М1 с отзывами и модерацией,
корзину и оформление заказов. В `frontend/` предусмотрена адаптивная
витрина покупателя на React с двумя темами, корзиной и личным кабинетом.

## Быстрый старт

Требования: Git, Docker с плагином Compose.

```bash
cp .env.example .env
docker compose up -d --build
docker compose exec web python manage.py migrate
docker compose exec web python manage.py setup_groups
docker compose exec web python manage.py seed_demo
docker compose exec web python manage.py check
curl http://localhost:8000/healthz/
```

На Windows файл окружения можно создать командой `Copy-Item .env.example .env`.
Если `.env` создан на первом этапе, добавьте в него три переменные `DEMO_…_PASSWORD`
из шаблона перед запуском `seed_demo`.

Swagger UI доступен на [localhost:8000/api/docs/](http://localhost:8000/api/docs/),
Mailpit — на [localhost:8025](http://localhost:8025).
Витрина — на [localhost:5173](http://localhost:5173).
Для защищённых вызовов API получите пару токенов в `POST /api/auth/token/`
и передайте токен доступа в заголовке `Authorization: Bearer <access>`.
Локальные демо-имена пользователей — `buyer`, `manager`, `admin` и `buyer-1`…`buyer-7`.
Пароли берутся из `.env`. Демо-набор содержит 24 товара, 7 одобренных отзывов на
палатку «Альпина 2» (slug `tr-001`) и 4 отзыва в очереди модерации.

После обновления существующего проекта выполните `migrate` и `seed_demo`.
Команда заполнит каталог фотографиями из `backend/catalog/seed_assets/`,
подготовит изображения 960×720 в формате JPEG и заменит прежние демо-картинки.
Если контейнер фронтенда уже запущен, `docker compose restart frontend` установит
новые локальные шрифты из обновлённого lock-файла.

## Сценарии API

- Каталог принимает slug категории в `category`, включая её подкатегории.
  Поиск `q` учитывает русскую морфологию и частичные совпадения в названии,
  артикуле и описании. В первую очередь показываются совпадения в начале названия.
  Если результатов нет, в `suggestions` приходят варианты с похожими названиями.
- Отзывы о товаре возвращаются по 5 штук. Ссылка `next` ведёт на следующую страницу.
  Новый отзыв появляется у менеджера, а в публичном списке и рейтинге — после одобрения.
- `POST /api/cart/merge/` принимает объект с `items`, где у каждого товара указаны
  `product_id` и `quantity`. При оформлении `POST /api/orders/` сервер берёт товары
  из корзины. Курьер стоит 500 ₽ и бесплатен от 5000 ₽. Если есть опасный груз
  или суммарный вес больше 20 кг, доступен самовывоз.
- Покупатель отменяет новый заказ через `POST /api/orders/{id}/cancel/`.
  Менеджер меняет статус через `POST /api/manager/orders/{id}/status/`,
  передавая следующий статус в поле `status`. При отмене можно передать
  `reason`, причина отображается в истории заказа для персонала.
  Очередь заказов принимает фильтр `?status=...`, список товаров персонала
  принимает поисковый запрос `?q=...` и включает скрытые товары.

## Рабочее место персонала (этап 4)

После входа менеджера доступен раздел `/manager`. В нём можно обрабатывать
заказы, добавлять и редактировать товары с фотографиями, модерировать отзывы.
Список допустимых переходов заказа определяет сервер. Изменения рейтинга
после модерации отражаются на витрине через обновление кэша.

### P6 — разбиение кода

Замеры `npm run build` (Node.js 24, Vite 8.4.4) для полного функционала этапа 4:
до разбиения все маршруты импортировались статически, после — каталог и карточка
товара находятся в основном бандле, остальные страницы загружаются по маршруту.
Размеры минифицированных файлов в КБ по отчёту Vite.

| Чанк | До | После | gzip до | gzip после |
| --- | ---: | ---: | ---: | ---: |
| Основной JS | 573,72 | 531,28 | 172,91 | 165,77 |
| ManagerLayout JS | — | 2,93 | — | 1,24 |
| ManagerOrdersPage | — | 9,76 | — | 3,38 |
| ManagerProductsPage | — | 12,74 | — | 4,29 |
| ManagerReviewsPage | — | 3,38 | — | 1,54 |
| queries (персонал) | — | 0,91 | — | 0,33 |
| AuthPage | — | 2,99 | — | 1,44 |
| CartPage | — | 4,31 | — | 1,68 |
| CheckoutPage | — | 6,45 | — | 2,44 |
| OrdersPage | — | 5,79 | — | 1,98 |
| Основной CSS | 39,66 | 31,50 | 8,87 | 7,47 |
| ManagerLayout CSS | — | 8,16 | — | 2,11 |

Размер основного JS уменьшился на 7,4% (gzip — на 4,1%). Vite предупреждает,
что основной чанк превышает порог 500 КБ. Контрольная сборка исходного
этапа 3 уже использовала ленивые импорты страниц покупателя и содержала
основной JS-чанк 466,19 КБ (144,21 КБ gzip).

## Проверки

```bash
docker compose exec web ruff check .
docker compose exec web python manage.py makemigrations --check --dry-run
docker compose exec web python manage.py spectacular --validate --fail-on-warn --file /tmp/tropa-schema.yaml
docker compose exec web coverage run manage.py test --settings=config.settings.test
docker compose exec web coverage report
docker compose exec frontend npm run typecheck
docker compose exec frontend npm run lint
docker compose exec frontend npm test
docker compose exec frontend npm run build
docker compose exec \
  -e DJANGO_SETTINGS_MODULE=config.settings.prod \
  -e SECRET_KEY=replace-with-a-long-random-production-secret \
  -e ALLOWED_HOSTS=example.com \
  -e CSRF_TRUSTED_ORIGINS=https://example.com \
  web python manage.py check --deploy
```

Интеграционным тестам требуется PostgreSQL 16. Для отдельного экземпляра используйте
UTF-8 и локаль, которая распознаёт кириллицу. Роли из `DATABASE_URL` нужны право
создавать тестовую БД и доступ к расширению `pg_trgm`.

### Фронтенд без Docker

При запущенном Django на порту 8000 и Node.js 24:

```bash
cd frontend
npm ci
npm run dev
npm run typecheck
npm run lint
npm test
npm run build
npm run api:types
```

Прокси Vite принимает `VITE_PROXY_TARGET` из окружения и направляет
`/api` и `/media` к Django. При использовании Compose он обращается к сервису `web`.
Для локальных настроек можно скопировать `frontend/.env.example` в `frontend/.env`.
Типы API находятся в `src/api/schema.d.ts` и генерируются командой
`npm run api:types` из OpenAPI, доступного на порту 8000. Без работающего сервера
можно выполнить `python manage.py spectacular --file backend_schema.yml` из
`backend/`, затем `npx openapi-typescript ../backend/backend_schema.yml -o src/api/schema.d.ts`
из `frontend/` и удалить временный YAML.

## Конфиденциальность

Оплата при получении, без сбора реквизитов банковских карт. Заказ хранит имя
получателя и контактный email, телефон можно оставить пустым. Адрес хранится
для курьерской доставки. Для логинов и
секретов развёртывания используйте переменные окружения. Демо-учётные записи
предназначены для локальной разработки.

В браузере гостевая корзина и тема хранятся локально, а JWT — в
`sessionStorage` текущей вкладки. Данные форм заказа и входа не сохраняются
в постоянном хранилище браузера.


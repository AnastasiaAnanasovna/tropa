# Тропа · v2.0.1

Дипломная веб-платформа интернет-магазина туристического снаряжения и товаров
для кемпинга. Покупатели выбирают товары, оформляют заказы и оставляют отзывы.
Менеджеры обрабатывают заказы, ведут каталог и модерируют отзывы (модуль М1).
Оплата производится при получении.

## Архитектура

```mermaid
flowchart LR
    Browser["Браузер · React SPA"] -->|"HTTPS / HTTP loopback"| Nginx["Nginx · TLS и CSP"]
    Nginx -->|"SPA, шрифты, фото"| Volumes["Статика и медиа"]
    Nginx -->|"/api/, /admin/, /healthz/"| Gunicorn["Gunicorn · Django REST API"]
    Gunicorn -->|"Транзакции, FTS, pg_trgm"| PostgreSQL[("PostgreSQL 16")]
    Gunicorn -->|"collectstatic, ImageField"| Volumes
    Gunicorn -->|"Уведомления после commit"| SMTP["SMTP"]
```

- `backend/` — Django 5.2, DRF, PostgreSQL 16, Simple JWT, drf-spectacular.
- `frontend/` — React 19, TypeScript strict, Vite 8, React Router 8,
  TanStack Query v5, React Hook Form, Zod, локальные Montserrat и Manrope.
- `deploy/` — конфигурации Nginx, Dockerfile SPA, скрипт выпуска сертификата.
- `docker-compose.yml` — разработка с Mailpit, `docker-compose.prod.yml` —
  изолированный production-стек с Gunicorn и Nginx.

## Реализованные функции

| Модуль | Возможности |
| --- | --- |
| Каталог | Дерево категорий, русская морфология PostgreSQL FTS, поиск по подстроке, триграммные подсказки, фильтры и 24 локальные фотографии демо-товаров |
| Корзина и заказы | Транзакции, блокировки остатков, расчёт цены и веса на сервере, доставка и возврат товара на склад при отмене |
| М1 — отзывы | Оценки от 1 до 5, уникальный отзыв пользователя на товар, модерация, рейтинг только по одобренным отзывам, пагинация |
| Рабочее место | Очередь заказов, каталог с загрузкой фото, оптимистичная модерация, JWT и разграничение прав |
| P4 | 58 Django-тестов на PostgreSQL 16, 32 Vitest-теста с Testing Library и MSW |
| P6 | Ленивые маршруты и кэшируемые vendor-чанки |
| P10 | Светлая и тёмная темы, системные предпочтения, сохранение темы, адаптивность до 360px |

## Разработка через Docker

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

## Рабочее место персонала

После входа менеджера доступен раздел `/manager`. В нём можно обрабатывать
заказы, добавлять и редактировать товары с фотографиями, модерировать отзывы.
Список допустимых переходов заказа определяет сервер. Изменения рейтинга
после модерации отражаются на витрине через обновление кэша.

### P6 — разбиение кода

Замеры `npm run build` (Node.js 24, Vite 8.4.4) для полного функционала магазина.
На этапе 4 сравнивались статические и ленивые импорты маршрутов. В релизе
2.0.0 крупные зависимости выделены через `manualChunks` в кэшируемые файлы.
Размер каждого файла указан в КБ (минифицированный / gzip) по отчёту Vite.

| Чанк | Статические маршруты | Ленивые маршруты | Релиз 2.0.1 |
| --- | ---: | ---: | ---: |
| Основной JS | 573,72 / 172,91 | 531,28 / 165,77 | **35,83 / 11,90** |
| vendor-react | — | — | 209,66 / 65,30 |
| vendor-router | — | — | 97,08 / 31,69 |
| vendor-query | — | — | 36,85 / 10,82 |
| vendor-forms | — | — | 135,10 / 40,99 |
| Ui | — | — | 16,75 / 6,51 |
| rolldown-runtime | — | — | 0,59 / 0,35 |
| zod (общая обёртка) | — | — | 0,06 / 0,08 |
| ManagerLayout JS | — | 2,93 / 1,24 | 3,11 / 1,32 |
| ManagerOrdersPage | — | 9,76 / 3,38 | 9,92 / 3,44 |
| ManagerProductsPage | — | 12,74 / 4,29 | 12,94 / 4,38 |
| ManagerReviewsPage | — | 3,38 / 1,54 | 3,53 / 1,61 |
| queries (персонал) | — | 0,91 / 0,33 | 0,95 / 0,36 |
| AuthPage | — | 2,99 / 1,44 | 3,16 / 1,52 |
| CartPage | — | 4,31 / 1,68 | 4,41 / 1,73 |
| CheckoutPage | — | 6,45 / 2,44 | 6,60 / 2,51 |
| OrdersPage | — | 5,79 / 1,98 | 5,85 / 2,01 |
| Основной CSS | 39,66 / 8,87 | 31,50 / 7,47 | 31,50 / 7,47 |
| ManagerLayout CSS | — | 8,16 / 2,11 | 8,16 / 2,11 |

Основной JS-файл сократился на 93,8% относительно сборки со статическими
маршрутами. Общий объём JS первой загрузки релиза составляет 531,92 КБ
(167,64 КБ gzip); зависимости повторно используются из браузерного кэша.
Самый крупный чанк — 209,66 КБ, сборка 2.0.1 проходит без предупреждений Vite.
Каталог и карточка товара доступны из основного маршрута, страницы персонала,
авторизации, оформления заказа и личного кабинета загружаются отдельно.

## Локальный production (HTTP)

Требуется Docker Engine с Compose v2. Production-проект использует отдельное
имя `tropa-prod` и собственные тома. PostgreSQL и Gunicorn доступны внутри сети
контейнеров, Nginx публикует HTTP исключительно на loopback.

1. Скопируйте `.env.prod.example` в `.env.prod` (на Windows можно использовать
   `Copy-Item .env.prod.example .env.prod`).
2. Сгенерируйте отдельные случайные значения `SECRET_KEY`, `JWT_SIGNING_KEY`
   (например, `openssl rand -hex 48`) и `POSTGRES_PASSWORD`
   (`openssl rand -hex 32`). Укажите этот же пароль в `DATABASE_URL`.
   Оставьте в `ALLOWED_HOSTS` localhost и 127.0.0.1. Для локального теста
   установите `SECURE_SSL_ENABLED=false`; при необходимости измените `HTTP_PORT`.
3. Запустите сборку и контейнеры.

```bash
docker compose --env-file .env.prod -f docker-compose.prod.yml config --quiet
docker compose --env-file .env.prod -f docker-compose.prod.yml up -d --build --wait
docker compose --env-file .env.prod -f docker-compose.prod.yml ps
docker compose --env-file .env.prod -f docker-compose.prod.yml exec nginx nginx -t
curl -i http://localhost/healthz/
curl -I http://localhost/
```

Ожидаемый ответ healthcheck — `{"status":"ok","version":"2.0.1"}`.
Витрина доступна на [localhost](http://localhost/), Swagger —
[localhost/api/docs/](http://localhost/api/docs/). Для другого `HTTP_PORT`
добавьте порт к URL. Одноразовый сервис `init-volumes` настраивает владельца
томов static и media до запуска Django, включая первый запуск с пустыми томами.
Gunicorn запускается от пользователя app (uid 1000). Миграции, `collectstatic`
и настройка группы менеджеров выполняются при старте web-контейнера.

Наполните пустую production-базу 8 категориями и 24 товарами с локальными
фотографиями командой `seed_catalog`. Повторные вызовы добавляют отсутствующие
позиции и обновляют изображения по артикулам. Цены, остатки и статус публикации
существующих товаров сохраняются. Команда работает без демо-учётных записей,
групп и отзывов.

Создайте реальные учётные записи администратора и персонала с собственными
паролями. После настройки группы «Менеджеры» назначьте её сотрудникам в
`/admin/`. Товары можно редактировать через `/manager/products`.

```bash
docker compose --env-file .env.prod -f docker-compose.prod.yml exec web python manage.py seed_catalog
docker compose --env-file .env.prod -f docker-compose.prod.yml exec web python manage.py setup_groups
docker compose --env-file .env.prod -f docker-compose.prod.yml exec web python manage.py createsuperuser
docker compose --env-file .env.prod -f docker-compose.prod.yml exec web python manage.py check --settings=config.settings.prod
```

Для остановки контейнеров после проверки выполните:

```bash
docker compose --env-file .env.prod -f docker-compose.prod.yml down
```

Демонстрационные данные доступны в dev-окружении. В production `seed_demo`
отключена, реальные данные сохраняются в named volumes между перезапусками.

## Развёртывание на VPS с доменом и HTTPS

1. Подготовьте Linux VPS с Docker Engine и Compose, клонируйте репозиторий
   и переключитесь на релиз `git checkout v2.0.1`. Направьте DNS A-запись
   домена на публичный IPv4 VPS (AAAA — только при настроенном IPv6).
   Откройте TCP 80 и 443 для HTTP-01 и HTTPS, оставьте SSH для администрирования.
2. Создайте `.env.prod` из шаблона, замените секреты, настройте
   `DATABASE_URL` с хостом `db` и ограничьте права на файл (`chmod 600 .env.prod`).
   Укажите ваш настоящий домен вместо `shop.example.com`:

   ```dotenv
   DOMAIN=shop.example.com
   ALLOWED_HOSTS=shop.example.com,localhost,127.0.0.1
   CSRF_TRUSTED_ORIGINS=https://shop.example.com
   SECURE_SSL_ENABLED=true
   ```

   Для писем о заказах настройте SMTP-переменные из шаблона, включая
   `EMAIL_HOST`, `EMAIL_PORT`, `EMAIL_HOST_USER`, `EMAIL_HOST_PASSWORD`,
   `EMAIL_USE_TLS` или `EMAIL_USE_SSL` и `DEFAULT_FROM_EMAIL`.
3. Выпустите сертификат Let's Encrypt, передав домен из `.env.prod` и адрес
   для уведомлений Certbot. Скрипт сначала поднимает HTTP-01 challenge,
   затем запускает Nginx с полученным ключом и сертификатом.

   ```bash
   sh deploy/init-letsencrypt.sh shop.example.com admin@example.com
   docker compose --env-file .env.prod -f docker-compose.prod.yml --profile ssl ps
   curl -I http://shop.example.com/
   curl -fsS https://shop.example.com/healthz/
   curl -I https://shop.example.com/
   ```

   В HTTPS-профиле доступны сервисы `nginx-ssl` и `certbot`. Для ручного
   обновления запускайте указанные сервисы явно:

   ```bash
   docker compose --env-file .env.prod -f docker-compose.prod.yml --profile ssl up -d --build --wait db web nginx-ssl
   docker compose --env-file .env.prod -f docker-compose.prod.yml --profile ssl exec nginx-ssl nginx -t
   ```

4. Наполните витрину и создайте администратора с собственным паролем.
   Учётные записи менеджеров создаются через Django admin с назначением
   группы «Менеджеры».

   ```bash
   docker compose --env-file .env.prod -f docker-compose.prod.yml --profile ssl exec web python manage.py seed_catalog
   docker compose --env-file .env.prod -f docker-compose.prod.yml --profile ssl exec web python manage.py setup_groups
   docker compose --env-file .env.prod -f docker-compose.prod.yml --profile ssl exec web python manage.py createsuperuser
   ```

5. Запланируйте регулярное выполнение следующей команды через cron или
   systemd timer от пользователя, которому разрешено управлять Compose.
   Используйте рабочий каталог репозитория, чтобы найти `.env.prod`.

   ```bash
   docker compose --env-file .env.prod -f docker-compose.prod.yml --profile ssl run --rm --no-deps certbot renew --quiet &&
   docker compose --env-file .env.prod -f docker-compose.prod.yml --profile ssl exec -T nginx-ssl nginx -s reload
   ```

   Параметры выпуска и продления сертификата описаны в
   [руководстве Certbot](https://eff-certbot.readthedocs.io/en/stable/using.html).

6. После выпуска сертификата Nginx перенаправляет HTTP на HTTPS, обслуживает
   `/.well-known/acme-challenge/`, разрешает TLS 1.2/1.3 и возвращает
   `Strict-Transport-Security: max-age=31536000; includeSubDomains; preload`.
   Перед включением домена убедитесь, что его поддомены также поддерживают HTTPS.
   Для обновления сохраняйте резервные копии PostgreSQL и media до пересборки.

### Заголовки и защита прокси

- SPA использует строгую CSP с локальными скриптами, стилями, шрифтами и API,
  `img-src 'self' data: blob:` разрешает предпросмотр фотографии.
  `unsafe-eval` отключён; Zod работает в режиме `jitless`.
- Swagger UI использует sidecar-файлы и отдельный скрипт инициализации.
  Для Swagger и Django admin разрешены только необходимые inline-стили.
- Заголовки `nosniff`, `DENY`, Referrer-Policy и Permissions-Policy действуют
  также для ошибок и кэшируемых файлов.
- Nginx перезаписывает заголовки X-Forwarded-* перед проксированием. Gunicorn
  и PostgreSQL закрыты от публичного доступа. HTTPS включает secure cookies
  и HSTS на год.

## Проверки

Контроль патч-релиза 2.0.1: 58 тестов Django на PostgreSQL 16, 32 теста Vitest,
Ruff, Oxlint, TypeScript, OpenAPI с валидацией, production-сборка и проверка
`docker compose config` для HTTP и SSL. Команда `seed_catalog` проверена
также в production-настройках на отдельной базе PostgreSQL, включая повторный
запуск и отсутствие демо-учётных записей. Чистый запуск Docker на контрольном
компьютере ограничен отсутствием доступа к Docker Engine.

Контроль релиза 2.0.0: 56 тестов Django на PostgreSQL 16, 32 теста Vitest,
Ruff, Oxlint, TypeScript, OpenAPI с валидацией и production-сборка прошли.
Compose-конфигурации обоих режимов валидированы через `docker compose config`.
Конфигурации Nginx 1.27.5 (HTTP, ACME, TLS) прошли `nginx -t` с адаптацией
путей и портов для локального теста. В Chromium проверены витрина, авторизация,
загрузка фото, модерация и Swagger UI под действующей CSP. HTTPS-проверка
с временным сертификатом подтвердила редирект и HSTS. Запуск контейнеров
на контрольном компьютере ограничен отсутствием доступа к Docker Engine.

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

## Конфиденциальность и минимизация персональных данных

| Данные | Назначение и хранение |
| --- | --- |
| Имя и email получателя | Оформление заказа и уведомления о статусе, PostgreSQL |
| Телефон | Необязательный контакт при заказе |
| Адрес | Только при курьерской доставке |
| Пароль | Django сохраняет только хеш |
| Банковские карты | Оплата при получении, реквизиты отсутствуют в формах и базе |
| Тема и гостевая корзина | Локальное хранилище браузера |
| JWT | sessionStorage текущей вкладки |

Данные заказа доступны владельцу и уполномоченному персоналу. Причина
отмены менеджером хранится в его истории заказа. Публичный каталог показывает
только одобренные отзывы. Данные форм входа и заказа не сохраняются в постоянном
хранилище браузера. Сторонние трекеры, аналитика и внешние CDN отсутствуют.
В доменных журналах используются идентификаторы, а access-log записывает
метод, путь, статус и время ответа без query string, IP и тела запроса.
Секреты и ключи сертификатов находятся в переменных окружения и закрытых
томах; `.env` и `.env.prod` исключены из Git и Docker build context.


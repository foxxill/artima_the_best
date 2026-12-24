# Demo runbook (Gate 0)

Сценарий на 10–15 минут: регистрация/вход по паролю, каталог, поиск, карточка, корзина,
checkout, оплата через демо-СБП, заказ, кабинет мастера и загрузка фото.

## Текущее состояние стенда

- Postgres 18 + pgvector: контейнер `art_shop_pg`, порт `5433`;
- S3: необязателен — в `MEDIA_STORAGE=auto` без S3 включается локальный диск (`.media`);
  при желании — S3-совместимый сервер на `http://localhost:9000` (fallback `s3rver`,
  Docker-образ MinIO в этом окружении недоступен из реестров);
- API: `http://localhost:3000`;
- web: `http://localhost:5173`;
- БД: **58 товаров, 6 мастерских**; векторы — после `npm run embeddings:backfill`
  (или по мере работы воркера);
- фото демо-товаров и слоты главной — статика фронтенда `apps/web/public/design/`
  (`CREDITS.md` — происхождение и лицензии); `seed:demo` пишет в `imageUrls` абсолютные
  ссылки от `WEB_PUBLIC_URL` (по умолчанию `http://localhost:5173`), поэтому web должен
  быть запущен на том же адресе, что указан в `.env` API.

## 1. Запуск

### 1.1. Postgres

```powershell
docker start art_shop_pg
```

### 1.2. Фото: локальный диск или S3

Самый простой вариант — вообще не поднимать S3: при `MEDIA_STORAGE=auto` (по умолчанию) и
заданном `APP_PUBLIC_URL` файлы пишутся в `apps/api/.media`, загружаются через
`PUT /api/media/local-upload` и раздаются с `GET /api/media/files/*`. Ничего дополнительно
запускать не нужно.

Если нужен именно S3 — MinIO из `docker-compose.yml`:

```powershell
docker compose up -d minio
npm run media:init
```

Для MinIO в `.env` должны быть креды из compose, а не fallback-эмулятора:

```dotenv
S3_ACCESS_KEY_ID=art-shop
S3_SECRET_ACCESS_KEY=art-shop-secret
# S3_EMULATOR не нужен
```

Если Docker-реестр недоступен (ограничение конкретного окружения, не проекта), для локального
демо можно поднять S3-совместимый `s3rver` вне репозитория: в `apps/api/.env` —
`S3_EMULATOR=true`, `S3_ACCESS_KEY_ID=S3RVER`, `S3_SECRET_ACCESS_KEY=S3RVER`, остальные
`S3_*` как у MinIO. Как это сделать и почему `media:init` ругается на `PutBucketPolicy` —
см. `docs/TROUBLESHOOTING.md` («docker pull minio/minio недоступен»).

Проверка: `http://localhost:9000` отвечает `200`, а `npm run media:init` создаёт
бакет и CORS.

### 1.3. API и web

Собранный API (после `npm run api:build`):

```powershell
npm run api:start
```

В отдельном терминале:

```powershell
npm run web:dev
```

Для разработки вместо `api:start` можно запустить `npm run api:dev`.

## 2. Данные и векторы

```powershell
npm run seed:categories
npm run seed:demo
npm run embeddings:backfill
npm run embeddings:status
```

`seed:demo` идемпотентен: повторный запуск не создаёт дубликаты. В `seed:demo` 6 мастерских и
58 товаров, все они публикуются; после `embeddings:backfill` ожидаются те же числа:

```text
docs:     58
vectors:  58
DONE      58
```

Галереи товаров сид собирает из пула `apps/web/public/design/products/` (тема подбирается по
категории, см. `PRODUCT_IMAGES` в `apps/api/scripts/seed-demo.mjs`): при первом создании
файлы уходят в `POST /api/seller/products`, а у уже существующих товаров (например, после
старых запусков с `picsum.photos`) галерея обновляется через `PATCH /api/seller/products/:id`.
Сброс БД для этого не нужен — достаточно `npm run seed:demo`.

Точные значения — в выводе `npm run embeddings:status` (документы и векторы — по числу
опубликованных товаров; расхождение означает, что часть задач ещё `PENDING/RUNNING` или `FAILED`).

Если появились `PENDING/RUNNING`, подождать 10–20 секунд (воркер в процессе API).

## 3. Аккаунты

Вход — `/login`, регистрация — `/register`. Пароль всех демо-аккаунтов —
`demo-password-123` (`DEMO_PASSWORD` при `npm run seed:demo`).

| Роль | Email |
|---|---|
| Покупатель | `demo.buyer@example.com` |
| Мастер керамики | `demo.keramika@example.com` |
| Мастер текстиля | `demo.tkachestvo@example.com` |
| Мастер свечей | `demo.svechi@example.com` |
| Автор одежды и принтов | `demo.shum@example.com` |
| Автор аксессуаров и коллекционного | `demo.vtoraya@example.com` |
| Автор кастомизации и повседневности | `demo.tihie@example.com` |

Если аккаунты созданы до Gate 0 (без пароля), удалите их и повторите `npm run seed:demo`.

## 4. Маршрут показа

1. `/` — главная: hero `NOT FOR EVERYONE.`, плитки категорий с обложками, блок «Новое»
   (`NEW IN`, 5 свежих товаров), баннеры подборок и «Стать автором».
2. `/catalog` — каталог: категории, фильтр, «показать ещё». Поиск «керамика» или «плед»
   из шапки; при недоступном AI — плашка `degraded`, это штатно.
3. В каталоге: рейл `Одежда и аксессуары / Дом и работа / Кастомизация / Повседневность /
   Коллекционное`, коллекции `Лимит` / `Кастом` / `Ручная работа`, сортировка по цене.
   Проверьте бейджи `NEW`, `лимит`, `кастом`, `под заказ`, кнопку «В корзину» в плитке
   (гостя отправляет на вход) и разделы «Кастомизация»/«Повседневность» с товарами
   `tihie-veshchi`.
4. Карточка товара → «похожие» → добавить в корзину.
5. `/cart` — группировка по мастерским, количество.
6. `/checkout` — контакты и способ получения; при `PAYMENT_FAKE_MODE=manual` откроется
   демо-экран СБП `/pay/sbp/:orderId` (тестовый режим), кнопка «Я оплатил через СБП».
   Остаток резервируется на 15 минут (`PAYMENT_TTL_MINUTES`): не оплатили — заказ
   отменяется таймером, товар возвращается в продажу.
7. `/orders` → заказ, история, итог.
8. Вход мастером `demo.svechi@example.com` → `/seller`:
   - «Мои товары», остатки;
   - «Изменить» — редактирование названия/описания/вариантов;
   - «Настройки мастерской» — город, телефон, доставка;
   - создать товар и загрузить фото.
9. `/seller/orders` — заказ покупателя → «Отправить» (для самовывоза трек не нужен).
10. Покупатель → `/orders` → «Получен» (`COMPLETED`).

## 5. Проверка медиа

В кабинете мастера загрузить JPEG/PNG до 10 МБ. После загрузки:

- в ответе `complete` — `status: READY`, `width/height`, `urls.full/card/thumb`;
- URL открывается с `:9000` и отдаёт `image/webp`;
- при редактировании товара через API `imageMediaIds` первый файл становится обложкой.

## 6. Сброс и восстановление

- повторный `seed:demo` — идемпотентен;
- `embeddings:backfill` — пересчитать векторы;
- `embeddings:status` — проверить `FAILED`;
- полный сброс БД **не нужен** и опасен для демо-заказов.

## 7. Fallback и ограничения

- AI недоступен → поиск работает по FTS, `degraded: true`; рекомендации — популярное.
- S3 недоступен → при `MEDIA_STORAGE=auto` включается локальный диск (`.media`), фото
  загружаются и раздаются через API; если и локальный режим недоступен (нет `APP_PUBLIC_URL`) —
  загрузка фото не работает. Демо-галереи товаров от этого не зависят: это статика фронтенда
  `apps/web/public/design/products/`, ссылки на неё собираются от `WEB_PUBLIC_URL`, поэтому
  при другом хосте/порте web достаточно переопределить `WEB_PUBLIC_URL` и повторить `seed:demo`.
- `PAYMENT_FAKE_MODE=manual` → checkout оставляет `PENDING_PAYMENT` (резерв на 15 минут), оплата на
  `/pay/sbp/:orderId` (`PAYMENT_FAKE_UI=sbp`) или `/dev/pay/:orderId` (`dev`); после смены
  режима перезапустить API. СБП — только UI: в БД провайдер `fake`.
- В UI пока нет редактирования галереи, снятия с публикации и архива; не обещать их на демо.
- `NODE_ENV=production`, реальные платежи, refresh/CSRF/rate-limit — вне рамок Gate 0.
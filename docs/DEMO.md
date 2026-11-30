# Demo runbook (Gate 0)

Сценарий на 10–15 минут: регистрация/вход по паролю, каталог, поиск, карточка, корзина,
checkout, оплата через демо-СБП, заказ, кабинет мастера и загрузка фото.

## Текущее состояние стенда

- Postgres 18 + pgvector: контейнер `art_shop_pg`, порт `5433`;
- S3: локальный S3-совместимый сервер на `http://localhost:9000` (fallback `s3rver`,
  Docker-образ MinIO в этом окружении недоступен из реестров);
- API: `http://localhost:3000`;
- web: `http://localhost:5173`;
- БД: **58 товаров, 6 мастерских**; векторы — после `npm run embeddings:backfill`
  (или по мере работы воркера).

## 1. Запуск

### 1.1. Postgres

```powershell
docker start art_shop_pg
```

### 1.2. S3

Предпочтительный вариант — MinIO из `docker-compose.yml`:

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

Если реестр Docker недоступен (как в текущем окружении), используется локальный
`s3rver` из `%TEMP%\art-shop-s3rver`. В этом режиме в `apps/api/.env` должны быть:

```dotenv
S3_EMULATOR=true
S3_ENDPOINT=http://localhost:9000
S3_REGION=us-east-1
S3_BUCKET=art-shop
S3_ACCESS_KEY_ID=S3RVER
S3_SECRET_ACCESS_KEY=S3RVER
S3_FORCE_PATH_STYLE=true
MEDIA_PUBLIC_BASE_URL=http://localhost:9000/art-shop
```

Запуск fallback-сервера (если он не запущен):

```powershell
$dir = Join-Path $env:TEMP 'art-shop-s3rver'
Start-Process node -ArgumentList 'server.cjs' -WorkingDirectory $dir -WindowStyle Hidden
```

Папка `%TEMP%\art-shop-s3rver` создана локально для этого стенда. В новом окружении
используйте MinIO или установите `s3rver` отдельно; в репозиторий он не входит.

Проверка: `http://localhost:9000` отвечает `200`, а `npm run media:init` создаёт
бакет и CORS. В fallback-режиме сообщение про `PutBucketPolicy` — ожидаемо.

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

`seed:demo` идемпотентен: повторный запуск не создаёт дубликаты. Ожидаемые цифры:

```text
docs:     30
vectors:  30
DONE      30
```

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

1. `/` — каталог, категории, фильтр, «показать ещё».
2. Поиск «керамика» или «плед»; при недоступном AI — плашка `degraded`, это штатно.
3. Главная artima: hero «Вещи с характером», рейл `Одежда и аксессуары / Дом и работа /
   Кастомизация / Повседневность / Коллекционное`, коллекции `Лимит` / `Кастом` /
   `Ручная работа`, сортировка по цене. Проверьте бейджи `NEW`, `лимит`, `кастом`,
   `под заказ` и разделы «Кастомизация»/«Повседневность» с товарами `tihie-veshchi`.
4. Карточка товара → «похожие» → добавить в корзину.
5. `/cart` — группировка по мастерским, количество.
6. `/checkout` — контакты и способ получения; при `PAYMENT_FAKE_MODE=manual` откроется
   демо-экран СБП `/pay/sbp/:orderId` (тестовый режим), кнопка «Я оплатил через СБП».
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
- S3 недоступен → seed-товары остаются с внешними `picsum.photos`, загрузку фото не показывать.
- `PAYMENT_FAKE_MODE=manual` → checkout оставляет `PENDING_PAYMENT`, оплата на
  `/pay/sbp/:orderId` (`PAYMENT_FAKE_UI=sbp`) или `/dev/pay/:orderId` (`dev`); после смены
  режима перезапустить API. СБП — только UI: в БД провайдер `fake`.
- В UI пока нет редактирования галереи, снятия с публикации и архива; не обещать их на демо.
- `NODE_ENV=production`, реальные платежи, refresh/CSRF/rate-limit — вне рамок Gate 0.
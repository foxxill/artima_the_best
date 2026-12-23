# HTTP API (Gate 0)

Базовый путь — `/api` (переменная `API_PREFIX`). Формат — JSON, деньги — целые копейки
(`*Minor`). Cookie `access_token` (`httpOnly`, `SameSite=Lax`) обязателен для закрытых
маршрутов; фронтенд ходит на тот же origin через прокси `/api`.

## Ошибки

Единый конверт:

```json
{ "code": "VALIDATION_ERROR", "message": "…", "details": {}, "requestId": "…" }
```

`requestId` — из `x-request-id` или сгенерирован сервером. `422` — валидация (zod),
`400` — пустой поисковый запрос, `401/403` — вход/роль, `404` — ресурс не найден или
чужой, `409` — конфликт, `412` — недопустимый переход, `413` — файл больше лимита,
`503` — медиа недоступно. Полный реестр кодов — раздел «Реестр кодов ошибок» ниже.

## Аутентификация

| Метод | Путь | Описание |
|---|---|---|
| `POST` | `/api/auth/register` | `{ email, password }` → `201 { user, profile }`, ставит cookie |
| `POST` | `/api/auth/login` | `{ email, password }` → `200 { user, profile }`, ставит cookie |
| `POST` | `/api/auth/logout` | `204`, очищает cookie |
| `GET` | `/api/auth/me` | текущий аккаунт с ролями и статусом |
| `GET/PATCH` | `/api/profile` | профиль текущего аккаунта |

`register` создаёт покупателя (`BUYER`) и профиль; занятый email — `409 EMAIL_TAKEN`, пароль
короче 8 символов — `422 VALIDATION_ERROR`. `login` проверяет argon2id-хеш и отвечает
`401 INVALID_CREDENTIALS` при неверной паре. Создание мастерской перевыпускает cookie
с ролью `SELLER`. Refresh/CSRF/rate-limit появятся в Gate 2.

## Health

| Метод | Путь | Описание |
|---|---|---|
| `GET` | `/api/health` | liveness: `{ status, uptimeSeconds }` |
| `GET` | `/api/health/ready` | readiness: `SELECT 1`, `{ status, db }` |

## Каталог и поиск

| Метод | Путь | Примечание |
|---|---|---|
| `GET` | `/api/categories` | дерево категорий |
| `GET` | `/api/products` | `category`, `shop`, `tags` (CSV, ≤5, OR), `sort=new\|price_asc\|price_desc`, `minPriceMinor`, `maxPriceMinor`, `inStock`, `cursor`, `limit ≤ 48` |
| `GET` | `/api/shops/:shopSlug/products/:slug` | карточка; публичная, `OptionalAuthGuard` пишет `VIEW` |
| `GET` | `/api/products/:productId/similar` | «похожие» по сохранённому вектору, `limit ≤ 24` (6) |
| `GET` | `/api/search` | `q`, `category`, `minPriceMinor`, `maxPriceMinor`, `inStock`, `limit ≤ 48`; пустой `q` → `400` |
| `GET` | `/api/recommendations` | только для вошедшего; до 12 товаров; `degraded: true` — популярное |

Листинг — keyset-курсор по ключу сортировки. Ответ `{ items, nextCursor }`; элемент содержит
`tags`, `category { slug, name }` и `leadTimeDays` — из них витрина строит коллекции и бейджи.
`imageUrls` в листинге — `card`-URL, `imageThumbUrls` — `thumb`; карточка товара отдаёт `full`.
Элементы `/api/search`, `/api/products/:id/similar` и `/api/recommendations` берут те же
`slug`/`imageUrls`/`imageThumbUrls` из `search.ProductSearchDoc`.

- `tags=лимит,кастом` — OR-семантика, регистр не важен; неизвестный тег даёт пустую выдачу, не ошибку;
- `sort=new` — по `publishedAt`, `price_asc`/`price_desc` — по `priceFromMinor`;
- курсор версии `v2` хранит свою сортировку (`v2|sort|key|id`). Старый курсор `publishedAt|id`
  понимается как `sort=new`; курсор от другой сортировки даёт `422 INVALID_CURSOR`.

Поиск — top-N по косинусу без пагинации, ответ `{ items, degraded }`. При недоступном AI
выдача строится по FTS и помечается `degraded: true`. `score` в FTS — `ts_rank_cd`,
в векторном поиске — косинус; UI его не показывает.

## Мастерская (нужен вход)

| Метод | Путь | Роль | Примечание |
|---|---|---|---|
| `POST` | `/api/shops` | вошедший | создание; выдаёт `SELLER`, повтор → `409 SHOP_ALREADY_EXISTS` |
| `GET` | `/api/shops/me` | вошедший | `404 SHOP_NOT_FOUND` = мастерской ещё нет |
| `PATCH` | `/api/shops/me` | `SELLER` | название, город, контакты, доставка |
| `GET` | `/api/shops/:slug` | — | только `ACTIVE` и не скрытая |

## Товары продавца (роль `SELLER`)

| Метод | Путь | Примечание |
|---|---|---|
| `GET` | `/api/seller/products` | свои товары, включая черновики |
| `POST` | `/api/seller/products` | черновик с вариантами; `priceFromMinor` считается по активным |
| `PATCH` | `/api/seller/products/:id` | поля товара, галерея, полная замена `variants` |
| `POST` | `/api/seller/products/:id/publish` | идемпотентная публикация; архивный товар сначала `restore` |
| `POST` | `/api/seller/products/:id/unpublish` | `PUBLISHED → DRAFT` |
| `POST` | `/api/seller/products/:id/archive` | `DRAFT/PUBLISHED → ARCHIVED` |
| `POST` | `/api/seller/products/:id/restore` | `ARCHIVED → DRAFT` |
| `PATCH` | `/api/seller/products/:id/visibility` | `{ isHidden: boolean }`; товар остаётся в статусе |
| `PATCH` | `/api/seller/products/:id/variants/:variantId/stock` | остаток или `null` (безлимит) |

`slug` при создании **необязателен**: без него адрес строится из `title` — транслит в латиницу
(`«Плед крупной вязки»` → `pled-krupnoy-vyazki`), только `a-z0-9-`, 3–120 символов; если из
названия не выходит трёх символов, берётся `tovar`. Занятый в этой мастерской адрес получает
суффикс `-2`, `-3`, … (после 20 попыток — случайный хвост). Явно переданный `slug` валидируется
как раньше и при занятости даёт `409 PRODUCT_SLUG_TAKEN`. После создания `slug` не меняется.

Галерея: `imageMediaIds` (загруженные файлы) идут перед `imageUrls` (legacy-ссылки), всего
≤ 10 (`422 TOO_MANY_IMAGES`). Первый элемент — обложка. Правка цены/остатка не создаёт задачу
эмбеддинга; правка названия, описания, категории, материалов, тегов или названий вариантов — создаёт.

## Checkout и заказы

`POST /api/checkout` требует заголовок `Idempotency-Key`.

```json
{
  "contactName": "Иван Петров",
  "contactPhone": "+7 900 000-00-00",
  "delivery": [
    { "shopId": "…", "method": "pickup" },
    { "shopId": "…", "method": "shipping", "address": "Город, улица, дом" }
  ],
  "notes": "Пожелания"
}
```

Ответ `201`:

```json
{
  "checkoutId": "…",
  "status": "COMPLETED",
  "totalMinor": 123400,
  "orders": [
    { "id": "…", "number": "HM-2026-000001", "status": "PAID", "paymentStatus": "SUCCEEDED" }
  ]
}
```

Один checkout создаёт один заказ на мастерскую. Позиции и цены перечитываются из каталога:
`409 PRICE_CHANGED`, `409 OUT_OF_STOCK`, `409 CART_ITEM_UNAVAILABLE` блокируют оформление.
Повтор с тем же `Idempotency-Key` и телом возвращает сохранённый ответ, другое тело —
`409 IDEMPOTENCY_KEY_REUSED`.

| Метод | Путь | Доступ |
|---|---|---|
| `GET` | `/api/orders` | свои заказы |
| `GET` | `/api/orders/:id` | покупатель или владелец мастерской |
| `POST` | `/api/orders/:id/pay` | покупатель, только `PAYMENT_FAKE_MODE=manual`, `Idempotency-Key` |
| `POST` | `/api/orders/:id/complete` | покупатель, только `SHIPPED` |
| `POST` | `/api/orders/:id/cancel` | покупатель до оплаты, продавец после оплаты |
| `GET` | `/api/seller/orders` | `SELLER`, только своя мастерская |
| `GET` | `/api/seller/orders/:id` | `SELLER`, только свой заказ |
| `POST` | `/api/seller/orders/:id/ship` | `SELLER`, `PAID`; доставка требует трек |
| `POST` | `/api/seller/orders/:id/cancel` | `SELLER`, `PAID`; возвращает остаток |

Статусы: `PENDING_PAYMENT → PAID → SHIPPED → COMPLETED`; отмена — из `PENDING_PAYMENT`
(покупатель/таймер) и `PAID` (продавец). `PAYMENT_PROVIDER=fake`: `auto` подтверждает
сразу, `manual` ждёт `/pay/sbp/:orderId` (`PAYMENT_FAKE_UI=sbp`) или `/dev/pay/:orderId`
(`PAYMENT_FAKE_UI=dev`). В БД провайдер всегда `fake`.

## Медиа (нужен вход)

Двухфазная загрузка, файл не идёт через API:

1. `POST /api/media/uploads` `{ contentType, sizeBytes }` →
   `{ mediaId, uploadUrl, expiresAt, maxBytes }`;
2. `PUT <uploadUrl>` с файлом и тем же `content-type`;
3. `POST /api/media/:mediaId/complete` →
   `{ id, status: "READY", width, height, urls: { full, card, thumb } }`;
4. `DELETE /api/media/:mediaId` → `204`. Привязанный к товару файл — `409 MEDIA_IN_USE`:
   сначала уберите его из галереи.

Сервер проверяет реальный формат через `sharp`, перекодирует в webp и удаляет исходник.
Лимиты: 10 МБ, 10 фото на товар, JPEG/PNG/WebP/AVIF. Без `S3_*` — `503 MEDIA_UNAVAILABLE`.
Привязка файлов к товару хранится в `media.MediaUsage`; `media` не читает `catalog.*`.

## Реестр кодов ошибок

`VALIDATION_ERROR`, `INVALID_EMAIL`, `INVALID_CURSOR`, `INVALID_QTY`, `EMPTY_RESERVATION`,
`NO_ACTIVE_VARIANTS`, `UNAUTHORIZED`, `INVALID_TOKEN`, `ROLE_REQUIRED`, `ACCOUNT_BLOCKED`,
`EMAIL_TAKEN`, `INVALID_CREDENTIALS`,
`SHOP_NOT_FOUND`, `SHOP_NOT_ACTIVE`, `SHOP_ALREADY_EXISTS`, `SLUG_TAKEN`,
`PRODUCT_NOT_FOUND`, `PRODUCT_SLUG_TAKEN`, `VARIANT_NOT_FOUND`, `VARIANT_CONFLICT`,
`CATEGORY_NOT_FOUND`, `PROFILE_NOT_FOUND`, `ACCOUNT_NOT_FOUND`,
`OWN_SHOP_CHECKOUT`, `TOO_MANY_IMAGES`,
`CART_ITEM_NOT_FOUND`, `CART_ITEM_UNAVAILABLE`, `CART_EMPTY`,
`ORDER_NOT_FOUND`, `OUT_OF_STOCK`, `MTO_WITH_ACTIVE_RESERVATIONS`, `STOCK_BELOW_RESERVED`,
`PRICE_CHANGED`, `IDEMPOTENCY_KEY_REQUIRED`,
`IDEMPOTENCY_IN_PROGRESS`, `IDEMPOTENCY_KEY_REUSED`,
`PICKUP_UNAVAILABLE`, `DELIVERY_ADDRESS_REQUIRED`, `DELIVERY_REQUIRED`,
`DELIVERY_SHOP_MISMATCH`, `DUPLICATE_DELIVERY`, `TRACKING_REQUIRED`,
`PAYMENT_NOT_FOUND`, `PAYMENT_NOT_REQUIRED`, `CHECKOUT_PAYMENT_FAILED`,
`INVALID_STATUS_TRANSITION`, `INVALID_PAYMENT_STATUS`,
`MEDIA_NOT_FOUND`, `MEDIA_IN_USE`, `MEDIA_UNAVAILABLE`, `MEDIA_TOO_LARGE`,
`MEDIA_INVALID_IMAGE`, `MEDIA_UPLOAD_MISSING`, `MEDIA_NOT_READY`,
`EMBEDDING_DIMENSIONS_MISMATCH`, `INTERNAL_ERROR`.

Пояснения к отдельным кодам:

- `CATEGORY_NOT_FOUND` бывает `404` в фильтре листинга и `422` в теле создания товара;
- `CHECKOUT_PAYMENT_FAILED` сохранён в `IdempotencyRecord`: повтор с тем же ключом вернёт
  ошибку, а не создаст второй checkout;
- `409 EMAIL_TAKEN` — занятый email при регистрации; `401 INVALID_CREDENTIALS` — неверная
  пара email/пароль; `403 OWN_SHOP_CHECKOUT` — попытка купить у своей мастерской;
  `422 TOO_MANY_IMAGES` — больше 10 фото; `404 PAYMENT_NOT_FOUND` — платёж не найден.

## Корзина (нужен вход)

| Метод | Путь | Примечание |
|---|---|---|
| `GET` | `/api/cart` | `CartView`; пустая корзина — `200`, не `404` |
| `POST` | `/api/cart/items` | `{ variantId, qty }`, увеличивает существующую позицию |
| `PATCH` | `/api/cart/items/:itemId` | `{ qty }` — точное количество |
| `DELETE` | `/api/cart/items/:itemId` | удалить позицию |
| `DELETE` | `/api/cart` | очистить, `204` |

Корзина не резервирует остатки. Позиция скрытого/снятого товара остаётся с
`isAvailable: false`; checkout её отклонит. Снимки названия/цены/обложки — для рендера.
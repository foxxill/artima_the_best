# MVP маркетплейса handmade-товаров — срез baseline 3.0

> **Статус: исторический документ** — обоснование объёма и решений MVP. Changelog остановлен
> на 1.11 (этап 7 + аудит P0), этапы 8–13 в нём не отражены.
> **Текущее состояние:** `docs/ARCHITECTURE.md`, `docs/API.md`, `docs/DATA-MODEL.md`;
> что дальше — `docs/ROADMAP.md`.
>
> Разделы про `AUTH_MODE=dev` и `POST /api/auth/dev-login` (§3, §5, §10) сохранены как история
> решения: в Gate 0 вход заменён на `POST /auth/register` + `POST /auth/login` с argon2id,
> а СБП — это UI-режим (`PAYMENT_FAKE_UI=sbp`) той же fake-заглушки
> (см. `docs/history/dev_stages/stage9.md`).

**Версия:** 1.11 · **Статус:** заморожен · **Область:** backend (NestJS, ESM)
**Основа:** `docs/architecture/TARGET-baseline-3.0.md` (baseline 3.0). Этот файл его **не заменяет**: 3.0 остаётся целевой
архитектурой, здесь — то подмножество, которое делается сейчас, и явный список отложенного.

## 0. Зачем отдельный документ

Baseline 3.0 описывает продукт целиком: 12 этапов, 12 схем, Outbox, BullMQ, vision, поиск по фото,
отзывы, админку, реальные платежи. Для MVP это втрое больше, чем нужно, и каждая лишняя часть
требует времени до первой работающей демонстрации.

Ниже зафиксирован объём MVP. Всё, что не перечислено в §1, **не делается**, даже если описано
в 3.0. Правила baseline, которые здесь не переопределены (ESM, импорты с `.js`, деньги в копейках,
порты, репозитории как abstract class, запрет `db push`), действуют без изменений.

## 1. Объём MVP

**Цель:** работающая демонстрация маркетплейса — каталог, корзина, заказ с заглушкой оплаты,
профили, и рекомендации на векторах, посчитанных через AITunnel.

| # | Блок | Что входит | Что не входит |
|---|---|---|---|
| 1 | Каталог | категории, товары, варианты, остатки, публикация, листинг с фильтрами | модерация, рейтинг, «похожие только этого мастера» |
| 2 | Корзина | БД, добавление/изменение/удаление, проверка цен на checkout | слияние с localStorage, «сохранить на потом» |
| 3 | Заказ | checkout, разбиение по мастерским, снимки, статусы, история, отмена по таймауту | трек-номера, доставка перевозчиками, возвраты, споры |
| 4 | Оплата | `PaymentProvider` + `FakePaymentProvider` (`auto`/`manual`) | ЮKassa, выплаты, вебхуки, сверка |
| 5 | Postgres + pgvector | одна БД, `vector(1024)` (S1 дал 2048; с этапа 4 — `dimensions: 1024`) | HNSW до 5–10k товаров, гибрид RRF |
| 6 | Профили | аккаунт, профиль, мастерская, роли `BUYER`/`SELLER` | адресная книга, отпуск мастерской, аватары через S3 |
| 7 | Вход | `AUTH_MODE=dev`: вход по email без пароля, JWT в httpOnly cookie | пароли, refresh-ротация, CSRF, троттлинг |
| 8 | Векторы | порт `EmbeddingProvider`, адаптер AITunnel, фоновый пересчёт по `sourceHash` | vision, подписи фото, поиск по фото |
| 9 | Рекомендации | сигналы просмотров/корзины/заказов → вектор интересов → выдача | коллаборативная фильтрация, онлайн-обучение |
| 10 | Поиск | текстовый запрос через эмбеддинг + «похожие на товар» | FTS-гибрид, поиск по фото |
| 11 | Медиа | загрузка фото по presigned URL (S3/MinIO), `sharp` → webp `full/card/thumb`, галерея `ProductImage`, внешние ссылки как legacy | vision-подписи, векторы картинок, аватары, модерация изображений |

**Чего в MVP нет вообще:** `shipping` как домен, `reviews`, `notifications`, `admin`, Outbox,
BullMQ, Redis, метрики Prometheus, k6, деплой в РФ. `media` появился в этапе 2.3 в урезанном виде:
только `PRODUCT`, без vision и без временных загрузок (`SEARCH_QUERY`).

## 2. Отличия от baseline 3.0

| # | Baseline 3.0 | MVP | Почему |
|---|---|---|---|
| 1 | argon2, refresh с семьями, CSRF, блокировки | `AUTH_MODE=dev`, один access-JWT | нет реальных пользователей; форма токена та же, меняется только выдача |
| 2 | Outbox + BullMQ + `ProcessedEvent` + диспетчер | таблица `EmbeddingJob` + `SKIP LOCKED`, таймеры — цикл в процессе | Redis и диспетчер не нужны на одном инстансе |
| 3 | `media` + S3 + `sharp` + миниатюры | вошло в этап 2.3: presigned upload, webp `full/card/thumb`, `ProductImage`; внешние URL — legacy | мастеру нужно загружать фото, а не вставлять ссылки |
| 4 | `shipping.DeliveryMethod`, `quote` | `Shop.shippingPriceMinor`, `Shop.pickupAvailable` | тариф фиксированный, методов ровно два |
| 5 | `reviews` + `RatingAggregate` | нет | рейтинг не влияет ни на один сценарий MVP |
| 6 | vision, `ProductImageCaption`, гибрид RRF | только текстовый эмбеддинг | самая дорогая часть, к каталогу не критична |
| 7 | 12 PG-схем, `check-schema-isolation.ts` | схемы только существующих модулей (9), правило — в ревью | скрипт изоляции появится, когда появится второй владелец таблицы |
| 8 | `UserAddress`, адресная книга | адрес — снимок `Json` в заказе | MVP не хранит адреса между заказами |
| 9 | `payment-expiry`, `ship-deadline`, `auto-complete` | только `payment-expiry` | без выплат и треков остальные таймеры нечего делать |
| 10 | `PayoutStatus`, `payoutHold`, выплаты | нет | заглушка оплаты денег не двигает |
| 11 | поиск по фото, `SEARCH_QUERY`-медиа | нет | `media` есть только для `PRODUCT` |

**Что переносится без изменений:** деньги `Int` + суффикс `Minor`, `commissionRateBps`,
атомарный резерв условным `UPDATE`, `IdempotencyRecord` как единственный механизм идемпотентности,
снимки в `OrderItem`/`CartItem`, CHECK-инварианты заказа, порты `PaymentProvider`/`EmbeddingProvider`,
репозитории как abstract class, один `index.ts` на модуль.

## 3. Каркас

Берётся из baseline §4–§7 без изменений: `type: module`, `module: NodeNext`, `.js` в относительных
импортах, `verbatimModuleSyntax`, `emitDecoratorMetadata` + `useDefineForClassFields: false`,
`builder: "tsc"`, Prisma 7 с `moduleFormat = "esm"` и `prisma.config.ts`, Vitest + `unplugin-swc`,
`reflect-metadata` первой строкой entrypoint.

Версии из §4.1 baseline — **гипотеза до спайков S6/S8** (§12). Если связка Nest 12 + TS 6 не
собирается, фиксируется Nest 11 + TS 5.9, и это одна правка `package.json`, а не переделка кода.

Дерево — подмножество baseline §8.1:

```
art_shop/
├── prisma.config.ts
├── prisma/schema/{base,identity,users,shops,catalog,media,cart,orders,payments,search,platform}.prisma
├── scripts/{embeddings-backfill,embeddings-status,media-init,seed-categories,seed-demo,smoke-stage1,smoke-stage2}.mjs
├── src/
│   ├── main.ts
│   ├── app.module.ts
│   ├── generated/prisma/
│   ├── shared/
│   │   ├── kernel/          # config, logger, errors, result, money, web
│   │   ├── contracts/       # типы событий (пока почти пусто)
│   │   └── database/        # PrismaModule, PrismaService
│   └── modules/<name>/{domain,application,infrastructure,presentation,index.ts}
└── test/{e2e,integration}
```

Из проверок CI остаются: `tsc --noEmit`, ESLint 9 (flat), dependency-cruiser с правилами
`no-cross-module-internals`, `no-circular`, `domain-is-pure`, `prisma-only-in-infrastructure`,
`npm test`. Проверка схемной изоляции и grep-правила — позже.

## 4. Модули MVP

| Модуль | Таблицы | Публичный API (через `index.js`) |
|---|---|---|
| `identity` | `identity.Account`, `AccountRole` | `AuthService.verifyToken`, `getAccount` |
| `users` | `users.Profile` | `getProfile`, `updateProfile` |
| `media` | `media.MediaAsset`, `MediaDerivative`, `MediaUsage` | `createUploadIntent`, `completeUpload`, `getPublicUrls`, `assertAttachable`, `syncProductMedia`, `delete`, `MediaCleanupWorker` |
| `shops` | `shops.Shop` | `getShopBySlug`, `getMyShop`, `upsertShop`, `getShopsByIds` |
| `catalog` | `catalog.*` | `listProducts`, `getProduct`, `getSellableVariants`, `reserve`, `commit`, `release` |
| `cart` | `cart.*` | `getCart`, `addItem`, `updateQty`, `removeItem`, `clear` |
| `orders` | `orders.*` | `checkout`, `getOrder`, `listMyOrders`, `listShopOrders`, `ship`, `complete`, `cancel` |
| `payments` | `payments.*` | реализует `PaymentProvider` из `orders` |
| `search` | `search.*` | `searchProducts`, `getSimilar`, `getRecommendations`, `recordInteraction`, `SearchProjection.apply`, `EmbeddingWorker` |
| `platform` | `platform.PlatformSetting`, `IdempotencyRecord` | `getCommissionRateBps`, `withIdempotency` |

Сверка с реализацией (этап 2.2): `shops.upsertShop` разделён на `createShop` (создание + роль
`SELLER` + перевыпуск cookie, повтор → `409 SHOP_ALREADY_EXISTS`) и `updateMyShop` (`PATCH`);
в `shops` добавлен `listActiveShopIds()` — id витринных мастерских, чтобы `catalog` не джойнил
`shops."Shop"`; в `catalog` добавлен `listCategories` под `GET /api/categories`.

Правила baseline §8.3 действуют: модуль пишет только в свои таблицы; чужие данные — синхронный
запрос к публичному сервису или своя проекция. Межмодульные ссылки — строковый id без `@relation`.

С этапа 12 `search` self-contained: `catalog` отдаёт `ProductSearchSnapshot` через публичный
`SearchProjection.apply`, `search` хранит `ProductSearchDoc`, `SearchCategory` и
`UserProductSignal`, а runtime-SQL не читает `catalog.*`, `cart.*` или `orders.*`. Документ и
вектор считаются из собственной проекции; `sourceVersion` защищает от перезаписи свежего снимка.
`catalog`/`cart`/`orders` вызывают публичные порты после commit. `MediaUsage` (этап 11) так же
сделал `media` владельцем привязки файлов. Проверка границы — `search-schema-isolation.spec.ts`
и depcruise.

## 5. Вход-заглушка

**Эндпоинты.**

| Метод | Путь | Что делает |
|---|---|---|
| `POST` | `/api/auth/dev-login` | по `{ email }` находит или создаёт аккаунт, ставит cookie, возвращает профиль |
| `POST` | `/api/auth/logout` | чистит cookie |
| `GET` | `/api/auth/me` | текущий аккаунт с ролями |
| `GET`, `PATCH` | `/api/profile` | профиль текущего аккаунта; путь в документе не был задан — принят этот |

**Токен.** Один access-JWT, `HS256`, TTL из `AUTH_ACCESS_TTL` (по умолчанию `7d`), payload
`{ sub, email, roles }`. Хранится в httpOnly cookie `access_token`, `SameSite=Lax`, `Secure`
при `NODE_ENV=production`. Никакого refresh, никакой таблицы сессий.

**Правила.**

- `AUTH_MODE` — `dev` (единственное значение в MVP). Схема конфига содержит только `dev`,
  чтобы добавление `password` позже было явным изменением.
- `NODE_ENV=production` + `AUTH_MODE=dev` → **отказ старта** (`DEV_AUTH_FORBIDDEN_IN_PRODUCTION`),
  по тому же принципу, что запрет `PAYMENT_PROVIDER=fake` в baseline §10.3.
- Cookie выставляется только на `COOKIE_DOMAIN`; CORS — `credentials: true` и явный список
  `CORS_ORIGINS`, иначе браузер молча не отправит cookie.
- `AuthGuard` читает cookie, проверяет подпись и кладёт `{ userId, roles }` в `request`.
  `RolesGuard` — по тем же правилам, что в baseline; роли лежат в `AccountRole`.
  Оба гарда живут в `shared/kernel/web/auth` (baseline §11.2) и работают через порт
  `AccessTokenVerifier`, реализация которого — в `identity`. Иначе `identity` (создаёт профиль
  через `users`) и `users` (нужен гард) образуют цикл модулей. Статус аккаунта проверка
  перечитывает из БД: `BLOCKED` не должен работать до истечения токена.
- После `POST /api/shops` cookie перевыпускается: роль `SELLER` появляется в `AccountRole`,
  а `RolesGuard` читает роли из токена, поэтому старый cookie уже не подходит.
- При первом входе создаётся `Profile` с `displayName = email.split('@')[0]`; мастерская
  создаётся отдельным вызовом (`POST /api/shops`), при этом выдаётся роль `SELLER`.
  Профиль создаётся идемпотентно (`upsert`), поэтому сбой между двумя модулями лечится
  повторным входом.

**Что заменить при переходе на настоящий вход:** `dev-login` удаляется, добавляются
`register`/`login`/`refresh`, `Account.passwordHash`, `RefreshSession`, `Argon2PasswordHasher`,
CSRF. `AuthGuard`, `RolesGuard`, форма JWT и cookie остаются те же — меняется только выдача
токена. Это и есть причина, по которой заглушка делается через настоящий guard, а не через
`if (dev)` в контроллерах.

## 6. Схема данных

Модели, отсутствующие в этом разделе, в MVP не создаются. Всё, что описано, следует конвенциям
baseline §16.1: `uuid(7)`, `createdAt`/`updatedAt`, деньги `Int …Minor`, межмодульные ссылки —
`String` с индексом и без `@relation`.

### 6.1. identity

```prisma
enum AccountStatus { ACTIVE BLOCKED DELETED @@schema("identity") }
enum Role          { BUYER SELLER ADMIN     @@schema("identity") }

model Account {
  id          String        @id @default(uuid(7))
  email       String        @unique
  status      AccountStatus @default(ACTIVE)
  lastLoginAt DateTime?
  createdAt   DateTime      @default(now())
  updatedAt   DateTime      @updatedAt

  roles AccountRole[]

  @@index([status])
  @@schema("identity")
}

model AccountRole {
  accountId String
  role      Role
  grantedAt DateTime @default(now())
  account   Account  @relation(fields: [accountId], references: [id], onDelete: Cascade)

  @@id([accountId, role])
  @@schema("identity")
}
```

`passwordHash` нет намеренно: колонка появится вместе с настоящим входом, а не как пустое поле.

### 6.2. users, shops

```prisma
model Profile {
  id          String   @id @default(uuid(7))
  accountId   String   @unique
  displayName String?
  phone       String?
  avatarUrl   String?
  createdAt   DateTime @default(now())
  updatedAt   DateTime @updatedAt

  @@schema("users")
}

enum ShopStatus { DRAFT ACTIVE SUSPENDED CLOSED @@schema("shops") }

model Shop {
  id                 String     @id @default(uuid(7))
  ownerUserId        String     @unique
  slug               String     @unique
  name               String
  description        String?
  city               String?
  logoUrl            String?
  status             ShopStatus @default(ACTIVE)
  isHidden           Boolean    @default(false)
  shippingPriceMinor Int        @default(0)
  pickupAvailable    Boolean    @default(true)
  createdAt          DateTime   @default(now())
  updatedAt          DateTime   @updatedAt

  @@index([status, isHidden])
  @@schema("shops")
}
```

`shippingPriceMinor` и `pickupAvailable` заменяют весь домен `shipping`: два способа получения,
фиксированный тариф, бесплатной доставки от суммы нет. `Shop` при создании сразу `ACTIVE` —
премодерации в MVP нет.

### 6.2.1. media и галерея товара (этап 2.3)

```prisma
enum MediaStatus  { PENDING UPLOADED READY FAILED DELETED @@schema("media") }
enum MediaPurpose { PRODUCT                                 @@schema("media") }

model MediaAsset {
  id             String       @id @default(uuid(7))
  ownerUserId    String
  purpose        MediaPurpose @default(PRODUCT)
  bucket         String
  storageKey     String       @unique
  mimeType       String
  sizeBytes      Int
  width          Int?
  height         Int?
  checksumSha256 String?
  status         MediaStatus  @default(PENDING)
  createdAt      DateTime     @default(now())
  updatedAt      DateTime     @updatedAt

  derivatives MediaDerivative[]

  @@index([ownerUserId, purpose])
  @@index([status, createdAt])
  @@schema("media")
}

model MediaDerivative {
  id         String     @id @default(uuid(7))
  mediaId    String
  kind       String     // full | card | thumb
  storageKey String     @unique
  width      Int
  height     Int
  sizeBytes  Int
  createdAt  DateTime   @default(now())
  media      MediaAsset @relation(fields: [mediaId], references: [id], onDelete: Cascade)

  @@unique([mediaId, kind])
  @@schema("media")
}

model ProductImage {
  id          String   @id @default(uuid(7))
  productId   String
  mediaId     String?  // межмодульная ссылка без @relation
  externalUrl String?  // legacy: внешняя ссылка
  position    Int      @default(0)
  isCover     Boolean  @default(false)
  alt         String?
  createdAt   DateTime @default(now())
  product     Product  @relation(fields: [productId], references: [id], onDelete: Cascade)

  @@index([productId, position])
  @@index([mediaId])
  @@schema("catalog")
}
```

- Загрузка двухфазная: `POST /api/media/uploads` → presigned `PUT` прямо в S3 → `POST /api/media/:id/complete`;
  удаление непривязанного файла — `DELETE /api/media/:id`.
- Формат определяется по содержимому через `sharp` (заголовку клиента не верим), фото перекодируется
  в webp: `full` ≤ 2000 px, `card` 800, `thumb` 320. Исходник после `READY` удаляется — EXIF и
  полиглоты не раздаются.
- `Product.imageUrls` остаётся **проекцией** итоговых URL (листинг не джойнит `media`), источник
  истины — `ProductImage`. CHECK требует ровно один из `mediaId`/`externalUrl`, обложка одна
  на товар (частичный уникальный индекс).
- Внешние ссылки сохранены как legacy: `seed-demo`, существующие товары и e2e продолжают работать;
  сервер по ним не ходит, их грузит браузер.
- `media` не читает `catalog`: связь хранит потребитель (`ProductImage.mediaId`), URL `catalog`
  получает через `getPublicUrls` (§4).

### 6.3. catalog

```prisma
enum ProductStatus       { DRAFT PUBLISHED ARCHIVED          @@schema("catalog") }
enum ReservationStatus   { ACTIVE COMMITTED RELEASED EXPIRED @@schema("catalog") }
enum StockMovementReason { ORDER_PAID ORDER_CANCELLED MANUAL_ADJUSTMENT @@schema("catalog") }

model Category {
  id        String     @id @default(uuid(7))
  parentId  String?
  slug      String     @unique
  name      String
  path      String
  depth     Int        @default(0)
  position  Int        @default(0)
  createdAt DateTime   @default(now())
  updatedAt DateTime   @updatedAt
  parent    Category?  @relation("CategoryTree", fields: [parentId], references: [id], onDelete: Restrict)
  children  Category[] @relation("CategoryTree")
  products  Product[]

  @@index([parentId, position])
  @@schema("catalog")
}

model Product {
  id             String        @id @default(uuid(7))
  shopId         String
  categoryId     String
  slug           String
  title          String
  description    String
  materials      String[]
  tags           String[]
  imageUrls      String[]
  status         ProductStatus @default(DRAFT)
  isHidden       Boolean       @default(false)
  publishedAt    DateTime?
  priceFromMinor Int
  leadTimeDays   Int?
  salesCount     Int           @default(0)
  createdAt      DateTime      @default(now())
  updatedAt      DateTime      @updatedAt
  category       Category      @relation(fields: [categoryId], references: [id], onDelete: Restrict)
  variants       ProductVariant[]

  @@unique([shopId, slug])
  @@index([categoryId, status, publishedAt])
  @@index([shopId, status])
  @@schema("catalog")
}

model ProductVariant {
  id           String   @id @default(uuid(7))
  productId    String
  title        String
  attributes   Json     @default("{}")
  priceMinor   Int
  stockQty     Int?                    // null = безлимит (MADE_TO_ORDER)
  reservedQty  Int      @default(0)
  version      Int      @default(1)
  isDefault    Boolean  @default(false)
  isActive     Boolean  @default(true)
  leadTimeDays Int?
  createdAt    DateTime @default(now())
  updatedAt    DateTime @updatedAt
  product      Product  @relation(fields: [productId], references: [id], onDelete: Cascade)
  reservations StockReservation[]
  movements    StockMovement[]

  @@unique([productId, title])
  @@index([productId, isActive])
  @@schema("catalog")
}

model StockReservation {
  id          String            @id @default(uuid(7))
  variantId   String
  orderId     String
  orderItemId String
  qty         Int
  status      ReservationStatus @default(ACTIVE)
  expiresAt   DateTime
  createdAt   DateTime          @default(now())
  committedAt DateTime?
  releasedAt  DateTime?
  variant     ProductVariant    @relation(fields: [variantId], references: [id], onDelete: Restrict)

  @@index([variantId, status])
  @@index([orderId])
  @@index([status, expiresAt])
  @@schema("catalog")
}

model StockMovement {
  id        String              @id @default(uuid(7))
  variantId String
  delta     Int
  reason    StockMovementReason
  orderId   String?
  note      String?
  createdAt DateTime            @default(now())
  variant   ProductVariant      @relation(fields: [variantId], references: [id], onDelete: Restrict)

  @@index([variantId, createdAt])
  @@schema("catalog")
}
```

`ProductImage` (этап 2.3) — источник истины галереи: порядок, обложка и миниатюры.
`Product.imageUrls` остаётся проекцией итоговых URL для листинга; первый элемент — обложка.

`Category.path` — материализованный путь со слэшами по краям (`/dom/tekstil/pledy/`):
фильтр по поддереву — один `LIKE '/dom/%'`, без рекурсивных CTE. `priceFromMinor`
не приходит из формы: это минимум по активным вариантам, поэтому цена в листинге всегда
совпадает с тем, что можно купить.

### 6.4. cart, orders

`Cart`/`CartItem` — как в baseline §16.8, с одной заменой: `coverMediaIdSnapshot` → `coverUrlSnapshot`.
Межмодульных FK нет: `productId`/`variantId`/`shopId` — просто строковые id (правило §4).

```prisma
model Cart {
  id        String     @id @default(uuid(7))
  userId    String     @unique
  currency  String     @default("RUB")
  createdAt DateTime   @default(now())
  updatedAt DateTime   @updatedAt
  items     CartItem[]

  @@schema("cart")
}

model CartItem {
  id                   String   @id @default(uuid(7))
  cartId               String
  productId            String
  variantId            String
  shopId               String
  qty                  Int
  titleSnapshot        String
  variantTitleSnapshot String
  priceMinorSnapshot   Int
  coverUrlSnapshot     String?
  isAvailable          Boolean  @default(true)
  createdAt            DateTime @default(now())
  updatedAt            DateTime @updatedAt
  cart                 Cart     @relation(fields: [cartId], references: [id], onDelete: Cascade)

  @@unique([cartId, variantId])
  @@index([shopId])
  @@schema("cart")
}
```

`Checkout`, `Order`, `OrderItem`, `OrderStatusHistory` — как в §16.9, без полей выплат:
у `Order` нет `payoutStatus`, `payoutHold`, `payoutHoldReason`, `shipDeadlineAt`, `autoCompleteAt`.
Остальные поля, включая `commissionRateBps`, `platformFeeMinor`, `sellerPayoutMinor`,
`isPickupSnapshot`, `buyerContacts`, `sellerContacts`, остаются: комиссия считается в момент
оплаты, и её снимок должен быть в заказе с первого дня.

```prisma
enum OrderStatus    { PENDING_PAYMENT PAID SHIPPED COMPLETED CANCELLED REFUNDED @@schema("orders") }
enum CheckoutStatus { PENDING COMPLETED FAILED                                 @@schema("orders") }
enum ActorType      { BUYER SELLER ADMIN SYSTEM                                @@schema("orders") }
```

`REFUNDED` в MVP не достигается (возвратов нет), но остаётся в enum: иначе переход к реальному
провайдеру потребует миграции типа, а не только кода.

### 6.5. payments

```prisma
enum PaymentDealStatus { ACTIVE CLOSED CANCELLED                            @@schema("payments") }
enum PaymentStatus     { CREATED REQUIRES_ACTION SUCCEEDED FAILED CANCELLED @@schema("payments") }

model PaymentDeal {
  id             String            @id @default(uuid(7))
  orderId        String            @unique
  provider       String
  providerDealId String?
  amountMinor    Int
  feeMinor       Int
  status         PaymentDealStatus @default(ACTIVE)
  expiresAt      DateTime?
  createdAt      DateTime          @default(now())
  updatedAt      DateTime          @updatedAt
  payments       Payment[]

  @@index([status, expiresAt])
  @@schema("payments")
}

model Payment {
  id                String        @id @default(uuid(7))
  dealId            String
  orderId           String
  provider          String
  providerPaymentId String?       @unique
  amountMinor       Int
  platformFeeMinor  Int
  sellerPayoutMinor Int
  status            PaymentStatus @default(CREATED)
  confirmationUrl   String?
  paidAt            DateTime?
  createdAt         DateTime      @default(now())
  updatedAt         DateTime      @updatedAt
  deal              PaymentDeal   @relation(fields: [dealId], references: [id], onDelete: Restrict)

  @@index([orderId])
  @@index([status, createdAt])
  @@schema("payments")
}
```

Сделка и платёж остаются в MVP, хотя денег нет: заглушка проходит **тот же путь**, что ЮKassa
(baseline решение №29). Это то, что позволяет на этапе 8 заменить адаптер, а не переписывать заказы.

### 6.6. search

```prisma
enum EmbeddingJobStatus { PENDING RUNNING DONE FAILED @@schema("search") }
enum InteractionKind    { VIEW CART ORDER              @@schema("search") }

model ProductSearchDoc {
  productId      String    @id
  shopId         String
  categoryPath   String
  title          String
  document       String
  priceFromMinor Int
  inStock        Boolean
  isPublished    Boolean   @default(true)
  isHidden       Boolean   @default(false)
  sourceHash     String
  publishedAt    DateTime?
  updatedAt      DateTime  @updatedAt

  @@index([isPublished, isHidden])
  @@index([shopId])
  @@schema("search")
}

model ProductEmbedding {
  productId  String
  model      String
  sourceHash String
  embedding  Unsupported("vector(1024)")?
  updatedAt  DateTime @updatedAt

  @@id([productId, model])
  @@index([sourceHash])
  @@schema("search")
}

model EmbeddingJob {
  id        String             @id @default(uuid(7))
  dedupeKey String             @unique       // text:{productId}
  productId String
  status    EmbeddingJobStatus @default(PENDING)
  attempts  Int                @default(0)
  runAfter  DateTime           @default(now())
  lastError String?
  createdAt DateTime           @default(now())
  updatedAt DateTime           @updatedAt

  @@index([status, runAfter])
  @@schema("search")
}

model UserInteraction {
  id        String          @id @default(uuid(7))
  userId    String
  productId String
  kind      InteractionKind
  createdAt DateTime        @default(now())

  @@index([userId, createdAt])
  @@index([productId, kind, createdAt])
  @@schema("search")
}
```

Отличия от baseline §16.12:

- нет `ProductImageCaption`, `EmbeddingJobKind` и `mediaId` — vision в MVP нет;
- `tsv`-колонки нет: полнотекстовый запрос идёт по индексу на выражении
  `to_tsvector('russian', document)` и только как деградация при недоступном AI (§7.7);
- `UserInteraction` — новое: без сигналов персональных рекомендаций не бывает;
- `sourceHash` продублирован в `ProductSearchDoc`: он отвечает на вопрос «документ изменился?»,
  не открывая таблицу векторов.

`Unsupported("vector(1024)")` фиксирует размерность в схеме. S1 показал, что модель отдаёт 2048,
но `embed-5-fast` принимает `dimensions`; с этапа 4 используется 1024 — вдвое меньше места и
`sourceHash` (`model:dimensions\n…`) автоматически инвалидирует векторы. Смена модели или
размерности — это `ALTER TABLE … TYPE vector(N)` с удалением старых векторов и полный пересчёт.

Сверка с реализацией (этап 3): в миграции `search_embeddings` созданы `ProductSearchDoc`,
`ProductEmbedding`, `EmbeddingJob` и enum `EmbeddingJobStatus`. `UserInteraction` и
`InteractionKind` добавлены на этапе 7 миграцией `20261125194224_recommendations` вместе с
сигналами рекомендаций. Вектор пишется сырым SQL с приведением `$1::vector` (Prisma не принимает
`vector` в параметрах), а размерность колонки сверяется с `EMBEDDING_DIMENSIONS` на старте через
`atttypmod`.

### 6.7. platform

```prisma
model PlatformSetting {
  key       String   @id
  value     Json
  updatedAt DateTime @updatedAt

  @@schema("platform")
}

model IdempotencyRecord {
  id          String   @id @default(uuid(7))
  scope       String
  key         String
  requestHash String
  response    Json
  statusCode  Int
  expiresAt   DateTime
  createdAt   DateTime @default(now())

  @@unique([scope, key])
  @@index([expiresAt])
  @@schema("platform")
}
```

`PlatformSetting` реализован на этапе 4 (`similar_threshold`), `IdempotencyRecord` — этап 6.
`OutboxEvent` и `ProcessedEvent` в MVP не создаются — §7.1 объясняет, чем они заменены.

## 7. Векторы: пересчёт, поиск, рекомендации

### 7.1. Фоновая обработка без Outbox и BullMQ

Полный Outbox + BullMQ (baseline §9.1) решает задачу доставки событий между процессами. В MVP
процесс один, а единственный потребитель события — пересчёт эмбеддинга. Поэтому событие
материализуется сразу в задачу:

```
catalog.publishProduct() ─┐
catalog.updateProduct()  ─┼─ в одной транзакции с записью товара:
                          │   EmbeddingJob.upsert({ dedupeKey: `text:${productId}`,
                          │                         status: PENDING, runAfter: now() })
                          └─► воркер (цикл в процессе API)
```

- `dedupeKey` уникален: десять правок товара подряд дают одну задачу, а не десять.
- Запись задачи **в той же транзакции**, что и товар: правило baseline T16 сохраняется, просто
  вместо `OutboxEvent` — `EmbeddingJob`.
- Если задача в `RUNNING` и товар изменился, `upsert` возвращает её в `PENDING`: воркер доработает
  и увидит новый `sourceHash`.
- Идемпотентность двойная: уникальный `dedupeKey` и сравнение `sourceHash` перед вызовом модели.

Таймеры заказов (просрочка оплаты) — тоже не очередь, а один цикл раз в минуту (§8.4).

### 7.2. Документ и `sourceHash`

Документ собирается **чистой функцией** в `search/domain` из снимка товара — без обращений к БД:

```
Плед из шерсти мериноса.
Категория: Дом и интерьер / Текстиль / Пледы.
Материалы: шерсть, акрил.
Теги: уют, скандинавский стиль.
Описание: <description>
Варианты: Серый 130x170; Бежевый 130x170.
```

```ts
// src/modules/search/domain/build-document.ts
export interface DocumentSource {
  title: string;
  categoryPath: string;
  materials: string[];
  tags: string[];
  description: string;
  variants: { title: string; attributes: Record<string, string> }[];
}

export function buildDocument(src: DocumentSource): string { /* … */ }

export function hashDocument(document: string, model: string, dimensions: number): string {
  return createHash('sha256').update(`${model}:${dimensions}\n${document}`).digest('hex');
}
```

`model` и `dimensions` входят в хеш: смена модели или размерности инвалидирует все векторы
автоматически, без отдельной миграции флага. Цена, остаток и картинки в документ **не входят** — правка цены не должна стоить денег
(правило baseline §15.2).

### 7.3. Воркер

Отдельный Nest-провайдер `EmbeddingWorker`, запускается в `onModuleInit`, останавливается по
`SIGTERM`. Флаг `EMBEDDING_WORKER_ENABLED` (по умолчанию `true`) выключает его на лишних
инстансах API.

Захват задач — один стейтмент, без явной транзакции и без потери задач при падении:

```sql
UPDATE "search"."EmbeddingJob"
   SET "status" = 'RUNNING', "attempts" = "attempts" + 1, "updatedAt" = now()
 WHERE "id" IN (
   SELECT "id" FROM "search"."EmbeddingJob"
    WHERE "status" = 'PENDING' AND "runAfter" <= now()
    ORDER BY "runAfter"
    LIMIT $1
    FOR UPDATE SKIP LOCKED
 )
RETURNING "id", "productId", "attempts";
```

`SKIP LOCKED` даёт безопасную параллельность, если воркеров станет несколько, — без Redis.

Обработка одной задачи:

1. прочитать товар и категорию, собрать документ, посчитать `sourceHash`;
2. если `ProductSearchDoc.sourceHash` совпал — задача закрывается `DONE`, модель не вызывается;
3. иначе `EmbeddingProvider.embed([document])` → один вызов AITunnel;
4. в одной транзакции: `upsert ProductSearchDoc` (документ, `sourceHash`, `inStock`, `isPublished`)
   и `upsert ProductEmbedding` (вектор, модель, `sourceHash`);
5. `status = DONE`.

Ошибка: `attempts < 5` → `status = PENDING`, `runAfter = now() + 30s * 2^attempts`;
иначе `FAILED` и строка в логе уровня `error`. Повторный `upsert` задачи после правки товара
сбрасывает `attempts` — «залипшая» задача не блокирует товар навсегда.

Цикл: интервал 2 секунды, пачка до 5 задач, `concurrency = 1` (rate limit провайдера важнее
скорости). Backfill — `scripts/backfill-embeddings.ts`: ставит задачи всем опубликованным товарам
без актуального `sourceHash`, пачками по 100.

### 7.3.1. Проекция без вызова модели

`ProductSearchDoc` содержит не только документ, но и поля карточки (`slug`, `imageCardUrls`,
`imageThumbUrls`, `salesCount`), цену, наличие, видимость и source-поля для пересчёта. Владелец
данных — `catalog` — после commit отдаёт полный снимок через публичный порт:

```ts
await search.apply(snapshot, { requestEmbedding: docChanged });
```

`SearchProjection.apply` сам считает `document`, пишет `ProductSearchDoc` (включая
`sourceVersion`) и при необходимости ставит `EmbeddingJob` в транзакции только внутри `search`.
Цена, остаток, публикация и скрытие модель не вызывают. Stock-команды обновляют проекцию
post-commit вызовом `CatalogService.refreshSearch(productIds)`; `orders` не передаёт свой `tx`
в `search`.

`EmbeddingWorker` читает источник из `ProductSearchDoc`, сравнивает `ProductEmbedding.sourceHash`
и пишет документ/вектор только если `sourceVersion` не изменился. Так `search` не читает
`catalog.*` даже в воркере.

### 7.4. Порт и адаптер

```ts
// src/modules/search/domain/ports/embedding-provider.port.ts
export interface EmbeddingProvider {
  readonly model: string;
  readonly dimensions: number;
  embed(texts: string[]): Promise<number[][]>;
}
```

```ts
// src/modules/search/infrastructure/adapters/ai-tunnel-embedding.provider.ts
@Injectable()
export class AiTunnelEmbeddingProvider implements EmbeddingProvider {
  constructor(private readonly config: AppConfig) {}

  get model(): string { return this.config.EMBEDDING_MODEL; }
  get dimensions(): number { return this.config.EMBEDDING_DIMENSIONS; }

  async embed(texts: string[]): Promise<number[][]> {
    const res = await fetch(`${this.config.AI_BASE_URL}/embeddings`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${this.config.AI_API_KEY}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ model: this.model, input: texts, dimensions: this.dimensions }),
      signal: AbortSignal.timeout(30_000),
    });
    // проверка res.ok, парсинг data[].embedding, проверка длины === dimensions
  }
}
```

Правила: SDK не подключается (OpenAI-совместимый HTTP + `fetch` из Node 24); любая ошибка сети,
таймаут и несовпадение размерности — это исключение, а не «вектор из нулей»; тесты используют
`FakeEmbeddingProvider` с детерминированными векторами (`hash(text) → псевдослучайный вектор`,
нормированный), чтобы интеграционные тесты не ходили в сеть.

### 7.5. Поиск и «похожие»

Текстовый запрос: эмбеддинг строки запроса (тот же провайдер, та же модель) и точный перебор
по косинусу. До 5–10k товаров HNSW не нужен (baseline §15.6): `seq scan` на таком объёме —
десятки миллисекунд, а индекс только снижает recall. Таймаут эмбеддинга запроса — 5 с: поиск
не должен ждать столько же, сколько воркер.

```sql
SELECT d."productId", d."title", d."priceFromMinor", d."shopId",
       p."slug", p."imageUrls", d."publishedAt",
       1 - (e."embedding" <=> $1::vector) AS "score"
  FROM "search"."ProductSearchDoc" d
  JOIN "search"."ProductEmbedding" e
    ON e."productId" = d."productId" AND e."model" = $2
  JOIN "catalog"."Product" p ON p."id" = d."productId"
  JOIN "catalog"."Category" c ON c."id" = p."categoryId"
 WHERE d."isPublished" AND NOT d."isHidden"
   AND d."shopId" IN (…)                       -- id витринных мастерских из `shops`
   AND ($3::boolean OR d."inStock")            -- false = без фильтра
   AND ($4::text IS NULL OR c."path" LIKE $4 || '%')
   AND ($5::int IS NULL OR d."priceFromMinor" >= $5)
   AND ($6::int IS NULL OR d."priceFromMinor" <= $6)
 ORDER BY e."embedding" <=> $1::vector,
          d."publishedAt" DESC NULLS LAST, d."productId"
 LIMIT $7;
```

Категория фильтруется JOIN-ом к `catalog.Category` по slug-path, а не по `d."categoryPath"`:
в документе путь — человекочитаемые названия (они нужны эмбеддингу), в каталоге — slug-и.
Slug и картинки в `ProductSearchDoc` не дублируются: они читаются из `catalog.Product`, поэтому
правка картинок не требует пересчёта документа. `shopIds` приходят из
`ShopsService.listActiveShopIds()`; скрытая мастерская отсекается до выдачи, а `search` не читает
`shops."Shop"` (§4).

«Похожие на товар» — готовый вектор без вызова модели:

```sql
WITH src AS (
  SELECT "embedding" FROM "search"."ProductEmbedding"
   WHERE "productId" = $1 AND "model" = $2
)
SELECT d."productId", d."title", d."priceFromMinor", d."shopId",
       p."slug", p."imageUrls", d."publishedAt",
       1 - (e."embedding" <=> src."embedding") AS "score"
  FROM "search"."ProductEmbedding" e
  JOIN "search"."ProductSearchDoc" d ON d."productId" = e."productId"
  JOIN "catalog"."Product" p ON p."id" = d."productId"
  CROSS JOIN src
 WHERE e."model" = $2
   AND e."productId" <> $1
   AND d."isPublished" AND NOT d."isHidden" AND d."inStock"
   AND (1 - (e."embedding" <=> src."embedding")) >= $3::float8
 ORDER BY e."embedding" <=> src."embedding"
 LIMIT $4;
```

Порог 0.75 — стартовая гипотеза; живой прогон на 9 демо-товарах её опроверг: пары одного типа
дают 0.6–0.77, разнотипные — 0.2–0.5. Seed снижен до `0.55` отдельной миграцией; значение читается
из `PlatformSetting` (`similar_threshold`) с зажимом в `[0, 1]`, отсутствие или мусор в JSON даёт
fallback `0.55`. Меняется без релиза.

При недоступном AI (ошибка, таймаут, неверная размерность) выполняется FTS-запрос:

```sql
SELECT …, ts_rank_cd(to_tsvector('russian', d."document"), q) AS "score"
  FROM "search"."ProductSearchDoc" d
  JOIN "catalog"."Product" p ON p."id" = d."productId"
  JOIN "catalog"."Category" c ON c."id" = p."categoryId"
  CROSS JOIN plainto_tsquery('russian', $1) AS q
 WHERE … AND to_tsvector('russian', d."document") @@ q
 ORDER BY "score" DESC, d."publishedAt" DESC NULLS LAST, d."productId"
 LIMIT $2;
```

Индекс `ProductSearchDoc_document_fts_idx` — GIN на выражении
`to_tsvector('russian', "document")`; запрос обязан повторять его символ-в-символ. `score` в этой
выдаче — `ts_rank_cd` и не сравним с косинусом, поэтому UI его не показывает, а режим виден по
`degraded: true`. Кэша эмбеддингов запроса нет: один вызов на запрос — десятки токенов, для MVP
это дешевле, чем LRU с инвалидацией.

### 7.6. Персональные рекомендации

Сигналы пишутся в `search.UserInteraction`:

| Сигнал | Когда | Вес |
|---|---|---|
| `VIEW` | `GET /api/shops/:shopSlug/products/:slug` залогиненным не-владельцем | 1 |
| `CART` | `POST /api/cart/items` | 2 |
| `ORDER` | переход заказа в `PAID` | 3 |

Вектор интересов — среднее векторов товаров, с которыми пользователь взаимодействовал. `pgvector`
даёт агрегат `avg(vector)`, но не взвешенное среднее: его пришлось бы писать своим агрегатом,
а это лишний код ради MVP. Поэтому веса влияют на **отбор** товаров в окно, а не на усреднение:
из истории берётся одна запись на товар (лучший сигнал), сортировка — по весу, затем по свежести,
окно — 50 товаров за 30 дней.

```sql
WITH ranked AS (
  SELECT ui."productId",
         ui."createdAt",
         (CASE ui."kind" WHEN 'ORDER' THEN 3 WHEN 'CART' THEN 2 ELSE 1 END) AS w,
         ROW_NUMBER() OVER (
           PARTITION BY ui."productId"
           ORDER BY (CASE ui."kind" WHEN 'ORDER' THEN 3 WHEN 'CART' THEN 2 ELSE 1 END) DESC,
                    ui."createdAt" DESC
         ) AS rn
    FROM "search"."UserInteraction" ui
   WHERE ui."userId" = $1
     AND ui."createdAt" > now() - interval '30 days'
),
recent AS (
  SELECT "productId" FROM ranked
   WHERE rn = 1
   ORDER BY w DESC, "createdAt" DESC
   LIMIT 50
),
taste AS (
  SELECT avg(e."embedding") AS "vector"
    FROM recent r
    JOIN "search"."ProductEmbedding" e
      ON e."productId" = r."productId" AND e."model" = $2
),
excluded AS (
  SELECT "productId" FROM recent
  UNION
  SELECT ci."productId"
    FROM "cart"."CartItem" ci
    JOIN "cart"."Cart" c ON c."id" = ci."cartId"
   WHERE c."userId" = $1
  UNION
  SELECT oi."productId"
    FROM "orders"."OrderItem" oi
    JOIN "orders"."Order" o ON o."id" = oi."orderId"
   WHERE o."buyerUserId" = $1 AND o."status" IN ('PAID', 'SHIPPED', 'COMPLETED')
)
SELECT d."productId", d."title", d."priceFromMinor", d."shopId",
       1 - (e."embedding" <=> t."vector") AS "score"
  FROM taste t
  JOIN "search"."ProductEmbedding" e ON e."model" = $2
  JOIN "search"."ProductSearchDoc" d ON d."productId" = e."productId"
 WHERE t."vector" IS NOT NULL
   AND d."isPublished" AND NOT d."isHidden" AND d."inStock"
   AND d."productId" NOT IN (SELECT "productId" FROM excluded)
 ORDER BY e."embedding" <=> t."vector"
 LIMIT $3;
```

Правила, которые важнее самого запроса:

- **исключаем то, что уже куплено и лежит в корзине** — иначе рекомендации выглядят сломанными;
- **холодный старт** (нет истории или нет векторов): популярное —
  `ORDER BY "salesCount" DESC, "publishedAt" DESC` по опубликованным товарам в наличии;
- **фильтр доступности в SQL до сортировки**: рекомендация скрытого товара — это баг, а не «почти
  правильно»;
- **без кэша**: один запрос, один `avg`, до 50 векторов — на объёме MVP это единицы миллисекунд.
  Если понадобится, добавится `UserTasteVector` с пересчётом по счётчику взаимодействий,
  но не раньше, чем появится измерение.

Сверка с реализацией (этап 7): `GET /api/recommendations` возвращает `{ items, degraded }` (до 12
элементов). Вкусовая выдача использует `ProductSearchDoc` + `ProductEmbedding`; популярное читает
`catalog.Product` напрямую, чтобы работать без AI и без посчитанных векторов. `degraded: true`
означает, что показано популярное. Сигнал `VIEW` пишется через `OptionalAuthGuard`: публичная
карточка остаётся доступной анониму, а владелец мастерской сигнал не создаёт.

### 7.7. Деградация и стоимость

| Ситуация | Поведение |
|---|---|
| AITunnel недоступен в поиске (нет ключа, сеть, таймаут 5 с, неверная размерность) | `to_tsvector('russian', document) @@ plainto_tsquery(...)` по индексу на выражении, в ответе `degraded: true` |
| AITunnel недоступен в рекомендациях | популярное, `degraded: true` |
| Вектора товара ещё нет | товар не попадает в векторную выдачу, но остаётся в листинге каталога |
| Модель вернула не ту размерность | задача `FAILED`, лог `error`, вектор не пишется |
| Задачи висят `FAILED` | `node scripts/embeddings-status.ts` печатает счётчики по статусам и список последних ошибок |

Стоимость: эмбеддинг считается **один раз на изменение документа**. Десять правок цены подряд
не дают ни одной задачи (цена в документ не входит), десять правок описания дают одну задачу
с актуальным `sourceHash` — за счёт `dedupeKey`.

### 7.8. Эндпоинты

| Метод | Путь | Примечание |
|---|---|---|
| `GET` | `/api/products` | листинг: курсор по `(publishedAt, id)`, фильтры категория/мастерская/цена/в наличии |
| `GET` | `/api/shops/:shopSlug/products/:slug` | карточка; slug уникален внутри мастерской (§6.3), поэтому путь вложенный. `VIEW` пишется вошедшему не-владельцу через `OptionalAuthGuard` |
| `GET` | `/api/products/:productId/similar` | §7.5, без авторизации; `limit` ≤ 24 (дефолт 6), порог из `PlatformSetting`, сам товар исключён |
| `GET` | `/api/search?q=` | §7.5; фильтры `category`/`minPriceMinor`/`maxPriceMinor`/`inStock`, `limit` ≤ 48; при пустом `q` — `400`, неизвестная категория — `404` |
| `GET` | `/api/recommendations` | §7.6, требует авторизации; для анонима `401`; до 12 элементов, `degraded` — показано популярное |

Корзина (этап 5, только для вошедшего пользователя):

| Метод | Путь | Примечание |
|---|---|---|
| `GET` | `/api/cart` | позиции, снимки, актуальная доступность; пустая корзина — `200`, не `404` |
| `POST` | `/api/cart/items` | `{ variantId, qty }`; существующая позиция увеличивается, qty 1–10 |
| `PATCH` | `/api/cart/items/:itemId` | `{ qty }` — точное количество; чужая позиция → `404` |
| `DELETE` | `/api/cart/items/:itemId` | удалить позицию; чужая позиция → `404` |
| `DELETE` | `/api/cart` | очистить корзину, `204` |

Корзина не резервирует остатки. Снимки нужны для рендера, checkout этапа 6 перечитывает каталог
и проверяет цену. Позиция скрытого/снятого товара остаётся в корзине с `isAvailable: false`, пока
пользователь её не удалит.

Заказы (этап 6, только для вошедшего пользователя):

| Метод | Путь | Примечание |
|---|---|---|
| `POST` | `/api/checkout` | обязателен `Idempotency-Key`; `delivery[]` по мастерским; `201` |
| `GET` | `/api/orders` | свои заказы |
| `GET` | `/api/orders/:id` | покупатель или владелец мастерской, иначе `404` |
| `POST` | `/api/orders/:id/pay` | только `PAYMENT_FAKE_MODE=manual`, `{ action }` + ключ |
| `POST` | `/api/orders/:id/complete` | покупатель, только `SHIPPED` |
| `POST` | `/api/orders/:id/cancel` | покупатель до оплаты, продавец после оплаты |
| `GET` | `/api/seller/orders` | `SELLER`, только своя мастерская |
| `GET` | `/api/seller/orders/:id` | `SELLER`, только свой заказ |
| `POST` | `/api/seller/orders/:id/ship` | `SELLER`, `PAID`; для доставки нужен трек |
| `POST` | `/api/seller/orders/:id/cancel` | `SELLER`, `PAID`; остаток возвращается |

Медиа (этап 2.3, удаление — этап 11): `POST /api/media/uploads` → `PUT` в presigned URL →
`POST /api/media/:id/complete`; `DELETE /api/media/:id` → `204` или `409 MEDIA_IN_USE`.
Полный контракт — `docs/API.md`.
Каталог и управление товарами (этап 2):

| Метод | Путь | Примечание |
|---|---|---|
| `GET` | `/api/categories` | дерево категорий; справочник наполняется `npm run seed:categories` |
| `GET` | `/api/seller/products` | свои товары, включая черновики |
| `POST` | `/api/seller/products` | черновик с вариантами; `priceFromMinor` считается как минимум по активным вариантам |
| `PATCH` | `/api/seller/products/:id` | правка; чужой товар → `404`. `variants` заменяет активный набор: цена/остаток меняются без вызова модели, названия и атрибуты ставят задачу эмбеддинга |
| `POST` | `/api/seller/products/:id/publish` | публикация; идемпотентна, `publishedAt` не сдвигается; из `ARCHIVED` → `412` |
| `POST` | `/api/seller/products/:id/unpublish` | `PUBLISHED → DRAFT` |
| `POST` | `/api/seller/products/:id/archive` | `DRAFT/PUBLISHED → ARCHIVED` |
| `POST` | `/api/seller/products/:id/restore` | `ARCHIVED → DRAFT` |
| `PATCH` | `/api/seller/products/:id/visibility` | `{ isHidden }` без смены статуса |
| `PATCH` | `/api/seller/products/:id/variants/:variantId/stock` | остаток или `null` (безлимит) + `StockMovement(MANUAL_ADJUSTMENT)` |

Мастерская (этап 1):

| Метод | Путь | Примечание |
|---|---|---|
| `POST` | `/api/shops` | создание; выдаёт роль `SELLER` и перевыпускает cookie, повтор → `409 SHOP_ALREADY_EXISTS` |
| `GET` | `/api/shops/me` | своя мастерская; доступно **любому вошедшему**, `404 SHOP_NOT_FOUND` = мастерской ещё нет |
| `PATCH` | `/api/shops/me` | правка; требуется роль `SELLER` |
| `GET` | `/api/shops/:slug` | витрина; только `ACTIVE` и не скрытая, иначе `404` |

`VIEW` пишется awaited-вызовом; ошибка записи сигнала проглатывается и не должна ломать выдачу карточки.

## 8. Заказ, корзина и заглушка оплаты

### 8.1. Статусы и переходы

```
PENDING_PAYMENT ──payment.succeeded──► PAID ──ship──► SHIPPED ──complete──► COMPLETED
       │                                 │
       └──timeout / buyer cancel──► CANCELLED ◄──seller cancel──┘
```

| Из | В | Кто | Условие |
|---|---|---|---|
| `PENDING_PAYMENT` | `PAID` | `FakePaymentProvider` | платёж `SUCCEEDED` |
| `PENDING_PAYMENT` | `CANCELLED` | покупатель или `payment-expiry` | 30 минут без оплаты |
| `PAID` | `SHIPPED` | мастер | `trackingNumber` либо `isPickupSnapshot` |
| `PAID` | `CANCELLED` | мастер | до отправки; остаток возвращается в наличие, возврат денег в MVP не выполняется |
| `SHIPPED` | `COMPLETED` | покупатель | подтверждение получения |

Каждый переход пишет `OrderStatusHistory` (`fromStatus`, `toStatus`, `actorType`, `actorId`).
Правило baseline сохраняется: **переход выполняется условным UPDATE** `WHERE id = $1 AND status = $2`,
поэтому повторная обработка ничего не ломает.

`payment.succeeded` на схеме — это **факт**, а не событие шины: в MVP результат платежа применяется
синхронно тем же use-case. Название оставлено, чтобы при переходе на outbox обработчик появился
на этом же месте, без переименований.

### 8.2. Checkout

`POST /api/checkout` с заголовком `Idempotency-Key` (обязателен).

1. Взять/создать `IdempotencyRecord(scope = 'checkout', key)`; при совпадении ключа с другим
   `requestHash` — `409 IDEMPOTENCY_KEY_REUSED`; при повторе с тем же телом — вернуть сохранённый
   ответ, ничего не выполняя.
2. Прочитать корзину; пустая — `400 CART_EMPTY`.
3. **Перечитать каталог** (снимки в `CartItem` не используются для расчёта):
   - товар `PUBLISHED`, не `isHidden`, мастерская `ACTIVE` и не `isHidden`;
   - вариант `isActive`, `stockQty - reservedQty >= qty` (или безлимит);
   - `priceMinor` равен `priceMinorSnapshot`, иначе `409 PRICE_CHANGED` со списком позиций;
   - покупатель не владелец мастерской;
   - количество 1–10 на вариант.
4. Сгруппировать позиции по `shopId` — один заказ на мастерскую.
5. Транзакция: `Checkout(PENDING)` + N `Order` + `OrderItem` + атомарный резерв
   (`UPDATE … WHERE stockQty IS NULL OR stockQty - reservedQty >= qty`, baseline §14.2).
   Ноль обновлённых строк → `409 OUT_OF_STOCK`, транзакция откатывается.
   Номер заказа — `nextval('orders.order_number_seq')` в формате `HM-2026-000123`.
6. Для каждого заказа: `PaymentProvider.createPayment` (§8.3).
7. Применить результат платежа (в `auto`-режиме — сразу `PAID`), очистить корзину от
   оплаченных позиций, записать ответ в `IdempotencyRecord`, вернуть `{ checkoutId, orders[] }`.
   Корзина чистится **после** применения платежа: отклонённый платёж не должен стирать
   собранную корзину.

Суммы: `itemsTotalMinor` = Σ `unitPriceMinor × qty`; `shippingCostMinor` = `Shop.shippingPriceMinor`
(0 при самовывозе); `totalMinor` = сумма; `platformFeeMinor = floor(itemsTotalMinor × bps / 10000)`;
`sellerPayoutMinor = totalMinor − platformFeeMinor`. Остаток уходит мастеру, поэтому
`Order_payout_split_chk` выполняется всегда — комиссия не «теряется» на округлении.

### 8.3. Заглушка оплаты

```ts
// src/modules/orders/domain/ports/payment-provider.port.ts
export interface PaymentIntent {
  orderId: string;
  amountMinor: number;
  platformFeeMinor: number;
  shopId: string;
  idempotencyKey: string;
  returnUrl: string;
  description: string;
}

export interface PaymentIntentResult {
  providerDealId: string | null;
  providerPaymentId: string;
  status: 'PENDING' | 'REQUIRES_ACTION' | 'SUCCEEDED' | 'FAILED';
  confirmationUrl?: string;
  dealExpiresAt?: Date;
}

export abstract class PaymentProvider {
  abstract createPayment(intent: PaymentIntent): Promise<PaymentIntentResult>;
  abstract refund(orderId: string, amountMinor: number, reason: string): Promise<{ providerRefundId: string }>;
  abstract canAcceptPayments(): Promise<boolean>;
}
```

`FakePaymentProvider` (baseline §13.7), два режима:

| `PAYMENT_FAKE_MODE` | Поведение |
|---|---|
| `auto` (по умолчанию) | `PaymentDeal(ACTIVE)` + `Payment(SUCCEEDED, paidAt = now)`, заказ сразу `PAID`, резерв `COMMITTED` |
| `manual` | `Payment(REQUIRES_ACTION, confirmationUrl = /dev/pay/:id)`, dev-страница с кнопками «Оплатить», «Отклонить» — нужна, чтобы проверить отмену и просрочку |

`refund` в MVP возвращает фиктивный id и **не меняет статус заказа**: возвратов нет. Метод существует,
чтобы интерфейс не менялся при подключении ЮKassa.

Запрет: `NODE_ENV=production` + `PAYMENT_PROVIDER=fake` → отказ старта (baseline §10.3).
Провайдер выбирается конфигом, а не ветвлением в коде: `AppModule` — единственное место,
где могут встретиться `fake` и `yookassa`; в MVP зарегистрирован только `fake`.

### 8.4. Таймеры

Один цикл в процессе API, раз в 60 секунд, пачками до 100. Реализация:
`OrderExpiryWorker` → `OrderService.expirePending` + `releaseExpiredReservations` +
`IdempotencyService.pruneExpired`.

```sql
-- 1. просроченные заказы: окно = PAYMENT_TTL_MINUTES
SELECT "id" FROM "orders"."Order"
 WHERE "status" = 'PENDING_PAYMENT' AND "createdAt" < now() - ($1 || ' minutes')::interval
 LIMIT 100;

-- 2. страховка от потерянных резервов
SELECT "id" FROM "catalog"."StockReservation"
 WHERE "status" = 'ACTIVE' AND "expiresAt" < now()
 LIMIT 100;
```

Для заказа — тот же use-case `cancel`, что и для кнопки покупателя: `CANCELLED`, резерв
`RELEASED`, `StockMovement` не пишется (остаток не менялся). Для «осиротевшего» резерва
без активного заказа — `reservedQty -= qty`, статус `EXPIRED`. TTL резерва при checkout
берётся из `PAYMENT_TTL_MINUTES`, поэтому окна совпадают. Цикл идемпотентен и безопасен
при двух инстансах (условный UPDATE по статусу).

Когда появится Redis/BullMQ, оба цикла заменяются на repeatable jobs, а use-case не меняется.

### 8.5. Идемпотентность

| Эндпоинт | Обязателен `Idempotency-Key` | `scope` |
|---|---|---|
| `POST /api/checkout` | да | `checkout` |
| `POST /api/orders/:id/pay` (режим `manual`) | да | `pay` |
| `POST /api/orders/:id/ship` | нет | — (переход по статусу идемпотентен сам) |

`IdempotencyRecord` — единственный механизм (baseline T8). Второго «поля `idempotencyKey` в заказе»
нет: два источника дают два разных ответа на повтор. Просроченные записи и «выполняющиеся»
дольше 10 минут сбрасываются, а `expiresAt < now()` чистятся maintenance-циклом; ошибка
checkout после создания заказов сохраняется с `statusCode = 500`, чтобы повтор не создал
второй checkout.

### 8.6. Контакты

`sellerContacts` (имя, телефон, адрес мастерской) заполняется при переходе в `PAID` — до оплаты
покупатель видит только витрину. `buyerContacts` заполняется на checkout из тела запроса
(`{ name, phone }`), а не из профиля: профиль в MVP необязателен.

Реализация этапа 6: `sellerContacts` сохраняются уже при checkout (`Shop.contactPhone`,
`Shop.pickupAddress`, fallback на город), чтобы pending-заказ показывал мастерскую; после
оплаты блок обновляется теми же данными. `WEB_PUBLIC_URL` задаёт адрес `/dev/pay/:id`.
## 9. Миграции и SQL-ограничения

Правила baseline §6.4–§6.5 и §17 действуют: `prisma migrate dev --create-only`, правка только
своей новой миграции, `db push` запрещён, `Decimal` в деньгах запрещён.

### 9.1. Первая миграция

```sql
CREATE EXTENSION IF NOT EXISTS vector SCHEMA public;

CREATE SCHEMA IF NOT EXISTS identity;
CREATE SCHEMA IF NOT EXISTS users;
CREATE SCHEMA IF NOT EXISTS shops;
CREATE SCHEMA IF NOT EXISTS catalog;
CREATE SCHEMA IF NOT EXISTS cart;
CREATE SCHEMA IF NOT EXISTS orders;
CREATE SCHEMA IF NOT EXISTS payments;
CREATE SCHEMA IF NOT EXISTS search;
CREATE SCHEMA IF NOT EXISTS platform;

CREATE SEQUENCE IF NOT EXISTS "orders"."order_number_seq" START WITH 1 INCREMENT BY 1;
```

`media` появилась отдельной миграцией этапа 2.3; итого в БД **10 схем**.

Расширение — **первым стейтментом**: иначе `CREATE TABLE "search"."ProductEmbedding" …
vector(N)` падает и в основной БД, и в shadow-базе (baseline §6.4).

### 9.2. Ограничения MVP

Полный набор baseline §17.2–§17.7 не переносится: часть таблиц в MVP отсутствует. Переносится то,
что защищает деньги, остатки и статусы:

```sql
ALTER TABLE "identity"."Account"
  ADD CONSTRAINT "Account_email_format_chk"
    CHECK ("email" ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$');

ALTER TABLE "shops"."Shop"
  ADD CONSTRAINT "Shop_slug_format_chk" CHECK ("slug" ~ '^[a-z0-9-]{3,60}$'),
  ADD CONSTRAINT "Shop_shippingPrice_nonneg_chk" CHECK ("shippingPriceMinor" >= 0);

ALTER TABLE "catalog"."Product"
  ADD CONSTRAINT "Product_priceFromMinor_positive_chk" CHECK ("priceFromMinor" > 0),
  ADD CONSTRAINT "Product_leadTimeDays_range_chk"
    CHECK ("leadTimeDays" IS NULL OR "leadTimeDays" BETWEEN 0 AND 60),
  ADD CONSTRAINT "Product_slug_format_chk" CHECK ("slug" ~ '^[a-z0-9-]{3,120}$');

ALTER TABLE "catalog"."ProductVariant"
  ADD CONSTRAINT "ProductVariant_priceMinor_positive_chk" CHECK ("priceMinor" > 0),
  ADD CONSTRAINT "ProductVariant_stockQty_nonneg_chk"     CHECK ("stockQty" IS NULL OR "stockQty" >= 0),
  ADD CONSTRAINT "ProductVariant_reservedQty_range_chk"
    CHECK ("reservedQty" >= 0 AND ("stockQty" IS NULL OR "reservedQty" <= "stockQty")),
  ADD CONSTRAINT "ProductVariant_mto_no_reserve_chk"      CHECK ("stockQty" IS NOT NULL OR "reservedQty" = 0),
  ADD CONSTRAINT "ProductVariant_version_positive_chk"    CHECK ("version" > 0);

CREATE UNIQUE INDEX "ProductVariant_productId_default_uidx"
  ON "catalog"."ProductVariant" ("productId") WHERE "isDefault";

ALTER TABLE "cart"."CartItem"
  ADD CONSTRAINT "CartItem_qty_range_chk"      CHECK ("qty" BETWEEN 1 AND 10),
  ADD CONSTRAINT "CartItem_price_positive_chk" CHECK ("priceMinorSnapshot" > 0);

ALTER TABLE "orders"."Order"
  ADD CONSTRAINT "Order_amounts_nonneg_chk"
    CHECK ("itemsTotalMinor" >= 0 AND "shippingCostMinor" >= 0
           AND "platformFeeMinor" >= 0 AND "sellerPayoutMinor" >= 0),
  ADD CONSTRAINT "Order_total_sum_chk"
    CHECK ("totalMinor" = "itemsTotalMinor" + "shippingCostMinor"),
  ADD CONSTRAINT "Order_payout_split_chk"
    CHECK ("platformFeeMinor" + "sellerPayoutMinor" = "totalMinor"),
  ADD CONSTRAINT "Order_commissionRateBps_range_chk"
    CHECK ("commissionRateBps" BETWEEN 0 AND 10000),
  ADD CONSTRAINT "Order_tracking_when_shipped_chk"
    CHECK ("status" <> 'SHIPPED' OR "trackingNumber" IS NOT NULL OR "isPickupSnapshot"),
  ADD CONSTRAINT "Order_pickup_no_address_chk"
    CHECK (NOT "isPickupSnapshot" OR "shippingAddress" IS NULL);

ALTER TABLE "orders"."OrderItem"
  ADD CONSTRAINT "OrderItem_qty_range_chk"           CHECK ("qty" BETWEEN 1 AND 10),
  ADD CONSTRAINT "OrderItem_unitPrice_positive_chk"  CHECK ("unitPriceMinor" > 0),
  ADD CONSTRAINT "OrderItem_lineTotal_chk"
    CHECK ("lineTotalMinor"::bigint = "unitPriceMinor"::bigint * "qty"::bigint);

ALTER TABLE "payments"."PaymentDeal"
  ADD CONSTRAINT "PaymentDeal_amount_positive_chk" CHECK ("amountMinor" > 0),
  ADD CONSTRAINT "PaymentDeal_fee_range_chk"       CHECK ("feeMinor" >= 0 AND "feeMinor" < "amountMinor");

ALTER TABLE "payments"."Payment"
  ADD CONSTRAINT "Payment_amount_positive_chk" CHECK ("amountMinor" > 0),
  ADD CONSTRAINT "Payment_split_chk"
    CHECK ("platformFeeMinor" + "sellerPayoutMinor" = "amountMinor");

CREATE INDEX "ProductSearchDoc_document_fts_idx"
  ON "search"."ProductSearchDoc" USING gin (to_tsvector('russian', "document"));
```

Email нормализуется (trim + lowercase) **до** записи: CHECK проверяет результат, а не сырой ввод.
`dev-login` поэтому принимает только адреса вида `user@example.com` — `user@localhost` отклонит БД,
и это правильно: заглушка не должна порождать данные, которые не пройдут в проде.

Три инварианта, которые нельзя оставить только в приложении:

- `Order_payout_split_chk` — комиссия плюс выплата обязаны давать ровно итог; расхождение в копейку
  означает потерянные деньги;
- `Order_tracking_when_shipped_chk` с исключением для самовывоза — иначе самовывоз не отправить;
- `ProductVariant_mto_no_reserve_chk` — переключение на безлимит при активном резерве ломает списание.

### 9.3. Что проверить на реальной БД

`prisma migrate dev` на пустой базе; `prisma migrate reset` на локальной; `EXPLAIN` для запроса
рекомендаций (§7.6) и поиска (§7.5) на сгенерированных 5k товарах; повторный `migrate dev` после
изменения несвязанного поля — миграция **не должна** содержать `DROP CONSTRAINT` (спайк S5).

## 10. Конфигурация

`@nestjs/config` + zod-схема, проверка на старте (baseline §10.3). `process.env` вне `config/`
и `prisma.config.ts` запрещён.

| Переменная | Назначение | Обязательна |
|---|---|---|
| `NODE_ENV` | `development` \| `test` \| `production`; `production` в MVP запрещён | да |
| `PORT`, `API_PREFIX` | порт, префикс (`api`) | нет, дефолты |
| `APP_PUBLIC_URL` | зарезервировано; сейчас не используется в ответах | нет |
| `DATABASE_URL` | Postgres с pgvector | да |
| `TEST_DATABASE_URL` | отдельная БД для e2e/интеграции (`art_shop_test`) | нет |
| `AUTH_MODE` | `dev` | нет, дефолт `dev` |
| `AUTH_DEV_JWT_SECRET` | подпись токена | да |
| `AUTH_ACCESS_TTL` | TTL access-токена (`7d`) | нет |
| `COOKIE_DOMAIN`, `COOKIE_SECURE`, `CORS_ORIGINS` | cookie и CORS | да, если фронт на другом порту |
| `PAYMENT_PROVIDER` | только `fake` в MVP; адаптер выбирается в `PaymentsModule` | нет, дефолт `fake` |
| `PAYMENT_FAKE_MODE` | `auto` \| `manual` | нет |
| `PAYMENT_EXPIRY_WORKER_ENABLED` | таймер просрочки в этом процессе | нет, дефолт `true` |
| `PAYMENT_TTL_MINUTES` | окно оплаты и резерва (30) | нет |
| `WEB_PUBLIC_URL` | адрес web для `/dev/pay/:id` | нет, дефолт `http://localhost:5173` |
| `AI_BASE_URL`, `AI_API_KEY`, `EMBEDDING_MODEL` | AITunnel, OpenAI-совместимый | нет; без них поиск деградирует в FTS, воркер не стартует |
| `EMBEDDING_DIMENSIONS` | размерность (сверяется со схемой) | нет, дефолт 1024; обязан совпадать с `vector(N)` |
| `EMBEDDING_WORKER_ENABLED` | воркер в этом процессе | нет, дефолт `true` |
| `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_FORCE_PATH_STYLE` | объектное хранилище (MinIO в dev) | да для медиа |
| `MEDIA_PUBLIC_BASE_URL` | публичный адрес производных (MinIO/CDN) | да для медиа |
| `MEDIA_MAX_BYTES`, `MEDIA_UPLOAD_TTL_SECONDS` | лимит файла и TTL presigned URL | нет, дефолты 10 МБ / 600 с |
| `COMMISSION_RATE_BPS` | начальное значение `PlatformSetting` (1000 = 10%) | нет |
| `LOG_LEVEL` | зарезервировано; сейчас Nest Logger, pino не подключён | нет |

`similar_threshold` — не переменная окружения: seed `0.55` (подобран на демо-данных, §7.5),
чтение и зажим в `[0, 1]` — `PlatformSettingsService`.

```ts
// src/shared/kernel/config/index.ts — фрагмент
const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  AUTH_MODE: z.enum(['dev']).default('dev'),
  PAYMENT_PROVIDER: z.enum(['fake']).default('fake'),
  // …
});

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = schema.safeParse(env);
  if (!parsed.success) throw new Error(`INVALID_CONFIG: ${…}`);

  const cfg = parsed.data;
  if (cfg.NODE_ENV === 'production' && cfg.PAYMENT_PROVIDER === 'fake') {
    throw new Error('FAKE_PAYMENTS_FORBIDDEN_IN_PRODUCTION');
  }
  if (cfg.NODE_ENV === 'production' && cfg.AUTH_MODE === 'dev') {
    throw new Error('DEV_AUTH_FORBIDDEN_IN_PRODUCTION');
  }
  return cfg;
}
```

`AUTH_MODE` и `PAYMENT_PROVIDER` описаны как enum с единственным значением: добавить `password`
или `yookassa` можно только правкой схемы, то есть осознанно. Это дешевле, чем однажды забыть,
что заглушка умеет работать в проде.

`EMBEDDING_DIMENSIONS` обязан совпадать с `vector(N)` в схеме. Проверка на старте — `SELECT atttypmod`
по `search.ProductEmbedding.embedding` и сравнение с конфигом: расхождение это отказ старта,
а не «первые сто товаров с битым вектором». Смена размерности — миграция с `ALTER TYPE vector(N)`,
удалением старых векторов и повторной постановкой задач: воркер увидит новый `sourceHash`.

**Ошибки.** Тело ответа единое — `{ code, message, details?, requestId }` (baseline §10.2).
`requestId` приходит из `x-request-id` или генерируется и возвращается тем же заголовком.
Глобальных фильтров два: `DomainErrorFilter` и catch-all `UnknownExceptionFilter` (неизвестное —
`500 INTERNAL_ERROR` без деталей, `HttpException` сохраняет свой статус). Nest 12 разворачивает
список фильтров перед применением, поэтому catch-all регистрируется **первым**; доменные ошибки
он тоже умеет отдавать, чтобы порядок регистрации не влиял на ответ.

Коды этапов 1–5 (проверяется тестами, реестр ниже — источник для клиентов):

| HTTP | Коды |
|---|---|
| 400 | `VALIDATION_ERROR` — пустой `q` в `GET /api/search` (контракт §7.8; остальная валидация — `422`) |
| 401 | `UNAUTHORIZED`, `INVALID_TOKEN` |
| 403 | `ROLE_REQUIRED`, `ACCOUNT_BLOCKED` |
| 404 | `SHOP_NOT_FOUND`, `PRODUCT_NOT_FOUND`, `VARIANT_NOT_FOUND`, `CATEGORY_NOT_FOUND`, `PROFILE_NOT_FOUND`, `ACCOUNT_NOT_FOUND`, `CART_ITEM_NOT_FOUND`, `MEDIA_NOT_FOUND` |
| 409 | `SHOP_ALREADY_EXISTS`, `SLUG_TAKEN`, `PRODUCT_SLUG_TAKEN`, `VARIANT_CONFLICT`, `OUT_OF_STOCK`, `MTO_WITH_ACTIVE_RESERVATIONS`, `STOCK_BELOW_RESERVED`, `MEDIA_IN_USE` |
| 412 | `SHOP_NOT_ACTIVE` |
| 422 | `VALIDATION_ERROR`, `INVALID_EMAIL`, `INVALID_CURSOR`, `INVALID_QTY`, `EMPTY_RESERVATION`, `NO_ACTIVE_VARIANTS`; `CATEGORY_NOT_FOUND` — в теле `POST /api/seller/products` (неизвестная ссылка во входе) |
| 500 | `INTERNAL_ERROR` |

`CATEGORY_NOT_FOUND` сознательно бывает двух статусов: `404` в фильтре листинга (ресурс не найден)
и `422` в теле создания товара (некорректная ссылка во входных данных).

## 11. Этапы MVP

Каждый этап заканчивается работающим приложением: `npm run build`, `npm run check`, `npm test`
и ручная проверка сценария. Этап не закрыт, пока не выполнены пункты DoD.

| # | Этап | Содержание | DoD |
|---|---|---|---|
| 0 | Каркас и спайки | ESM-проект, Prisma 7 + `prisma.config.ts`, первая миграция с `vector` и схемами, конфиг с zod, ошибки, `Money`, `PrismaModule`, `/api/health`, Vitest + SWC, ESLint + depcruise. Спайки S1, S5, S6, S8 | `node dist/main.js` поднимается; `/api/health` = 200; unit-тест резолвит сервис с зависимостью; миграция создаёт 9 схем и `vector`; известно число измерений AITunnel |
| 1 | Вход-заглушка, профиль, мастерская | `dev-login`, cookie, `AuthGuard`, `RolesGuard`, `Profile`, `Shop`, роли | Вход по email, `GET /api/auth/me`, создание мастерской, витрина по slug; `dev-login` не стартует в проде |
| 2 | Каталог | категории, товары, варианты, остатки, публикация, листинг, SQL-ограничения, резерв | Мастер публикует товар с вариантами; листинг с фильтрами и курсором; гонка за последний экземпляр даёт один `409`; MTO-переключение при `reservedQty > 0` отклоняется БД |
| 2.3 | Медиа | presigned upload, `sharp` → webp, `MediaAsset`/`MediaDerivative`, `ProductImage`, лимиты | Фото грузится напрямую в S3; товар принимает `imageMediaIds`; чужой/неготовый файл → `404`/`422`; исходник с EXIF удалён; `Product.imageUrls` — проекция |
| 3 | Векторы | порт, адаптер AITunnel, `buildDocument`, `sourceHash`, `EmbeddingJob`, воркер, backfill; правка вариантов и цены в `PATCH /api/seller/products/:id` | Публикация товара через ≤ 5 с даёт вектор; правка цены не создаёт задачу и не вызывает модель; повторный пересчёт не тратит токены; `FAILED` виден |
| 4 | Поиск и «похожие» | эмбеддинг запроса, выдача с фильтрами, порог близости, деградация до FTS | Текстовый запрос находит товар; «похожие» не содержат сам товар и скрытые; при выключенном ключе AI выдача не падает, а помечается `degraded` |
| 5 | Корзина | `Cart`/`CartItem`, лимиты, проверка доступности | Добавление, изменение, удаление; корзина из двух мастерских; скрытый товар помечается недоступным |
| 6 | Заказ и заглушка оплаты | checkout, идемпотентность, разбиение, резервы, статусы, история, таймер просрочки, `FakePaymentProvider` | Сквозной сценарий до `COMPLETED`; повтор с тем же `Idempotency-Key` даёт тот же ответ; другой `requestHash` — `409`; просрочка отменяет заказ и снимает резерв; самовывоз доходит до `SHIPPED` без трека |
| 7 | Рекомендации | `UserInteraction`, сигналы, запрос по вектору интересов, холодный старт, демо-данные | После трёх просмотров и добавления в корзину выдача меняется; купленное и лежащее в корзине не рекомендуется; у нового пользователя — популярное; `seed-demo.mjs` наполняет 30 товаров и 3 мастерских |

Порядок 3 → 4 → 5 → 6 выбран так, чтобы каталог и векторы проверялись на данных до появления
заказов, а рекомендации (7) получили реальные сигналы `ORDER` от уже работающего checkout.

### 11.1. Обязательные e2e

1. Вход → создание мастерской → товар с вариантами → публикация → товар виден в листинге.
2. Вектор: публикация → задача → воркер → `ProductEmbedding` с `sourceHash`; повтор не вызывает провайдера.
3. Корзина из двух мастерских → checkout → два заказа, две сделки, два платежа.
4. Гонка: два параллельных checkout за последний экземпляр → один `200`, один `409`.
5. Идемпотентность: повтор checkout с тем же ключом и телом → тот же ответ; с другим телом → `409`.
6. Самовывоз: `SHIPPED` без `trackingNumber` проходит; доставка без трека — `400`.
7. Просрочка оплаты (`manual`-режим): заказ `CANCELLED`, `reservedQty` вернулся.
8. Рекомендации: сигналы → выдача содержит близкий товар и не содержит купленный.
9. Изоляция: чужой заказ и чужая мастерская → `404`/`403`, не данные.
10. Поиск: `q` → вектор → товар; при сбое провайдера — `degraded: true` и FTS-выдача; «похожие» не содержат сам товар, скрытые и товары без остатка; порог читается из `PlatformSetting`.

### 11.2. Что не тестируем

Unit-тесты на геттеры и DTO; моки Prisma в интеграционных тестах (проверяется настоящий SQL,
включая атомарный резерв); реальный AITunnel в CI (только `FakeEmbeddingProvider`).

## 12. Спайки

Все четыре — в этапе 0, до написания моделей и контроллеров. Каждый занимает часы, а не дни,
и снимает риск, который иначе всплывёт на 3–4-м этапе.

| # | Спайк | Как проверяем | Что решаем | Если провал |
|---|---|---|---|---|
| S1 | Эмбеддинги AITunnel | `POST {AI_BASE_URL}/embeddings` на 3 строках; замерить `data[0].embedding.length` и цену за 1M токенов | `EMBEDDING_MODEL`, `EMBEDDING_DIMENSIONS`, `vector(N)` в схеме, бюджет на 5k товаров | другая модель того же шлюза; при отсутствии — временный `FakeEmbeddingProvider` и FTS, векторы позже |
| S5 | Drift Prisma с ручными ограничениями | создать CHECK и частичный индекс, изменить несвязанное поле, посмотреть новую миграцию | как применять §9.2 | ограничения выносятся в `prisma/sql/constraints.sql` и шаг деплоя |
| S6 | Prisma 7 + ESM | `prisma generate` с `moduleFormat = "esm"` и `importFileExtension = "js"`, импорт из `client.js`, `tsc`, `node dist/main.js` | версия Prisma, набор опций генератора | фиксируется ближайшая рабочая версия; при необходимости — `prisma-client-js` и `moduleFormat` по умолчанию |
| S8 | Nest + ESM + DI | `nest start --watch`, сборка `tsc`, unit-тест, который резолвит сервис с зависимостью через конструктор | Nest 12 + TS 6 или откат на Nest 11 + TS 5.9 | фиксируются Nest 11 и TS 5.9; остальной код не меняется |

S1 — единственный спайк, который влияет на **схему**, поэтому он первый. Остальные три влияют
только на версии и способ применения SQL.

### 12.1. Результаты спайков (этап 0)

| # | Проверено | Результат |
|---|---|---|
| S6 | Prisma 7.10.1 + ESM | `moduleFormat = "esm"`, `importFileExtension = "js"`, `generatedFileExtension = "ts"` работают. `output` считается **от каталога схемы**: из `prisma/schema/` нужен `../../src/generated/prisma`, а не `../src/...`. Клиент — `client.ts` / `enums.ts` / `models.ts`, `index.ts` нет. |
| S6 | подключение к БД | **`url` в `datasource` в Prisma 7 запрещён** (ошибка P1012). URL живёт только в `prisma.config.ts`, а клиенту нужен драйвер-адаптер `@prisma/adapter-pg` + `pg`. Это правка к baseline §6.1 и §6.3: `PrismaService` получает `connectionString` и передаёт `new PrismaPg({ connectionString })`. |
| S5 | drift | Ручные `CHECK` и частичный уникальный индекс **не удаляются**: после добавления несвязанного поля миграция содержит только `ADD COLUMN`, без `DROP CONSTRAINT` / `DROP INDEX`. Ограничения можно держать в миграциях. |
| S8 | Nest 12 + ESM + DI | `tsc` + `node dist/main.js` и `nest start --watch` работают; DI-тест под Vitest 5 + unplugin-swc 2 резолвит зависимость через конструктор. |
| S8 | правило линта | `@typescript-eslint/consistent-type-imports` **нельзя включать**: `import type` в позиции конструктора стирает `design:paramtypes`, и Nest не может внедрить зависимость. |
| S1 | AITunnel | ✅ `embed-5-fast`: 3/3 вектора, **2048 измерений по умолчанию**, 54 токена на 3 короткие строки (`cost` 0.000864). На этапе 3 схема была `vector(2048)`; с этапа 4 модель вызывается с `dimensions: 1024` (схема и конфиг — 1024). |

**Окружение.** На машине разработки Node 22.16.0, а не 24.11 из baseline §4.1. Prisma 7 и Vitest 5
требуют `^22.12`, так что всё работает, но `@nestjs/schematics@12` объявляет `^22.22.3` и npm
печатает `EBADENGINE`. До прода Node обновляется до 24 LTS.

## 13. Переход к baseline 3.0

MVP не тупик: каждый отложенный блок возвращается без переделки ядра. Что и когда:

| Отложено | Куда возвращается | Что придётся сделать |
|---|---|---|
| Настоящий вход | baseline этап 1 | `passwordHash`, `RefreshSession`, argon2, CSRF, троттлинг; `AuthGuard` не меняется |
| Vision и подписи фото (`ProductImageCaption`) | этап 10 baseline | `VisionProvider`, job `caption:*`, эмбеддинг подписи; `media` и `ProductImage` уже есть (этап 2.3) |
| Аватары, `SEARCH_QUERY`, очистка «сирот» | этап 2 baseline / 19 | `MediaPurpose.AVATAR`/`SEARCH_QUERY`, TTL-очистка объекта и записи |
| `shipping` | этап 5 | `DeliveryMethod` вместо полей `Shop`, `quote` как чистая функция |
| Outbox + BullMQ | этап 0/19 | `OutboxEvent`, диспетчер, `@nestjs/bullmq`; `EmbeddingJob` остаётся как дедупликация |
| Выплаты, ЮKassa | этап 8 | `YooKassaDealProvider`, `Payout`, `payoutStatus`, `payoutHold`, сверка |
| Отзывы | этап 9 | `Review`, `RatingAggregate`, проекции `ratingAvg` |
| Vision и поиск по фото | этап 10 | `ProductImageCaption`, `VisionProvider`, `EmbeddingJobKind` |
| Админка, письма, метрики | этапы 11–12 | отдельные модули, ничего не ломая |

Что сделано **сразу и правильно**, потому что переделка была бы дорогой: деньги в копейках,
`commissionRateBps`, атомарный резерв, идемпотентность checkout, снимки в заказах, CHECK-инварианты,
`PaymentDeal` + `Payment` даже при заглушке, порты `PaymentProvider` и `EmbeddingProvider`,
`sourceHash`-инвалидация векторов, изоляция модулей.

## 14. Открытые вопросы MVP

### Закрыто после этапов 2.3–7

1. **Модель эмбеддингов и размерность** — `embed-5-fast` с `dimensions: 1024`,
   схема `vector(1024)`; спайк S1 подтвердил 2048 по умолчанию, этап 4 перешёл на 1024.
2. **Картинки товаров** — presigned upload в S3/MinIO, `sharp` → webp `full/card/thumb`,
   `ProductImage` как источник истины, внешние URL остались legacy.
3. **Фронтенд** — `apps/web` (Vite + React): каталог, карточка, поиск, корзина, checkout,
   заказы, кабинет мастера, профиль, рекомендации. Маршруты — `apps/web/README.md`.
4. **Порог «похожих»** — `platform.similar_threshold`, seed `0.55`, зажим `[0, 1]`.

### Остаётся до production

1. **Реальные продажи.** `AUTH_MODE=dev` и `PAYMENT_PROVIDER=fake` — блокеры; нужны
   пароли/refresh, ЮKassa, CSRF, rate limit. `NODE_ENV=production` в MVP запрещён.
2. **Компенсация частичного checkout.** Если платёжный провайдер упадёт после создания
   заказов, часть заказов может остаться `PAID`, а ответ — ошибкой. Для fake-провайдера
   сценарий не достигается, для реального нужен reconciliation.
3. ✅ **Медиа-очистка.** `DELETE /api/media/:id`, `media.MediaUsage` и TTL-воркер
   незавершённых/осиротевших файлов — stage 11.
4. ✅ **UI мастера.** Редактирование товара и настроек, галерея после создания, снятие с
   публикации, архив/скрытие и видимость — API stage 11; кнопки в web — следующий шаг.
5. **Структурированные логи.** `LOG_LEVEL` зарезервирован, pino не подключён.

## 15. Changelog

**1.0** — первый срез MVP относительно baseline 3.0: объём (§1), отличия (§2), схема данных (§6),
векторы и рекомендации (§7), заказ и заглушка оплаты (§8), ограничения (§9), конфигурация (§10),
этапы (§11), спайки (§12), путь возврата к 3.0 (§13).

**1.1** — реализация этапа 1 (`stage1.md`): гарды вынесены в `shared/kernel/web/auth` с портом
`AccessTokenVerifier` (§5), путь профиля `/api/profile`, единое тело ошибки с `requestId` (§10),
Nest 12 разворачивает список глобальных фильтров — catch-all регистрируется первым, e2e идут
на отдельной базе `art_shop_test` (§11.1).

**1.2** — реализация этапа 2 (`stage2.md`): каталог (§6.3) с CHECK §9.2 и частичным уникальным
индексом на `isDefault`; листинг на keyset-курсоре одним SQL; карточка по
`/api/shops/:shopSlug/products/:slug`, seller-API `/api/seller/products`; справочник категорий
(`path` со слэшами, `npm run seed:categories`); атомарный резерв и запрет `MTO` при активном
резерве проверены интеграционным тестом на реальной БД (§7.8).

**1.3** — перепроверка API против документов: `GET /api/shops/me` больше не требует роли `SELLER`
(`404 SHOP_NOT_FOUND` — мастерской нет, §7.8); `catalog` перестал читать `shops."Shop"` —
витринные id приходят из `listActiveShopIds()`, а `shopSlug`/`shopName` добавляются публичным
`getShopsByIds` (§4); публичный API каталога приведён к §4 (`getProduct`, `commit`, `release`);
добавлен реестр кодов ошибок (§10) и таблица эндпоинтов мастерской (§7.8).

**1.4** — этап 2.3 (`stage2.3.md`): медиа-модуль в объёме MVP — `media.MediaAsset`/`MediaDerivative`,
`catalog.ProductImage` с CHECK «ровно одно из `mediaId`/`externalUrl`» и частичным уникальным
индексом обложки, backfill существующих `Product.imageUrls` в галерею; presigned upload
(`POST /api/media/uploads` → PUT в S3 → `POST /api/media/:id/complete`), `sharp` перекодирует в
webp `full/card/thumb` и удаляет исходник с EXIF; `Product.imageUrls` остаётся проекцией (§6.2.1).
Границы §4 сохранены: `catalog` получает URL через `media.getPublicUrls`, `media` не читает
`catalog`. Конфиг S3/медиа (§10), этап 2.3 в §11, media убран из отложенного в §13.

**1.5** — этап 3 (`stage3.md`): векторы в объёме MVP. Схема `search` (`ProductSearchDoc`,
`ProductEmbedding`, `EmbeddingJob`, enum `EmbeddingJobStatus`), `vector(2048)` — S1 подтвердил
2048 для `embed-5-fast` (прежние 1536 в документе были заглушкой). Порт `EmbeddingProvider` +
адаптер AITunnel, `buildDocument`/`sourceHash`, воркер в процессе API (`SKIP LOCKED`, пачка 5,
интервал 2 с, backoff `30s·2^n`, 5 попыток), `UnitOfWork` с непрозрачным `DbTransaction`:
задача ставится в одной транзакции с публикацией/правкой товара. `SearchProjection.apply` (§7.3.1)
обновляет проекцию; `PATCH /api/seller/products/:id` принимает `variants`
(цена, остаток, названия, атрибуты): цена и остаток не создают задачу, названия и атрибуты —
создают. Скрипты `embeddings:backfill` и `embeddings:status`, `EMBEDDING_DIMENSIONS` в §10.
`UserInteraction` отложен до этапа 7.

**1.6** — этап 4 (`stage4.md`): поиск и «похожие». `GET /api/search` (вектор запроса с таймаутом
5 с, точный перебор по косинусу, фильтры категория/цена/наличие, только витринные мастерские)
и `GET /api/products/:productId/similar` (вектор из БД, модель не вызывается). Категория
фильтруется JOIN-ом к `catalog.Category`, slug/картинки читаются из `catalog.Product`; `search`
по-прежнему не импортирует `catalog` (§4). Деградация — `plainto_tsquery('russian')` по GIN-индексу
на выражении и `degraded: true`, без `500`. Модуль `platform` и `PlatformSetting`
(`similar_threshold`, seed `0.55`, зажим `[0, 1]`; 0.75 отсекал всё на живых векторах). UI: поиск
в шапке, результаты на `/?q=...`
с фильтрами и плашкой деградации, блок «Похожие» в карточке. Контракт и коды — §7.8, §10.

**1.7** — размерность векторов 1024 (`embeddings_1024`): `embed-5-fast` вызывается с
`dimensions: 1024`, `ProductEmbedding.embedding` — `vector(1024)`. Старые 2048-векторы удаляются,
всем опубликованным товарам миграция идемпотентно ставит `PENDING`; `sourceHash` теперь включает
`model:dimensions`, поэтому воркер гарантированно пересчитывает документы. Конфиг и `.env.example`
по умолчанию 1024; `similar_threshold` перепроверяется на новых векторах. HNSW для 1024 технически
доступен, но до 5–10k товаров оставлен точный перебор.

**1.8** — этап 5 (`stage5.md`): корзина в БД (`cart.Cart`/`cart.CartItem`, CHECK qty 1–10,
`coverUrlSnapshot`). API `GET/POST/PATCH/DELETE /api/cart*` только для вошедшего пользователя;
добавление увеличивает qty, лимит 10; снимки не пересчитываются при чтении, доступность
пересчитывается по публичным API `catalog`/`shops` и сохраняется в `isAvailable`. Скрытый товар
остаётся в корзине недоступным, корзина не резервирует остатки. `SellableVariant` расширен
`productTitle`/`productSlug`/`coverUrl` для снимков. UI: кнопка «В корзину» в карточке, счётчик
в шапке, страница `/cart` с группировкой по мастерским; checkout — этап 6. Контракт и коды — §7.8,
§10.
**1.9** — этап 6 (`stage6.md`): checkout и заказы. `orders.prisma` (`Checkout`, `Order`,
`OrderItem` с `coverUrlSnapshot`, `OrderStatusHistory`), `payments.prisma` (`PaymentDeal`,
`Payment`), `platform.IdempotencyRecord`; миграция с CHECK §9.2 и seed
`commission_rate_bps`. `StockRepository` принимает `DbTransaction`, MTO получает
`StockReservation` и `salesCount`, `restock` возвращает остаток при отмене оплаченного
заказа; `SearchProjection` обновляется в той же транзакции. Checkout разделяет заказы
по мастерским, проверяет цену/остаток/видимость, пишет `IdempotencyRecord` до чтения
корзины, вызывает `FakePaymentProvider` (`auto`/`manual`). API: `/api/checkout`,
`/api/orders*`, `/api/seller/orders*`, `/api/orders/:id/pay`; таймер просрочки.
Web: `/checkout`, `/orders`, `/orders/:id`, `/seller/orders`, `/dev/pay/:orderId`.
`Shop` получил `contactPhone`/`pickupAddress`; `CartItemView` — данные доставки.
Тесты: 159 unit, 82 e2e/integration, 20 web.

**1.10** — этап 7 (`stage7.md`): персональные рекомендации. `search.UserInteraction` и
`InteractionKind` (миграция `20261125194224_recommendations`), сигналы `VIEW`/`CART`/`ORDER`
(1/2/3) из карточки, корзины и перехода заказа в `PAID`. `GET /api/recommendations` требует входа,
берёт окно 50 товаров за 30 дней, среднее векторов и исключает просмотренное, корзину и купленное;
при отсутствии истории/векторов — популярное по `salesCount`/`publishedAt` с `degraded: true`.
Популярное читает `catalog.Product` напрямую, поэтому работает без AI. Публичная карточка получила
`OptionalAuthGuard`, владелец мастерской `VIEW` не пишет. UI: блок «Для вас»/«Популярное» на
главной; `seed:demo` — 3 мастерских и 30 товаров. Тесты: 168 unit, 87 e2e/integration, 22 web.

**1.11** — аудит MVP и P0-исправления: TTL резервов берётся из `PAYMENT_TTL_MINUTES`,
просроченные `StockReservation` освобождаются maintenance-циклом и получают `EXPIRED`;
`IdempotencyRecord` получил `createdAt`/`expiresAt`, сброс зависших `IN_PROGRESS` (10 минут),
очистку просроченных записей и сохранение ошибки checkout, чтобы повтор не создавал второй
checkout; `EmbeddingWorker` возвращает зависшие `RUNNING`-задачи в `PENDING`; «похожие»
используют модель сохранённого вектора и не зависят от текущего AI-ключа. Добавлены
`docker-compose.yml`, `.nvmrc`, `docs/API.md`, `docs/DEPLOYMENT.md`, `docs/TESTING.md`,
`docs/TROUBLESHOOTING.md`, `docs/SECURITY.md`, `docs/DATA-MODEL.md`, `docs/ROADMAP.md`,
`docs/history/dev_stages/README.md`, `CONTRIBUTING.md`; исправлены устаревшие места §3/§6.3/§9.1/§9.2/§14.
В кабинете мастера добавлены формы редактирования товара и настроек мастерской.
Тесты: 174 unit, 90 e2e/integration, 24 web.

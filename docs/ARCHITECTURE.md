# Архитектура artima — как устроено сейчас

**Статус:** нормативный документ; обновляется вместе с кодом. **Срез:** 2026-12-27 (HEAD `e64df50`).
**Связанные:** [`API.md`](API.md) — HTTP-контракт, [`DATA-MODEL.md`](DATA-MODEL.md) — схема БД,
[`CONTRIBUTING.md`](../CONTRIBUTING.md) — правила, [`architecture/MVP.md`](architecture/MVP.md) —
обоснования MVP, [`architecture/TARGET-baseline-3.0.md`](architecture/TARGET-baseline-3.0.md) — цель.

## 1. Общая схема

| Что | Чем |
|---|---|
| Репозиторий | npm workspaces: `apps/api` (`art-shop-backend`), `apps/web` (`art-shop-web`); Node `>=22.12 <25` (`.nvmrc` — 24), ESM во всём |
| Backend | NestJS 12, Prisma 7.10 (`@prisma/adapter-pg`), PostgreSQL 18 + pgvector, zod, `jose`, `@node-rs/argon2`, `sharp`, AWS SDK S3 |
| Frontend | React 19, Vite 8, Tailwind 4, TanStack Query 5, react-hook-form + zod, react-router 8 |
| Стиль | модульный монолит: **модуль = будущий сервис**, владеет своей схемой БД и общается только через свой `index.ts` |
| API | база `/api` (`API_PREFIX`), JSON, деньги — целые копейки (`*Minor`), cookie `access_token` (HttpOnly, SameSite=Lax) |

Старт процесса: `apps/api/src/main.ts` → `loadConfig()` (zod) → `NestFactory.create(AppModule)` →
`setupApp()` (`apps/api/src/shared/kernel/web/setup-app.ts`): префикс, `requestId`, `cookie-parser`,
CORS, глобальные фильтры ошибок, shutdown hooks.

## 2. Слои бэкенда

```
apps/api/src/modules/<name>/
  domain/           сущности, value objects, абстрактные репозитории, порты, доменные ошибки
  application/      use-case и сервисы, DTO (zod), воркеры модуля
  infrastructure/   Prisma-реализации репозиториев, адаптеры портов (AI, sharp, jose, argon2)
  presentation/     контроллеры Nest, cookie/guard-обвязка
  index.ts          ПУБЛИЧНЫЙ контракт модуля (единственное, что видят другие модули)
  <name>.module.ts  регистрация провайдеров/контроллеров
```

Общее: `src/shared/kernel` (конфиг, ошибки, деньги, веб-обвязка, порты), `src/shared/database`
(PrismaService, UnitOfWork, ошибки Prisma), `src/shared/storage` (S3-адаптер).

Правила границ (проверяет `apps/api/.dependency-cruiser.cjs`, уровень `error`):
`no-cross-module-internals`, `no-circular`, `domain-is-pure` (без Nest/Prisma),
`prisma-not-in-domain-or-application`, `prisma-client-only-in-infrastructure`.
ESM: относительные импорты только с `.js`; Prisma Client — только из `src/generated/prisma`
(в `.gitignore`, создаётся `prisma generate`).

## 3. Модули

| Модуль | Схема БД | Ответственность | Публичный контракт (`index.ts`) |
|---|---|---|---|
| `identity` | `identity` | аккаунты, argon2id-пароли, JWT (`jose`), сессии и refresh-ротация, register/login/refresh/logout/me, выпуск cookie, админ-аккаунты (список, карточка, блокировка/разблокировка), двухфакторная проверка TOTP и резервные коды (этап 3.5) | `AuthService`, `AdminAccountService`, `MfaService`, `setAuthCookie`/`setAuthCookies`/`clearAuthCookies`, типы `Account`, `AdminAccount`, `AccountStatus`, `AuthUser`, `MfaStatusView` |
| `users` | `users` | профиль покупателя (имя, телефон, аватар) и адресная книга | `UsersService`, `AddressService`, `Profile`, `Address` |
| `shops` | `shops` | мастерская: создание, настройки, витринные мастерские, роли `SELLER`; заявка бренда v2 (мастер, машина стадий, переписка, публичный статус по токену), очередь заявок с чек-листом и Brand 360 (этап 3.2), решения куратора, онбординг-чек-лист и внутренние заметки staff; онбординг до первой продажи (этап 3.3): договор продавца, KYC/KYB через порт `VerificationProvider`, go-live review; команда бренда и права (этап 3.4): участники, приглашения, матрица «роль × действие»; отпуск, приостановка и закрытие бренда (этап 3.6); публичные сведения о бренде для PDP (этап 4.3): юрлицо, страна, значок проверки | `ShopsService`, `BrandPublicService`, `BrandApplicationService`, `ShopModerationService`, `ApplicationReviewService`, `Brand360Service`, `OnboardingService`, `ShopAccessService`, `TeamService`, `VacationService`, `Shop`, `ShopVacationView`, `BrandPublicInfo` |
| `catalog` | `catalog` | категории (дерево и CRUD из админки, витринные поля), словарь характеристик (`AttributeDefinition`/`AttributeOption`/`ProductAttribute`, этапы 1.1–1.2: публичная таксономия, админ-CRUD, валидация значений товара), фильтры листинга `attr[...]` (1.3), товары, варианты, остатки и резервы, жизненный цикл товара | `CatalogService` (карточка, листинг, `refreshSearch`), `AdminCategoryService`, `TaxonomyService`, `AdminTaxonomyService`, DTO, типы |
| `media` | `media` | presigned-загрузка, `sharp` → webp, производные `full/card/thumb`, `MediaUsage`, очистка сирот; приватные референсы визуального поиска (`purpose: SEARCH_REFERENCE`, этап 5.2) | `MediaService` (в т.ч. `syncProductMedia`, `readReference`, `deleteReference`) |
| `cart` | `cart` | корзина в БД (вошедшего и гостевая по cookie `guest_cart`), снимки для рендера, валидация доступности и цены, группы по брендам, слияние после входа (этап 6.1) | `CartService`, типы `CartView`/`CartGroupView`/`CartOwner`/`CheckoutCart` |
| `editorial` | `editorial` | редакционные подборки ARTIMA SELECTS: ручной состав, черновик и публикация; метки редакции на PDP (этап 4.3); метки «Выбор редакции» со сроком, воркер автоснятия и автоскрытия товаров из подборок (этап 4.5); витринные слоты главной и категорий с фолбэком `GET /api/home` (этап 4.6); `sitemap.xml` и `robots.txt` из БД (этап 4.7) | `EditorialService`, `SelectionService`, `StorefrontService`, `SitemapService`, `EditorialLabelService`, `EditorialMaintenanceWorker`, типы `CollectionSummary`/`CollectionView`/`AdminCollectionView`/`ProductEditorialLabel`/`AdminSelectionView`/`HomeView`/`AdminStorefrontView` |
| `community` | `community` | избранное, подписки и персональные подборки покупателя | `CommunityService`, `UserCollectionService`, `USER_COLLECTION_LIMITS`, типы `FollowsFeed`/`UserCollectionSummary`/`UserCollectionView` |
| `reviews` | `reviews` | отзывы покупателей: только после получения заказа, скрытие модератором, список для возврата и ответ бренда | `ReviewService`, типы `ReviewView`/`ReviewReplyView`/`ReviewList`/`ReviewEligibility`/`AdminReviewList`/`SellerReviewList` |
| `notifications` | `notifications` | лента событий на чтении (подписки, статусы заказов, пополнение остатка, оплата заказа бренда), настройки; транзакционные письма через outbox (ADR-0010) | `NotificationService`, `NotificationOutboxWorker`, kernel-порт `NotificationQueue`, типы `NotificationItem`/`NotificationFeed`/`NotificationPreferencesView` |
| `orders` | `orders` | checkout по мастерским, заказы, статусы, история, резервы, воркеры срока, админский список и карточка заказов (read-only); checkout-сессия (этап 6.2: шаги контакта, доставки, оплаты и проверки, согласия, налог), резервы сессии (этап 6.3), гостевой checkout и magic-link отслеживания (этап 6.5) | `CheckoutService`, `CheckoutSessionService`, `OrderService`, `GuestOrderService`, `AdminOrderService`, порт `PaymentProvider`, типы `OrderDetails`, `AdminOrderSummary`, `CheckoutSessionView`, `TrackedOrdersView` |
| `logistics` | `logistics` | профиль доставки бренда (методы, тарифы `FIX`/`PER_ITEM`/`WEIGHT`/`FREE_FROM`, зоны РФ, сроки, порог бесплатной доставки) и налоговые правила (`TaxRule`, `D-01`, заглушка `ST-04`); расчёт доставки и налога для checkout-сессии (этап 6.2) | `LogisticsService`, `quoteShippingMethod`/`quoteShippingProfile`/`calculateTax`, типы `ShippingProfileRecord`, `ShippingQuote`, `TaxCalculation` |
| `payments` | `payments` | fake-провайдер (`@Global()` композиционный корень), приём вебхуков провайдера (подпись, идемпотентность по `providerEventId`), статус платежа и доли по заказам (этап 6.4) | `FakePaymentProvider`, `PaymentService`, `PrismaPaymentRepository`, типы `PaymentStatusView`, `PaymentWebhookResult` |
| `search` | `search`, `ai` | read-model `ProductSearchDoc` (включая `attributes` словаря), эмбеддинги, гибридный поиск (FTS + вектор, RRF), разбор запроса и чипы атрибутов (этап 5.1), подсказки, «похожие» с диверсификацией брендов (этап 5.2), визуальный поиск по фото (этап 5.2: признаки кадра, эмбеддинг, референс с TTL), fair exposure и обратная связь (этап 5.3: диверсификация брендов, квота новых брендов, консоль качества с метриками, срезами, golden set и словарём синонимов), история AI и приватность (этап 5.4: запросы и референсы пользователя, согласие на обучение), рекомендации, сигналы; `SearchCategory` с активностью/порядком — скрытые ветки исключены из выдачи (1.3); схема `ai`: `SearchQuery` (TTL, владелец, итог выдачи), `SearchSynonym`, `SearchFeedback`, `ImageReference`, `SearchQualitySnapshot`, `SearchGoldenQuery` | `SearchService`, `SearchQualityService`, `AiHistoryService`, `VisualSearchService`, `SearchProjection`, `RecommendationService`, `EmbeddingQueue`, `EmbeddingWorker`, `SearchMaintenanceWorker`, порты `ImageAnalyzer`/`ImageModerationPort` |
| `platform` | `platform` | настройки без релиза (`PlatformSetting`), идемпотентность (`IdempotencyRecord`) | `PlatformSettingsService`, `IdempotencyService` |
| `health` | — | liveness/readiness (`SELECT 1`) | `HealthService` |

Зависимости между модулями (только через `index.ts`):
`cart` → `catalog`, `search`, `shops`; `catalog` → `search`, `shops`, `media`;
`editorial` → `catalog`, `shops`, `identity`; `community` → `catalog`, `shops`;
`reviews` → `orders`, `users`, `catalog`, `shops`;
`notifications` → `catalog`, `community`, `orders` (только публичные порты, ADR-0004);
`orders` → `cart`, `catalog`, `logistics`, `platform`, `search`, `shops` (+ `PaymentProvider` из глобального
`payments`); `payments` → `orders` (`OrderService`: вебхук переводит заказ в `PAID`/`CANCELLED`,
этап 6.4 — обратной зависимости нет, `orders` видит только порт); `search` → `platform`, `shops`, `media` (+ kernel-порты `SearchTaxonomyPort` и
`CollectionSearchPort`, этап 5.1; `AuthService` из глобального `identity` — согласие на обучение
моделей, этап 5.4); `shops` → `identity`, `media`; `identity` → `users` (+ kernel-порт
`GuestOrdersPort` из глобального `OrdersPortsModule` — привязка гостевых заказов, этап 6.5).
Постановка писем идёт через kernel-порт `shared/kernel/notifications` (`NotificationQueue`):
модуль `notifications` реализует его и помечен `@Global()`, поэтому `identity` (и позже
`orders`) не импортируют `notifications` — иначе получился бы цикл
`notifications → catalog → shops → identity`.
Обратный вопрос — «есть ли у товара заказы» (этап 2.5) — идёт через kernel-порт
`shared/kernel/orders` (`ProductOrdersPort`): реализация `orders.ProductOrdersService`
зарегистрирована глобальным `OrdersPortsModule` (по образцу `PaymentsModule`), поэтому
`catalog` не импортирует `orders` — иначе цикл `orders → catalog`.
Brand 360 (этап 3.2) читает чужие схемы так же — через kernel-порты: `BrandCatalogPort`
(сводка товаров бренда) и `CategoryLookupPort` (названия и риск-категории заявки) из
`shared/kernel/catalog` с глобальным `CatalogPortsModule`, `BrandOrdersPort` (сводка заказов)
из `shared/kernel/orders` в `OrdersPortsModule`. `shops` не импортирует `catalog` и `orders`.

Права команды бренда (этап 3.4) проверяет `ShopPermissionGuard` из kernel: он спрашивает
порт `ShopAccessResolver` (`shared/kernel/shops`), реализация — `shops.ShopAccessService`,
зарегистрированная глобальным `ShopsPortsModule`. Поэтому `catalog`, `orders` и `reviews`
помечают хендлеры `@ShopPermission('CATALOG', 'FULL')` и не импортируют `shops` — иначе
получился бы цикл `shops → catalog → shops`. Матрица «роль × действие» живёт в домене
`shops/domain/shop-permissions.ts`; владелец — `Shop.ownerUserId`, остальные роли — в
`shops.ShopMember`. `ShopsService.getMyShop` находит бренд и владельцу, и участнику.

Отпуск и закрытие бренда (этап 3.6) — правила в домене `shops/domain/vacation.ts`, наружу из
`shops/index.ts` отдаются `isShopStorefrontVisible`, `describeShopVacation`, `shopAcceptsOrders`,
`assertShopAcceptsOrders`, `shopShiftShipDate`, `shopExtraLeadDays`: ими пользуются `catalog`,
`cart`, `orders`, `community` и `search`, не читая `shops.Shop`. Расчёты сроков и SLA
(сдвиг на окно отпуска) вынесены в kernel `shared/kernel/schedule/vacation.ts`, чтобы домены
модулей не импортировали друг друга. Проверка «остались ли открытые заказы» для закрытия идёт
через kernel-порт `BrandOrdersPort` (`openOrdersCount`). Приостановленный бренд на витрине —
`410 SHOP_SUSPENDED` (`SYS-10`), в каталоге, поиске и подписках он исключён.

Карточка товара (этап 4.3) считает расчётную доставку через kernel-порт
`shared/kernel/logistics` (`DeliveryEstimator`): до этапа 6.2 провайдер — заглушка
`StubDeliveryEstimator` (`ST-16`: обработка 1 день, транзит 3–7 дней, без регионов и ФИАС),
зарегистрирована в `CatalogModule`. Юрлицо продавца, страну и значок «Бренд проверен ARTIMA»
отдаёт `shops.BrandPublicService` (одобренная заявка + `VerificationCase`), `catalog` читает их
через публичный `shops/index.ts`. Метка редакции на PDP (`PDP-22`) — публичный
`GET /api/collections/product/:productId` модуля `editorial`: `catalog` не импортирует
`editorial`, иначе получился бы цикл `editorial → catalog`.

Метка «Выбор редакции» в плитке листинга (этап 4.5, `CAT-08`) идёт обратным путём — через
kernel-порт `shared/kernel/editorial` (`EditorialLabelPort`): реализация
`editorial.EditorialLabelService` зарегистрирована глобальным `EditorialPortsModule` (по образцу
`CatalogPortsModule`), поэтому `catalog` не импортирует `editorial`. Сбой порта листинг не ломает:
метка просто не показывается. Директория брендов и «новые бренды» (`PUB-07`, `PUB-14`) получают
категории и мини-витрины через `BrandCatalogPort` (`brandCategories`, `brandShowcase`), а значок
проверки — из `VerificationCaseRepository.listVerifiedShopIds`.

Разбор поискового запроса (этап 5.1) читает чужие данные так же — через kernel-порты:
`SearchTaxonomyPort` (`shared/kernel/catalog`, реализация `catalog.SearchTaxonomyService` в
`CatalogPortsModule`) отдаёт видимые категории и активный словарь характеристик с синонимами,
`CollectionSearchPort` (`shared/kernel/editorial`, реализация `editorial.CollectionSearchService`
в `EditorialPortsModule`) — опубликованные подборки для секции «Подборки и материалы».
Поэтому `search` не импортирует `catalog` и `editorial` — иначе получились бы циклы
`catalog → search` и `editorial → catalog → search`. Бренды для секции и подсказок даёт
публичный `shops.BrandDirectoryService.searchBrands` (модуль `shops` уже в зависимостях `search`).

Визуальный поиск (этап 5.2) файлы не читает сам: `search` вызывает публичный `MediaService`
(`completeUpload`, `readReference`, `syncReferenceMedia`, `deleteReference`) — циклов нет,
`media` не зависит ни от одного модуля. Признаки кадра считает порт `ImageAnalyzer`
(`SharpImageAnalyzer`: средний цвет, яркость, насыщенность, ориентация), проверку файла —
порт `ImageModerationPort` (заглушка `FakeImageModeration`, `ST-12`: формат, минимальная
сторона, пропорции; ML-детект контента появится с сервисом модерации, `D-09`). Вектор
референса живёт в том же пространстве, что `search.ProductEmbedding`, поэтому выдача идёт
существующим `searchByVector`, а при недоступном провайдере — `searchByText` по цвету
(`degraded: true`). Гостевая сессия — kernel-хелпер `shared/kernel/web/guest-session.ts`

Fair exposure (этап 5.3) — чистый домен `search/domain/fair-exposure.ts`: после гибридного
ранжирования `SearchService` применяет ограничения по бренду (≤2 подряд, ≤4 в топ-24) и квоту
новых брендов (15–20 % топ-24; id новых брендов даёт `shops.BrandDirectoryService.listNewBrandIds`).
Режим наличия не штрафуется, продвижение на органику не влияет, поиск по названию бренда
ограничения не применяет. Метрики `ADM-33` считает `SearchQualityService` по `ai.SearchQuery`
(`resultCount`, `shownShopIds`) и `ai.SearchFeedback`; `NDCG@10` — домен `search/domain/ndcg.ts`
по golden set в БД (`ai.SearchGoldenQuery`), срезы — `ai.SearchQualitySnapshot`. История AI
(этап 5.4) — `AiHistoryService`: запросы и референсы пользователя, удаление вместе с файлом и
вектором через `MediaService`; согласие на обучение хранит `identity.Account.aiTrainingOptIn`
(читается через публичный `AuthService`).
(cookie `guest_session`, `httpOnly`, `SameSite=Lax`); владелец файла у гостя —
`guest:<sessionId>` в `media.MediaAsset.ownerUserId`.

## 4. Владение данными

- каждая схема принадлежит одному модулю; межмодульные ссылки — `String`-id без `@relation`;
- **runtime-код не читает и не пишет чужие схемы**. Владелец отдаёт снимок публичным портом:
  `catalog` → `SearchProjection.apply` / `refreshSearch`; `catalog` → `MediaService.syncProductMedia`;
  `cart`/`orders` → `RecommendationService.replaceCartSignals` / `markOrdered`;
- `search-schema-isolation.spec.ts` падает, если runtime-код `search` содержит SQL к
  `"catalog".`, `"cart".`, `"orders".`;
- maintenance-воркер живёт в модуле-владельце и чистит только свои таблицы;
- кросс-модульные команды идемпотентны и не требуют общей транзакции (остаток долга —
  `orders` передаёт свой `tx` в `catalog.reserve/commit/release/restock`, см. `docs/ROADMAP.md`).

## 5. Ключевые механики

- **Деньги** — `Int` в копейках, суффикс `Minor`, `Decimal`/float запрещены (`shared/kernel/money.ts`).
- **Ошибки** — единый конверт `{ code, message, details?, requestId }`; доменные ошибки →
  `DomainErrorFilter`, остальные → `UnknownExceptionFilter` без стека. Реестр кодов — `docs/API.md`.
- **Адреса (`slug`)** — при создании необязательны у товара, категории, бренда и подборки:
  общий генератор `shared/kernel/slug.ts` строит адрес из названия (транслит в латиницу,
  `a-z0-9-`), лимиты и запасной адрес задаются правилами — товар/категория/подборка 3–120
  (`tovar`/`tovar`/`podborka`), бренд 3–60 (`brend`, формат `Shop_slug_format_chk`). Занятый
  адрес получает `-2`, `-3`… (после 20 попыток — случайный хвост); гонку ловит unique-индекс
  с повтором до 3 раз. Явно переданный `slug` валидируется и при занятости даёт `409`
  (`SLUG_TAKEN`, `PRODUCT_SLUG_TAKEN`, `COLLECTION_SLUG_TAKEN`). После создания `slug` не
  меняется; в интерфейсе поля «Адрес» нет — его не спрашивают ни у бренда, ни у админа.
- **Аутентификация** — argon2id, access-JWT HS256 в `httpOnly` cookie (15 минут `JWT_ACCESS_TTL`),
  роли в токене; создание мастерской перевыпускает access-cookie с ролью `SELLER`. Сессии
  серверные: `identity.Session` хранит sha256-хеш refresh-токена, `POST /api/auth/refresh` ротирует
  пару и отзывает семейство при повторе старого токена; `logout` отзывает сессию.
  CSRF — double-submit (`csrf_token` cookie + `x-csrf-token`), rate limit — fixed-window в памяти
  процесса (`RATE_LIMIT_*`). Оба гарда глобальные (`shared/kernel/web`), подключаются в `setupApp`.
- **2FA** (этап 3.5, `ACCF-04`, `AUTH-06`) — TOTP RFC 6238 в домене `identity`
  (`domain/totp.ts`, `node:crypto`, заглушка `ST-15`): секрет шифруется AES-256-GCM
  (`MfaSecretCipher` → `AesGcmMfaSecretCipher`), резервные коды — sha256-хеши с одноразовым
  списанием. При включённой проверке `login` не выдаёт сессию, а возвращает короткий
  challenge-JWT (`MfaChallengeTokens` → `JoseMfaChallengeTokens`, `purpose = mfa_challenge`);
  `TokenIssuer.verify` такие токены отклоняет, поэтому access-cookie из challenge не собрать.
  Требование по ролям (`MFA_ENFORCED_ROLES`, `D-16`) проверяет kernel-гард `MfaGuard` с
  декоратором `@RequireMfa()`: роль берётся из principal и из `request.shopAccess`; без
  включённой 2FA критичный маршрут отвечает `403 MFA_REQUIRED`. Сейчас помечены все
  `/api/admin/*`; `request.shopAccess` в гарде — зацепка для `/api/studio/payouts` (этап 9.6).
  `IdentityAccessTokenVerifier` кладёт в principal `mfaEnabled` из БД, так что включение и
  отключение проверки действуют сразу, без перевыпуска токена.
- **Checkout** — требует `Idempotency-Key`; один заказ на мастерскую, снимки цен и контактов,
  резерв остатков в той же транзакции, номер `HM-YYYY-NNNNNN`; статусы
  `PENDING_PAYMENT → PAID → SHIPPED → COMPLETED`, отмена из `PENDING_PAYMENT` и `PAID`.
  Корзина остатки не бронирует — резерв создаётся только на checkout. Просрочка
  (`PAYMENT_TTL_MINUTES`, 15 минут) отменяет заказ и снимает резерв; пока резерв активен,
  товар недоступен другим покупателям, а позиция в их корзине помечается `isAvailable: false`.
- **Корзина** (этап 6.1) — владелец это `CartOwner`: вошедший (`Cart`) или гость по токену из
  cookie `guest_cart` (`GuestCart`, в БД только SHA-256 хеш, срок `GUEST_SESSION_TTL_DAYS`).
  `GET /api/cart` валидирует позиции по каталогу и брендам (`CRT-03`): доступность, изменение
  цены (`priceMinorAdded` против текущего снимка, `E-04`), отпуск и приостановка бренда; ответ
  несёт группы по брендам, предупреждение о разделении заказа (`CRT-07`) и список изменений.
  После входа `POST /api/cart/merge` суммирует дубли в пределах остатка и удаляет гостевую
  корзину; неподтверждённое изменение цены блокирует checkout (`409 PRICE_CHANGED`).
- **Оплата** — `PAYMENT_PROVIDER=fake`: `PAYMENT_FAKE_MODE=auto|manual`, UI-режим
  `PAYMENT_FAKE_UI=dev|sbp` (`/dev/pay/:id`, `/pay/sbp/:id`); в БД провайдер всегда `fake`.
  `NODE_ENV=production` с fake-оплатой не стартует (`loadConfig`).
- **Онбординг бренда** (этап 3.3) — чек-лист из девяти шагов (`STU-02`) считается из фактов
  бренда (`onboarding-progress.ts`) и сохраняется в `shops.OnboardingChecklist`; договор
  продавца версионируется (`AgreementDocument` + `SellerAgreement`), новая активная версия
  снова открывает шаг `AGREEMENT`. KYC/KYB идёт через порт `VerificationProvider`
  (`shops/domain/ports`): заглушка `FakeVerificationProvider` (`ST-03`,
  `VERIFICATION_FAKE_MODE=auto|manual`, в БД провайдер всегда `fake`) в `auto` подтверждает
  сразу, в `manual` ждёт `action` в `POST /api/studio/verification/refresh`. Go-live
  (`POST /api/studio/go-live`) требует договора и `VERIFIED`, иначе `409 ONBOARDING_INCOMPLETE`;
  `NODE_ENV=production` с fake-верификацией не стартует (`loadConfig`).
- **Медиа** — `POST /api/media/uploads` → `PUT` в S3 → `POST /api/media/:id/complete`
  (`HEAD`-проверка, `sharp` → webp `full ≤ 2000` / `card 800` / `thumb 320`, исходник удаляется);
  привязки — `media.MediaUsage`; `DELETE /api/media/:id` → `409 MEDIA_IN_USE`, если файл в галерее.
  `catalog.ProductImage.mediaId` — межмодульная ссылка без FK; ответ продавца отдаёт `imageMediaIds`,
  чтобы кабинет бренда правил галерею, не теряя привязки.
  Хранилище — адаптер за портом `ObjectStorage`: `MEDIA_STORAGE=auto` выбирает S3, если он настроен,
  иначе локальный диск (`LocalDiskObjectStorage`): загрузка идёт `PUT` в API по подписанной HMAC-ссылке,
  производные раздаёт `GET /api/media/files/*`. Локальный режим — для разработки и одного инстанса.
- **Поиск** — документ товара (`ProductSearchDoc`) с `document`/`sourceHash`/`sourceVersion`;
  вектор `vector(1024)` (`embed-5-fast`) в `ProductEmbedding`; точный перебор по косинусу;
  товары без вектора (ещё не обработаны воркером) добираются FTS-выдачей по словам запроса
  и идут первыми, затем выдача обрезается по `limit`;
  при недоступном AI — FTS `to_tsvector('russian', document)` и `degraded: true`;
  «похожие» считаются по сохранённому вектору, порог — `platform.PlatformSetting.similar_threshold`.
- **Листинг витрины** (этап 4.2, `CAT-01…CAT-06`) — `GET /api/listings` в `catalog`:
  фильтры раздела (`category`/`sub`), бренда и города (через публичный API `shops`),
  наличия, срока отправки (`COALESCE(leadTimeDays, productionDaysMax, 0)`), цены, тегов и
  характеристик; сортировки `recommended` (продажи, затем свежесть), `new`, `price_asc`,
  `price_desc`, `fast_shipping`; keyset-курсор `v3` для составных ключей. Выдача, счётчик
  `total` и фасеты (категории, бренды, города, режимы наличия, корзины срока, опции
  характеристик) считаются одним набором условий `listingWhere`; каждый фасет — без
  собственного фильтра. Фасеты считает `catalog` по своим таблицам, проекция `search`
  остаётся для текстового и векторного поиска.
- **Рекомендации** — сигналы `search.UserInteraction` (`VIEW`/`CART`/`ORDER` = 1/2/3, окно 50
  товаров за 30 дней) и `search.UserProductSignal`; холодный старт — популярное по
  `salesCount`/`publishedAt` с `degraded: true`.
- **Избранное и подписки** — `community.Favorite` (`@@id([userId, productId])`) и
  `community.BrandFollow` (`@@id([userId, shopId])`) без FK; `PUT`/`DELETE` идемпотентны
  (`createMany skipDuplicates` / `deleteMany`), видимость товара проверяет
  `CatalogService.getListItemsByIds`, бренда — `ShopsService.getShopsByIds` + `ACTIVE && !isHidden`.
  Лента подписок — `CatalogService.listNewestByShops` (до 24 новинок, `publishedAt DESC`),
  данные брендов добавляет `toListItems` через `shops`.
- **Отзывы** — `reviews.Review` (`@@unique([authorUserId, productId])`, `CHECK rating 1..5`,
  `authorName` — снимок первой буквы имени) и `ReviewModerationEvent`; право на отзыв даёт
  `OrderService.findCompletedPurchase` (`COMPLETED`-заказ покупателя с товаром, свежий по
  `completedAt DESC NULLS LAST`), видимость товара — `CatalogService.getListItemsByIds`.
  Публичная выдача и `average` считаются только по `VISIBLE`; правка автором статус не
  меняет, скрытие/возврат пишут событие в одной транзакции. Список модерации
  (`GET /api/admin/reviews`, этап 3 «Демо v2») читает `Review` по `status` keyset-курсором
  `(updatedAt, id)` с последним событием и подставляет названия товара/бренда через
  `CatalogService.getListItemsByIds` и `ShopsService.getShopsByIds` (у скрытого товара
  `productTitle: null`).

## 6. Фоновые процессы

Все воркеры живут в процессе API и отключаются переменными окружения:

| Воркер | Модуль | Что делает | Env |
|---|---|---|---|
| `EmbeddingWorker` | `search` | забирает `EmbeddingJob` (`SKIP LOCKED`, пачка 5, интервал 2 с), считает эмбеддинг, 5 попыток → `FAILED` | `EMBEDDING_WORKER_ENABLED` |
| `SearchMaintenanceWorker` | `search` | TTL сигналов интереса, завершённых задач эмбеддинга, разборов запросов (`ai.SearchQuery`) и референсов визуального поиска (`ai.ImageReference` вместе с файлом, этап 5.2) | `SEARCH_MAINTENANCE_WORKER_ENABLED`, `MAINTENANCE_INTERVAL_MINUTES`, `AI_IMAGE_CLEANUP_BATCH` |
| `OrderExpiryWorker` | `orders` | отменяет `PENDING_PAYMENT` старше `PAYMENT_TTL_MINUTES` (15 минут), освобождает резервы | `PAYMENT_EXPIRY_WORKER_ENABLED` |
| `ReservationSweeper` | `orders` | закрывает истёкшие checkout-сессии (`EXPIRED`) и снимает их резервы (`RELEASED`), освобождает «осиротевшие» истёкшие брони (этап 6.3) | `PAYMENT_EXPIRY_WORKER_ENABLED` |
| `OrderMaintenanceWorker` | `orders` | чистит старые `Checkout` без заказов | `ORDER_MAINTENANCE_WORKER_ENABLED` |
| `MediaCleanupWorker` | `media` | удаляет незавершённые и осиротевшие файлы | `MEDIA_CLEANUP_WORKER_ENABLED` |
| `ProductPublishWorker` | `catalog` | публикует черновики с наступившим `Product.scheduledPublishAt` (пачка 50, интервал 60 с); неактивный бренд оставляет дату до следующего тика | `PRODUCT_PUBLISH_WORKER_ENABLED` |
| `PlatformMaintenanceWorker` | `platform` | логирует переходы режима обслуживания и удаляет окна, закончившиеся более 30 дней назад (состояние задаётся временем окна, а не записью) | `PLATFORM_WORKER_ENABLED` |
| `NotificationOutboxWorker` | `notifications` | забирает `PENDING`-письма (`SKIP LOCKED`, пачка `NOTIFICATION_BATCH_SIZE`, интервал 60 с), рендерит шаблон и отдаёт в `MailSender`; ошибки транспорта — экспоненциальный повтор, после лимита — `FAILED` + `NotificationLog` | `NOTIFICATION_WORKER_ENABLED`, `NOTIFICATION_MAX_ATTEMPTS`, `NOTIFICATION_RETRY_BASE_SECONDS` |
| `EditorialMaintenanceWorker` | `editorial` | снимает просроченные метки «Выбор редакции» (`ACTIVE → EXPIRED`, `D-17`) и убирает из подборок недоступные товары (`CAT-16`); автору метки и куратору подборки ставится письмо через outbox | `EDITORIAL_WORKER_ENABLED`, `EDITORIAL_SELECTION_TTL_DAYS` |

Ретеншены: `USER_INTERACTION_RETENTION_DAYS`, `EMBEDDING_JOB_RETENTION_DAYS`,
`CHECKOUT_RETENTION_DAYS`, `MEDIA_PENDING_RETENTION_MINUTES`, `MEDIA_READY_ORPHAN_RETENTION_HOURS`.

## 6.1 Флаги и системные поверхности

1. **Флаги — данные, а не конфиг процесса.** `platform.FeatureFlag` (`key`, `enabled`, `scope`,
   `version`, `comment`) меняется админкой; витрина читает их через `GET /api/system/status` и
   скрывает неготовые блоки (`useFlag` в `app/SystemFlagsProvider`). Новый флаг добавляется
   миграцией/сидом: ключ — часть контракта, а не пользовательский ввод.
2. **Баннер — одна запись** (`platform.SystemBanner`, `id = 'default'`); период задаёт показ,
   текст и уровень приходят в том же статусе и рендерятся `ui/SystemBanner` в шапке.
3. **Обслуживание — окна, а не флаг процесса.** `platform.MaintenanceWindow` (начало, конец,
   сообщение) действует по времени, поэтому включение и выключение не требуют деплоя и записи
   в БД. Проверку делает глобальный `MaintenanceInterceptor` (`modules/platform`) через
   `APP_INTERCEPTOR`: он идёт после гардов и потому знает роли. Изменяющие запросы не-staff
   получают `503 MAINTENANCE_ACTIVE` + `Retry-After`; чтение и маршруты `/health`, `/auth`,
   `/system` проходят всегда. Проверка кэшируется на 5 секунд.
4. **Воркер `PlatformMaintenanceWorker`** логирует переходы режима и чистит окна старше 30 дней;
   состояние он не «включает» — это делает время.
5. **Web реагирует на `503` как на событие.** `api/client.ts` при коде `MAINTENANCE_ACTIVE`
   отправляет `artima:maintenance`, `AppLayout` уводит на `/maintenance` (`SYS-06`), а
   конкретная форма не показывает красную ошибку.

## 6.2 Транзакционные письма (outbox)

1. **Письмо — следствие транзакции, а не её участник.** Владелец события пишет строку в
   `notifications.NotificationOutbox` в своей транзакции через kernel-порт `NotificationQueue`
   (`identity` передаёт `tx` регистрации, ADR-0010). Отправка — только после коммита.
2. **Прямых отправок нет.** `MailSender` (`notifications/domain/ports`) получает только
   `NotificationOutboxWorker`; сервисы приложения его не видят. `FileMailSender` (`ST-01`,
   `MAIL_TRANSPORT=file`) пишет `.mail/*.eml` и открывается почтовым клиентом; SMTP/API-адаптер
   появится после `D-09`, домен и шаблоны не изменятся.
3. **Идемпотентность.** `NotificationOutbox.idempotencyKey` уникален (`auth.welcome:<userId>`);
   `INSERT ... ON CONFLICT DO NOTHING` возвращает `queued: false` вместо второго письма.
4. **Шаблоны версионируются.** `NotificationTemplate` (`code`, `channel`, `version`, `subject`,
   `body`, `variables[]`, `isActive`); рендер — подстановка только объявленных переменных,
   `webUrl` добавляет воркер. Отсутствие шаблона или данных — сразу `FAILED`: ретрай такого не
   исправляет, поэтому «молчаливых потерь» нет.
5. **Захват с арендой.** `UPDATE ... FOR UPDATE SKIP LOCKED` увеличивает `attempts` и уводит
   `runAfter` на 10 минут: упавший процесс не теряет письмо, второй инстанс не берёт ту же
   строку. Ошибки транспорта повторяются с экспоненциальной задержкой, лимит —
   `NOTIFICATION_MAX_ATTEMPTS`, после него `FAILED` + `NotificationLog`.
6. **Настройки каналов отдельно от ленты.** `NotificationPreference` (`userId`, `type`,
   `channel`, `enabled`) отвечает только за внешние каналы; транзакционные типы не отключаются
   (`409 TRANSACTIONAL_TYPE_LOCKED`), маркетинг без согласия не включается
   (`409 MARKETING_CONSENT_REQUIRED`, `D-03`). Настройки ленты остаются в
   `NotificationSetting` — типы там разные (источники событий против кодов матрицы §5.17).

## 7. Конфигурация

`process.env` читается только в `apps/api/src/shared/kernel/config/index.ts` и `prisma.config.ts`.
Схема zod проверяет значения на старте и падает с понятной ошибкой. Полный список переменных —
`apps/api/.env.example` (смысл и дефолты — в комментариях там же). Транзакционные письма
настраиваются группами `MAIL_*` (`MAIL_TRANSPORT=file`, `MAIL_FROM`, `MAIL_OUTBOX_DIR`) и
`NOTIFICATION_*` (воркер, пачка, лимит попыток, база задержки). Верификация бренда —
`VERIFICATION_PROVIDER=fake` и `VERIFICATION_FAKE_MODE=auto|manual` (этап 3.3).

## 8. Фронтенд

```
apps/web/src/
  api/        fetch-клиент (cookie), типы контрактов (*-types.ts), модули эндпоинтов
  app/        App.tsx (роутинг), AppLayout, paths (публичные адреса), LegacyRedirects,
              session, query-client, RequireAuth, RequireRole, SystemFlagsProvider
  features/   account, admin, auth, cart, catalog, community, home, not-found,
              notifications, orders, product, profile, recommendations, reviews,
              search, selects, seller, shop, static, system, taxonomy
  ui/         общие компоненты (Container, Button, icons, Logo, Chip, Badge, PageState,
              SystemPage, Breadcrumbs, SkipLink, CookieConsent, OfflineNotice, Seo)
  lib/        деньги, даты, разбор адресов {slug}-{id}, SEO-теги (seo.ts)
  test/       setup для Testing Library
```

- типы ответов синхронизируются с бэкендом **вручную** (`src/api/*-types.ts`), OpenAPI в MVP нет;
- запросы идут на `/api` через прокси Vite (`VITE_API_PROXY_TARGET`, по умолчанию
  `http://localhost:3000`), поэтому cookie остаётся same-origin;
- SEO-теги (`title`, `description`, canonical, `robots`, OG/Twitter) ставит `ui/Seo` на клиенте
  по правилам `lib/seo.ts`; `sitemap.xml` и `robots.txt` отдаёт API из БД (этап 4.7);
- маршруты и особенности страниц — в [`apps/web/README.md`](../apps/web/README.md).

## 9. Проверки и тесты

Команды — в [`README.md`](../README.md), детали — в [`TESTING.md`](TESTING.md).
Коротко: `npm run check:all` = `api:check` (eslint → depcruise → tsc → unit → e2e/integration)
+ `web:check` (eslint → tsc → vitest). E2E/интеграция идут на отдельной БД `art_shop_test`
(`TEST_DATABASE_URL`), внешние сервисы заменены фейками.

## 10. Чего в системе нет (осознанно)

Реального платёжного провайдера и вебхуков, возвратов (`REFUNDED`), сброса пароля и
подтверждения email, распределённого rate limit (сейчас счётчики в памяти процесса),
выплат, структурированных логов (pino), браузерных e2e.

Базовые security headers API (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`,
`Referrer-Policy`, `Permissions-Policy`) выставляет `securityHeadersMiddleware` в `setupApp`;
CSP и HSTS — на reverse proxy (`docs/DEPLOYMENT.md` §5).

Отзывы (включая раздел `/admin/reviews`: список скрытых и возврат), категории (раздел
`/admin/categories` и `/api/admin/categories`: создание, переименование, перенос, порядок и
удаление пустых), покупатели (раздел `/admin/buyers` и `/api/admin/accounts`: поиск по email,
фильтры, карточка с профилем, блокировка/разблокировка), заказы (раздел `/admin/orders` и
`/api/admin/orders`: поиск по номеру, фильтры, карточка с позициями и историей — только чтение),
роли команды и админка `/admin` (бренды, товары, отзывы, покупатели, заказы, категории,
подборки, команда) в системе есть; кабинет бренда редактирует галерею и категорию товара после
создания и ведёт заказы через seller-маршруты (детали и отмена — `GET /api/seller/orders/:id`,
`POST .../cancel`).
Мутаций статусов и денег из админки нет: заказы доступны только в режиме чтения (этап 6
«Демо v2»). Цикл «Демо v2» закрыт по коду и автоматике (этапы 0–7); ручная приёмка по
`docs/DEMO.md` остаётся за владельцем. План и отчёты —
[`docs/product/demo-v2-plan.md`](product/demo-v2-plan.md).
Refresh-сессии, CSRF и rate limit на инстанс сделаны в Gate 2 (см. `docs/ROADMAP.md`).

Текущее состояние и активный этап — [`docs/STATUS.md`](STATUS.md): цикл «Кабинеты v1» закрыт
(этап 5 «аналитика» отложен), активна программа [`product/product-map-plan-v1.md`](product/product-map-plan-v1.md).
Реализовано: кабинет покупателя (`/account`, адреса, персональные подборки, лента уведомлений),
инструменты бренда (массовые операции, копирование, отложенная публикация, ответы на отзывы);
архитектурные решения — ADR-0004 и ADR-0005. Модуль `analytics` не создан.


# Карта данных (Gate 0)

Источник истины — `apps/api/prisma/schema/*.prisma`. Ниже — обзор для нового разработчика.
В БД 10 схем: `identity`, `users`, `media`, `shops`, `catalog`, `cart`, `orders`,
`payments`, `search`, `platform`.

| Схема | Таблицы | Назначение |
|---|---|---|
| `identity` | `Account`, `AccountRole` | аккаунт по email, argon2id-хеш пароля, роли `BUYER`/`SELLER`/`ADMIN` |
| `users` | `Profile` | имя, телефон, аватар |
| `media` | `MediaAsset`, `MediaDerivative` | исходник и webp-производные `full/card/thumb` |
| `shops` | `Shop` | мастерская, доставка/самовывоз, контакты |
| `catalog` | `Category`, `Product`, `ProductVariant`, `ProductImage`, `StockReservation`, `StockMovement` | каталог, остатки, резервы, галерея |
| `cart` | `Cart`, `CartItem` | корзина и снимки для рендера |
| `orders` | `Checkout`, `Order`, `OrderItem`, `OrderStatusHistory` | checkout, заказы по мастерским, история |
| `payments` | `PaymentDeal`, `Payment` | сделка и платёж (fake-провайдер) |
| `search` | `ProductSearchDoc`, `ProductEmbedding`, `EmbeddingJob`, `SearchCategory`, `UserInteraction`, `UserProductSignal` | поиск, векторы, категории и сигналы рекомендаций |
| `platform` | `PlatformSetting`, `IdempotencyRecord` | настройки без релиза, идемпотентность |

## Ключевые инварианты

- деньги — `Int` в копейках, суффикс `Minor`; `Decimal` запрещён;
- `Account.passwordHash` — argon2id; `NULL` только у аккаунтов до Gate 0 (вход невозможен
  до сброса/пересоздания);
- межмодульные ссылки — `String` id без `@relation`; runtime-SQL не читает чужие схемы,
  владелец данных отдаёт снимок публичным портом (`SearchProjection.apply`, `syncProductMedia`);
- `Product.priceFromMinor` — минимум по активным вариантам, пересчитывается при правке;
- `reservedQty` не больше `stockQty`; безлимит (`stockQty = null`) не имеет резерва;
- одна обложка на товар (частичный уникальный индекс), ровно один из
  `ProductImage.mediaId`/`externalUrl`;
- `Order` хранит снимки сумм, комиссии, контактов и способа получения;
- переходы статусов — условный `UPDATE` + `OrderStatusHistory`;
- `ProductEmbedding.embedding` — `vector(1024)`, размерность сверяется с конфигом на старте;
- `IdempotencyRecord` уникален по `(scope, key)`, TTL 24 часа, «выполняется» — `statusCode = 0`.

## Категории и коллекции

Схема не менялась: дерево категорий — данные `apps/api/scripts/seed-categories.mjs`.
Верхний уровень artima (ровно пять групп): `odezhda` («Одежда и аксессуары»), `dom`
(«Товары для дома и рабочего пространства»), `personalizaciya` («Кастомизируемые и
персонализированные товары»), `povsednevnost` («Эстетичные товары для повседневности»),
`kollektsionnoe` («Коллекционные и лимитированные серии»). Подкатегории и `path`
пересчитываются тем же скриптом.

Перепривязка категорий сохраняет товары: `sumki`, `ukrasheniya`, `chokery-i-cepochki` входят в `odezhda`,
`znachki-i-nashivki` — в `kollektsionnoe`, `bloknoty` — в `personalizaciya`, `kancelariya` —
в `povsednevnost`. Устаревшие `aksessuary`, `kartiny-i-postery`, `dekor` удаляются: прямые
товары сначала переносятся в fallback (`odezhda` или `dom`), поэтому сирот не остаётся.
Переименование `dom-i-interer → dom` делается `UPDATE` на месте.

Кураторские коллекции — **теги** `Product.tags`: `лимит`, `кастом`, `ручная работа`.
Отдельных полей `isLimited`/`isCustomizable` в MVP нет; это осознанное упрощение,
задел на будущую миграцию.

## Статусы

| Где | Значения |
|---|---|
| `AccountStatus` | `ACTIVE`, `BLOCKED`, `DELETED` |
| `ShopStatus` | `DRAFT`, `ACTIVE`, `SUSPENDED`, `CLOSED` |
| `ProductStatus` | `DRAFT`, `PUBLISHED`, `ARCHIVED` |
| `ReservationStatus` | `ACTIVE`, `COMMITTED`, `RELEASED`, `EXPIRED` |
| `OrderStatus` | `PENDING_PAYMENT`, `PAID`, `SHIPPED`, `COMPLETED`, `CANCELLED`, `REFUNDED` |
| `PaymentStatus` | `CREATED`, `REQUIRES_ACTION`, `SUCCEEDED`, `FAILED`, `CANCELLED` |
| `EmbeddingJobStatus` | `PENDING`, `RUNNING`, `DONE`, `FAILED` |

## Не реализовано в схеме/коде

- `ProductStatus.ARCHIVED` и `Product.isHidden` — **API есть** (этап 11:
  `publish`/`unpublish`/`archive`/`restore` и `PATCH .../visibility`), в UI кабинета мастера
  статусных кнопок и скрытия пока нет — только публикация;
- `Shop.isHidden` — ни API, ни UI: поле читается (скрытая мастерская не попадает на витрину),
  но выставить его нечем;
- `CheckoutStatus.FAILED` используется только как задел; `MediaStatus.UPLOADED/DELETED`
  не выставляются; `OrderStatus.REFUNDED` не достигается;
- `RefreshSession`/семейства refresh-токенов появятся в Gate 2; СБП — UI-режим,
  `Payment.provider` остаётся `fake`.

Это осознанные заделы Gate 0, а не рабочие сценарии (см. `docs/ROADMAP.md`).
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
| `search` | `ProductSearchDoc`, `ProductEmbedding`, `EmbeddingJob`, `UserInteraction` | поиск, векторы, сигналы рекомендаций |
| `platform` | `PlatformSetting`, `IdempotencyRecord` | настройки без релиза, идемпотентность |

## Ключевые инварианты

- деньги — `Int` в копейках, суффикс `Minor`; `Decimal` запрещён;
- `Account.passwordHash` — argon2id; `NULL` только у аккаунтов до Gate 0 (вход невозможен
  до сброса/пересоздания);
- межмодульные ссылки — `String` id без `@relation`; чужие таблицы читает только `search`
  (помечено `// MVP: cross-module read`);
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
Верхний уровень artima: `odezhda`, `aksessuary`, `dom`, `kollektsionnoe`, `kancelariya`;
подкатегории и `path` пересчитываются тем же скриптом. Переименование `dom-i-interer → dom`
делается `UPDATE` на месте, устаревшие пустые категории удаляются только без товаров и детей.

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

`ProductStatus.ARCHIVED`, `Product.isHidden` и `Shop.isHidden` не имеют UI/эндпоинтов;
`CheckoutStatus.FAILED` используется только как задел; `MediaStatus.UPLOADED/DELETED`
не выставляются; `OrderStatus.REFUNDED` не достигается. `RefreshSession`/семейства
refresh-токенов появятся в Gate 2. СБП — UI-режим, `Payment.provider` остаётся `fake`.
Это осознанные заделы Gate 0, а не рабочие сценарии (см. `docs/ROADMAP.md`).
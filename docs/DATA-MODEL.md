# Карта данных MVP

Источник истины — `apps/api/prisma/schema/*.prisma`. Ниже — обзор для нового разработчика.
В БД 10 схем: `identity`, `users`, `media`, `shops`, `catalog`, `cart`, `orders`,
`payments`, `search`, `platform`.

| Схема | Таблицы | Назначение |
|---|---|---|
| `identity` | `Account`, `AccountRole` | аккаунт по email, роли `BUYER`/`SELLER`/`ADMIN` |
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
не выставляются; `OrderStatus.REFUNDED` не достигается. Это осознанные заделы MVP,
а не рабочие сценарии (см. `docs/ROADMAP.md`).
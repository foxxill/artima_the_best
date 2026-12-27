# Программа продуктовой карты · цикл 2 · этап 2.1: режимы наличия и сроки

**Дата:** 2026-12-27.
**План:** [`docs/product/product-map-plan-v1.md`](../../product/product-map-plan-v1.md), §4.4.1.
**ADR:** [`docs/decisions/0006-taxonomy-and-attributes.md`](../../decisions/0006-taxonomy-and-attributes.md).
**Статус:** закрыт — витрина объясняет срок до покупки, бренд выбирает режим продажи,
данные готовы к расчёту даты доставки (этап 4.3).

## 1. Что сделано

### 1.1 Схема и миграция (`availability_modes`)

- `catalog.AvailabilityMode` (`IN_STOCK | MADE_TO_ORDER | PREORDER | ONE_OF_A_KIND | LIMITED_EDITION`)
  и поля `Product`: `availabilityMode @default(IN_STOCK)`, `productionDaysMin/Max`,
  `preorderShipDate`, `editionSize`, `editionNumber`.
- Ручные CHECK в миграции: `Product_availability_mode_chk` (поля чужого режима запрещены),
  `Product_availability_days_chk` (оба дня или ни одного, `1 ≤ min ≤ max ≤ 365`),
  `Product_edition_chk` (`editionNumber` в 1…`editionSize`). «Дата предзаказа в будущем» CHECK
  не выражает (`now()` не immutable) — проверяет домен.
- Бэкфилл: товар с безлимитным вариантом и `leadTimeDays` → `MADE_TO_ORDER` с
  `productionDaysMin = productionDaysMax = clamp(leadTimeDays, 1)`, остальные → `IN_STOCK`.
- `personalizationFields` из плана не добавлялись: потребителя нет до решения `D-02`
  (этап персонализации), мёртвая колонка усложнила бы инварианты.

### 1.2 Домен

- `catalog/domain/availability.ts`:
  - `assertAvailability(fields, now, variants?)` — инварианты режима: диапазон дней, дата
    предзаказа в будущем, тираж и номер, поля чужого режима, суммарный остаток
    `ONE_OF_A_KIND` ≤ 1 и без безлимита;
  - `describeAvailability(product, now)` — единый источник для PDP, листинга и кабинета:
    `mode`, `canBuyNow`, `shipDate`, `stockLeft`, `editionLeft`, `label` («Под заказ · 5–7 дн.»,
    «Предзаказ · отправка 15.04.2026», «1 из 1», «Тираж: 2 из 5», «Нет в наличии»), `badge`;
  - `assertSingleUnitQty` — правило «единственный экземпляр — 1 шт.» для корзины и checkout.
- Unit `availability.spec.ts` (11 тестов): все пять режимов, границы дат и диапазонов, остаток.

### 1.3 API

- Seller: `POST/PATCH /api/seller/products` принимают поля режима; `resolveAvailability`
  сводит присланное с текущим (`undefined` — не менять, `null` — очистить), проверяет домен до
  транзакции и пишет поля только при реальном изменении. Публикация (ручная и отложенная)
  перепроверяет режим: прошедшая дата предзаказа → `422 AVAILABILITY_INVALID`, отложенная
  публикация ждёт и сохраняет дату. `duplicate` копирует режим, но не номер экземпляра.
- Публично: карточка отдаёт `availability` (сводка выше), элемент листинга — `availabilityMode`
  и `productionDaysMin/Max` для бейджа; `SellableVariant` получил `availabilityMode`.
- Покупка: `ONE_OF_A_KIND` в количестве > 1 → `422 INVALID_QTY` в корзине (добавление и правка)
  и в checkout; остальные режимы работают как раньше (безлимит через `stockQty = null`).
- e2e `product-availability.e2e-spec.ts` (8 тестов): несовместимые поля и неполный срок,
  `MADE_TO_ORDER` в карточке, `PREORDER` (прошедшая/будущая дата, `shipDate`), тираж,
  единственный экземпляр в корзине, CHECK в БД, устаревшая дата останавливает публикацию.

### 1.4 Web

- `api/types.ts`: `AvailabilityMode`, `ProductAvailability`, поля seller-товара и входов
  создания/правки; у элемента листинга режим и дни необязательны (поиск и рекомендации их не отдают).
- `features/seller/availability.ts`: подписи режимов, бейдж плитки, `toAvailabilityForm` и
  `validateAvailabilityForm` — та же семантика, что на сервере, но до запроса.
- `features/seller/ProductAvailabilityFields.tsx`: select режима и поля только его; встроен в
  `ProductForm` и `ProductEditForm` (создание отправляет поля режима, правка — полную замену,
  переключение режима очищает неактуальные значения).
- `ProductPage`: подпись наличия и дата отправки с сервера, кнопка «В корзину» блокируется при
  `canBuyNow = false`.
- `ProductTile`: бейдж режима («под заказ 5–7 дн.», «предзаказ», «1 из 1», «тираж») вместо
  прежней эвристики по `leadTimeDays`.

## 2. Файлы

Созданы:

- `apps/api/prisma/migrations/20261227193423_availability_modes/migration.sql`;
- `apps/api/src/modules/catalog/domain/availability.ts` (+ `availability.spec.ts`);
- `apps/api/test/e2e/product-availability.e2e-spec.ts`;
- `apps/web/src/features/seller/availability.ts` (+ test),
  `apps/web/src/features/seller/ProductAvailabilityFields.tsx`;
- `docs/history/dev_stages/product-map-stage2.1.md` (этот отчёт).

Изменены: `catalog.prisma` (enum и поля), `product.entity.ts`, `product.repository.ts`,
`prisma-product.repository.ts` (строки, листинг, seller-выборка, create/update),
`dto/create-product.dto.ts`, `seller-catalog.service.ts`, `catalog.service.ts`,
`catalog.controller.ts`, `cart.service.ts`, `checkout.service.ts`; web — `api/types.ts`,
`features/seller/{ProductForm,ProductEditForm}.tsx` (+ tests), `features/catalog/ProductTile.tsx`,
`features/product/ProductPage.tsx` (+ test), фикстуры тестов; документация — `docs/API.md`,
`docs/DATA-MODEL.md`, `docs/TESTING.md`, `docs/ROADMAP.md`,
`docs/product/product-map-plan-v1.md`, `apps/web/README.md`,
`docs/history/dev_stages/README.md`.

## 3. Тесты и проверки

- `npm run api:check` — зелёный: eslint, depcruise (443 модуля, нарушений нет), `tsc` (оба
  конфига), unit 72 файла / 588 тестов, e2e+integration 41 файл / 284 теста.
- `npm run web:check` — зелёный: eslint, `tsc` (оба конфига), vitest 60 файлов / 271 тест.
- `npm run web:build` — код 0 (только штатное предупреждение о размере чанка).

## 4. Решения и границы

- Режим — одно поле `availabilityMode` плюс поля этого режима; «чужие» поля запрещены и в БД
  (CHECK), и в домене, чтобы карточка не противоречила сама себе.
- `one-of-a-kind` остаётся «остатком» (`ProductVariant.stockQty`), а не флагом: домен
  запрещает безлимит и сумму больше 1, корзина/checkout — количество больше 1.
- `PREORDER` разрешает покупку до даты отправки (тест из плана); дата проверяется и при
  публикации, чтобы «просроченный» черновик не вышел на витрину.
- `leadTimeDays` сохранён для совместимости: для `MADE_TO_ORDER` карточка показывает диапазон
  `productionDays*`, а `leadTimeDays` остаётся подсказкой варианта.
- Вне 2.1: отпуск бренда (`Shop.vacation*` — отдельный этап), персонализация (`D-02`),
  автопроверки (2.2), очередь модерации (2.3), UI-фильтры и фасеты (2.13/4.1).

## 5. Что дальше

Этап 2.2 плана — автопроверки и полнота карточки: `ListingQualityChecker` (обязательные
характеристики, ≥3 фото и разрешение, длина описания, запрещённые слова, подозрительная цена,
дубликаты фото), `qualityScore` и `POST /api/seller/products/:id/submit` → `AUTO_REVIEW`.


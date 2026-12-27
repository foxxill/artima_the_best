# Программа продуктовой карты · цикл 2 · этап 2.2: автопроверки и полнота карточки

**Дата:** 2026-12-28.
**План:** [`docs/product/product-map-plan-v1.md`](../../product/product-map-plan-v1.md), §4.4.2.
**Статус:** закрыт — бренд видит оценку и замечания карточки до публикации, существенная правка
опубликованного товара перепроверяется автоматически без снятия с витрины.

## 1. Что сделано

### 1.1 Схема и миграция (`listing_quality_reviews`)

- `catalog.ProductReviewState` (`NONE | AUTO_REVIEW | CHANGES_REQUESTED`) и поля `Product`:
  `reviewState @default(NONE)`, `qualityScore`, `qualityIssues Json @default("[]")`, `submittedAt`.
- Ручные CHECK в миграции: `Product_quality_score_chk` (оценка 0–100),
  `Product_review_state_chk` (оценка и время подачи есть ровно тогда, когда товар проверялся;
  непроверенный товар хранит пустой список замечаний).
- `catalog.BannedWord` — словарь запрещённых слов (`word` уникален, нижний регистр, `isActive`);
  базовый набор (реплики и подделки) заводит та же миграция. Админки словаря пока нет.

### 1.2 Домен

- `catalog/domain/listing-quality.ts` — `checkListingQuality(input)`:
  - `ATTRIBUTES_REQUIRED` (BLOCKING, −20) — обязательные характеристики категории без значения;
  - `PHOTOS_MIN` (BLOCKING, −25) — меньше трёх фото;
  - `PHOTO_RESOLUTION` (WARNING, −10) — сторона файла `media` меньше 800 px (внешние ссылки
    без размеров не проверяются);
  - `DESCRIPTION_LENGTH` (BLOCKING, −15) — описание короче 80 символов;
  - `BANNED_WORDS` (BLOCKING, −30) — слово из словаря в названии, описании, материалах, тегах
    (сравнение без учёта регистра и `ё`; штраф один на код);
  - `PRICE_SUSPICIOUS` (WARNING, −10) — цена ниже 30% или выше 300% медианы опубликованных
    товаров категории (выборка от 5);
  - `DUPLICATE_PHOTOS` (BLOCKING, −15) — одинаковый хеш файла или одинаковая внешняя ссылка.
- Результат: `score` 0–100 (100 минус штрафы, не ниже нуля), `issues[]` с `code`, `severity`,
  `field`, `message`, `details?`; `passed = нет BLOCKING && score >= 60` → `AUTO_REVIEW`,
  иначе `CHANGES_REQUESTED`. Порог и лимиты — именованные константы модуля.
- Unit `listing-quality.spec.ts` (16 тестов): каждое правило, границы (порог выборки, коридор
  цены), предупреждения не мешают `AUTO_REVIEW`, сумма штрафов не уходит ниже нуля.

### 1.3 API и сервисы

- `POST /api/seller/products/:id/submit` → `201 { reviewState, qualityScore, issues[] }`;
  `ProductReviewService.submit` проверяет владение товаром (`404 PRODUCT_NOT_FOUND`),
  результат пишется в товар, повторная подача разрешена.
- Правка опубликованного товара (`PATCH /api/seller/products/:id`): изменение категории,
  названия, материалов или галереи запускает ту же проверку; статус и публикация не меняются,
  сбой проверки не отменяет сохранённые правки. Описание, цены, остатки проверку не запускают.
- `MediaService.getImageFacts(mediaIds)` — размеры и `checksumSha256` готовых файлов:
  `catalog` не читает `media.*` напрямую (MVP §4).
- Seller-ответы отдают `reviewState`, `qualityScore`, `qualityIssues`, `submittedAt`;
  публичная карточка и листинг внутренние поля проверки не показывают.
- Медиана цен — сырой запрос `percentile_cont` в `PrismaProductRepository.findCategoryPriceStats`
  (только видимые `PUBLISHED`, `priceFromMinor > 0`).
- e2e `product-quality.e2e-spec.ts` (6 тестов): неполная карточка → `CHANGES_REQUESTED` с
  замечаниями по полям и без смены статуса; полная карточка → `AUTO_REVIEW` и повторная подача;
  запрещённое слово; обязательная характеристика (замечание → правка → `AUTO_REVIEW`);
  опубликован → правка названия/галереи → повторная проверка без снятия с витрины; дубликаты
  хеша и маленькое разрешение через файлы `media`.

## 2. Файлы

Созданы:

- `apps/api/prisma/migrations/20261227212205_listing_quality_reviews/migration.sql`;
- `apps/api/src/modules/catalog/domain/listing-quality.ts` (+ `listing-quality.spec.ts`),
  `domain/banned-word.repository.ts`,
  `infrastructure/prisma-banned-word.repository.ts`,
  `application/product-review.service.ts`;
- `apps/api/test/e2e/product-quality.e2e-spec.ts`;
- `docs/history/dev_stages/product-map-stage2.2.md` (этот отчёт).

Изменены: `catalog.prisma` (enum, поля, `BannedWord`), `product.entity.ts`, `product.repository.ts`,
`prisma-product.repository.ts`, `media.entity.ts`, `prisma-media.repository.ts`,
`media.service.ts`, `media/index.ts`, `seller-catalog.service.ts`, `seller-catalog.controller.ts`,
`catalog.module.ts`, `catalog/index.ts`, фикстуры unit-тестов; документация — `docs/API.md`,
`docs/DATA-MODEL.md`, `docs/TESTING.md`, `docs/ROADMAP.md`, `docs/STATUS.md`,
`docs/product/product-map-plan-v1.md`, `docs/history/dev_stages/README.md`.

## 3. Тесты и проверки

- `npm run api:check` — зелёный: eslint, depcruise (449 модулей, нарушений нет), `tsc` (оба
  конфига), unit 73 файла / 604 теста, e2e+integration 42 файла / 290 тестов.
- `npm run web:check` — зелёный: eslint, `tsc` (оба конфига), vitest 60 файлов / 271 тест
  (web в этапе не менялся).
- Миграция применена к dev-базе (`prisma migrate deploy`), test-база мигрирует в `globalSetup`.

## 4. Решения и границы

- Проверка — диагностика, а не блокировка: статус и публикация товара от `reviewState` не зависят.
  Ручная очередь (2.3) начнёт с того, что первые 10 товаров бренда пойдут на ручную проверку.
- Порог 60 и штрафы — константы домена (`listing-quality.ts`), а не настройки БД: менять их
  будет осознанно, по замечаниям модерации.
- Медиана считается по опубликованным и видимым товарам категории; при выборке меньше 5
  правило молчит, чтобы новая категория не ловила всё подряд.
- ML-проверка фото отсутствует (`ST-12`): размеры и хеш берутся из `media`, содержимое не
  анализируется.
- Вне 2.2: экран «Требует исправлений» в кабинете бренда, очередь ручной модерации и словарь
  причин — этап 2.3; админка словаря запрещённых слов — вместе с ней.

## 5. Что дальше

Этап 2.3 плана — очередь ручной модерации и причины по полям: `Product.reviewState`
с состояниями ручной проверки, `ProductModerationEvent` с `decisionCode`, `fieldReasons`,
`scope`, `policyVersion`; `GET /api/admin/moderation/products`, решения
`take|approve|request-changes|hide|escalate`, экраны `ModerationQueuePage` и «Требует исправлений».

# Программа продуктовой карты · цикл 4 · этап 4.6: главная и витринные слоты

**Дата:** 2026-12-29.
**План:** [`docs/product/product-map-plan-v1.md`](../../product/product-map-plan-v1.md), §4.6.6.
**Статус:** закрыт — главная наполняется из админки без деплоя: слоты ссылаются на подборку,
товар, бренд или категорию, живут в периоде и идут в заданном порядке; скрытый объект
выпадает, пустой слот заменяется фолбэком; слоты «продвижение» не создаются (`D-14`).

## 1. Что сделано

### 1.1 Данные

- Миграция `20261228225805_storefront_slots`: enum `StorefrontPlace` (`HOME|CATEGORY`),
  `StorefrontSlotSource` (`EDITORIAL|PROMO|AUTO`), `StorefrontSlotTarget`
  (`COLLECTION|PRODUCT|BRAND|CATEGORY`), таблица `StorefrontSlot` (`place`, `categorySlug?`,
  `position`, `source`, `targetType`, `targetId`, `title?`, `startsAt?`, `endsAt?`,
  `createdByUserId`), CHECK `StorefrontSlot_place_chk` (`CATEGORY` ⇔ `categorySlug IS NOT NULL`),
  `StorefrontSlot_target_chk`, `StorefrontSlot_position_chk`, `StorefrontSlot_period_chk`,
  `StorefrontSlot_title_chk`; частичные уникальные индексы позиции
  `StorefrontSlot_home_position_uq` и `StorefrontSlot_category_position_uq`.

### 1.2 API

- **Домен** `editorial/domain/storefront.entity.ts`: `assertSlotSourceAllowed` (`PROMO`/`AUTO` —
  `422 SLOT_SOURCE_INVALID`, `D-14`), `isSlotActive` (период: начало включительно, окончание
  нет), `assertSlotPeriod`, `normalizeSlotInputs` (лимит 12 слотов, пустой объект — `422`).
- **`StorefrontService`** + `PrismaStorefrontRepository`: `getHome` (активные слоты по порядку,
  объекты разрешаются через `catalog`/`shops`/`collections`; скрытый товар, скрытый или
  приостановленный бренд, черновик подборки и неизвестный раздел выпадают; если слотов не
  осталось — фолбэк: новинки за 30 дней до 5, новые бренды за 90 дней до 3, подборки до 3),
  `getAdmin`, `replace` (полная замена места, порядок массива = `position`, проверка
  доступности объектов — `422 SLOT_TARGET_UNAVAILABLE`).
- **Публичный** `GET /api/home` (`HomeController`): `{ slots, fallback }`.
- **Админ** `GET/PUT /api/admin/storefronts/:place` (`ADMIN`/`EDITOR` + 2FA): `:place` — `home`
  или `category` (`?category=<slug>`); `404 STOREFRONT_PLACE_NOT_FOUND`, `404 CATEGORY_NOT_FOUND`,
  `422 VALIDATION_ERROR` для категории без слага; модератор — `403 ROLE_REQUIRED`.
- `ShopsModule` экспортирует `BrandDirectoryService` — фолбэк новых брендов без дублирования
  логики.

### 1.3 Web

- **Главная** (`HomePage`) на `GET /api/home`: `HomeSlots` рисует блоки в порядке слота
  (подборка, товар, бренд, раздел); если слотов нет — фолбэк `FeaturedProducts` (NEW IN),
  `NewBrandsBlock` (NEW NAMES) и баннер подборок в `PromoBanners`; hero, категории,
  рекомендации и «JOIN ARTIMA» остаются.
- **`StorefrontsPage`** (`/admin/storefronts`, вкладка «Витрина»): место «Главная»/«Категория»,
  добавление слота (подборка, товар поиском, бренд, раздел), заголовок блока, период,
  порядок ↑/↓, удаление, сохранение; ссылка «Открыть главную».
- **«Недавно просмотренные»** (`NAV-10`, P1): `lib/recentlyViewed.ts` (`localStorage`, до 8
  товаров, очистка), запись при просмотре PDP, блок `RecentlyViewed` на главной.

## 2. Файлы

Созданы:

- `apps/api/prisma/migrations/20261228225805_storefront_slots/migration.sql`;
- `apps/api/src/modules/editorial/domain/storefront.entity.ts` (+ `.spec.ts`),
  `domain/storefront.repository.ts`;
- `apps/api/src/modules/editorial/infrastructure/prisma-storefront.repository.ts`;
- `apps/api/src/modules/editorial/application/storefront.service.ts` (+ `.spec.ts`),
  `application/dto/storefront.dto.ts`;
- `apps/api/src/modules/editorial/presentation/home.controller.ts`,
  `presentation/admin-storefronts.controller.ts`;
- `apps/api/test/e2e/storefront-slots.e2e-spec.ts`;
- `apps/web/src/api/home.ts`, `apps/web/src/lib/recentlyViewed.ts` (+ `.test.ts`);
- `apps/web/src/features/home/HomeSlots.tsx`, `NewBrandsBlock.tsx`, `RecentlyViewed.tsx`;
- `apps/web/src/features/admin/StorefrontsPage.tsx` (+ `.test.tsx`);
- `docs/history/dev_stages/product-map-stage4.6.md` (этот отчёт).

Изменены: `apps/api/prisma/schema/editorial.prisma`,
`modules/editorial/{editorial.module.ts,index.ts}`, `modules/shops/shops.module.ts`,
`test/global-setup.ts`; `apps/web/src/api/types.ts`,
`features/home/{HomePage.tsx,HomePage.test.tsx,FeaturedProducts.tsx,PromoBanners.tsx}`,
`features/product/ProductPage.tsx`, `features/admin/AdminLayout.tsx`,
`app/App.tsx`; документация: `docs/API.md`, `docs/DATA-MODEL.md`, `docs/ARCHITECTURE.md`,
`docs/DEMO.md`, `docs/STATUS.md`, `docs/product/product-map-plan-v1.md`,
`docs/history/dev_stages/README.md`, `apps/web/README.md`,
`.cline/skills/artima-development/references/artima-repo-facts.md`.

## 3. Решения

- **Слоты — в `editorial`.** Слот ссылается на подборки, товары, бренды и категории, а
  управляют им те же роли, что и редакционными подборками (`ADMIN`/`EDITOR` + 2FA); схема
  `platform` осталась для флагов, баннера и обслуживания.
- **Место — enum + слаг раздела.** `StorefrontPlace` (`HOME|CATEGORY`) и `categorySlug?`
  (CHECK: заполнен только у `CATEGORY`); админ-маршрут `:place` = `home`/`category` с
  `?category=<slug>`. Позиция уникальна в месте — два частичных уникальных индекса, потому
  что у `HOME` раздел `NULL`.
- **`AUTO` — не запись, а фолбэк.** В enum источник сохранён для будущего, но админка
  принимает только `EDITORIAL`: `PROMO` и `AUTO` отклоняются `422 SLOT_SOURCE_INVALID`
  (`D-14` — коммерческие слоты не создаются; `AUTO` вычисляется в `GET /api/home`).
- **Фолбэк считается только при пустой выдаче.** Если после фильтра периода и доступности
  слотов не осталось, `GET /api/home` заполняет `newProducts`/`newBrands`/`collections` —
  страница не остаётся пустой; при наличии слотов фолбэк пустой и не тратит запросы.
- **Скрытый объект остаётся в слоте.** Как и в подборках, запись не удаляется: объект
  выпадает из публичной выдачи, а в админке слот помечен `targetTitle: null`, `isActive: false`.
- **«Недавно просмотренные» — только браузер.** `NAV-10` (P1) реализован без сервера:
  `localStorage`, до 8 товаров, запись на PDP, очистка кнопкой; на сервер ничего не уходит.

## 4. Заглушки

- Слоты «продвижение» и платные размещения не появляются (`D-14` не решён, вне программы).
- Слоты категорий хранятся и редактируются в админке, но публичная страница категории их
  пока не рисует: план этапа отдаёт `GET /api/home` для главной, витрина категории — в
  следующих этапах (4.7/11.3).
- «Недавно просмотренные» для вошедших не синхронизируются между устройствами (`NAV-10` —
  локально, P1).

## 5. Проверки

- `npm run prisma:validate` — схема валидна; миграция `storefront_slots` применена
  (`prisma migrate deploy`), клиент перегенерирован.
- `npm run api:check` — зелёный: eslint, depcruise (608 модулей, нарушений нет), tsc (+ test
  tsconfig), unit (включая `storefront.entity.spec.ts` — 11, `storefront.service.spec.ts` —
  12), e2e/integration 57 файлов / 394 теста (включая `storefront-slots.e2e-spec.ts` — 6).
- `npm run web:check` — зелёный: eslint, tsc, vitest 102 файла / 478 тестов (включая
  `HomePage.test.tsx` — 6, `StorefrontsPage.test.tsx` — 4, `recentlyViewed.test.ts` — 4).

## 6. Ограничения и риски

- В миграции `storefront_slots` не исправлен предсуществующий дрейф схемы `catalog`:
  индекс `Product_reviewState_submittedAt_idx` создан миграцией `moderation_queue`, но в
  `catalog.prisma` не объявлен — `prisma migrate dev` будет предлагать его удалить
  (в свою миграцию `DROP INDEX` не включал, чтобы этап остался сфокусированным).
- Публичная выдача слотов категорий не подключена к странице категории (см. §4).
- Ручной сценарий `DEMO.md` §8.21 автоматикой не заменяется — в браузере не прогонялся.

## 7. Следующий шаг

Этап 4.7 плана — «Доступность, SEO и OG витрины» (цикл 4 «Витрина и discovery»).

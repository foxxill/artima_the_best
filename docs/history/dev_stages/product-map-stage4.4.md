# Программа продуктовой карты · цикл 4 · этап 4.4: Brand Space и редактор блоков

**Дата:** 2026-12-28.
**План:** [`docs/product/product-map-plan-v1.md`](../../product/product-map-plan-v1.md), §4.6.4.
**Статус:** закрыт — бренд собирает витрину из блоков без разработчика (черновик → публикация),
название и лого проходят модерацию, остальное публикуется сразу с пост-модерацией; покупатель
видит блоки, условия, юрлицо продавца и значок «Бренд проверен ARTIMA».

## 1. Что сделано

### 1.1 Данные

- Миграция `20261228203038_shop_space_blocks`: enum `ShopBlockType`
  (`COVER|LOGO|STORY|PROCESS|TEAM|WORKSHOP|MATERIALS|LINKS|LOOKBOOK`), `ShopRevisionKind`
  (`NAME|LOGO|LEGAL`), `ShopRevisionStatus` (`PENDING|APPROVED|REJECTED`); таблицы `ShopBlock`
  (один блок типа на бренд — `@@unique([shopId, type])`, `position`, `title`/`body`, `mediaIds`,
  `content` JSON, `isPublished`) и `ShopBlockRevision` (`payload` JSON, `reason`,
  `reviewedByUserId`/`reviewedAt`). CHECK: `ShopBlock_position_chk`, `_title_chk`, `_body_chk`,
  `_media_chk` (≤ 12 файлов), `ShopBlockRevision_reason_chk`, `_reviewed_chk`; частичный
  уникальный индекс `ShopBlockRevision_pending_uq` по `(shopId, kind) WHERE status = 'PENDING'`.

### 1.2 API

- **Домен** `shops/domain/space.ts`: контраст WCAG 2.x (`contrastRatio`, `coverColors`),
  `normalizeBlocks` (уникальность типа, цвета обложки, ссылки, лимиты), `spaceWarnings`
  (`CONTRAST_TOO_LOW`, `MISSING_ALT`), `assertCoverContrast` (`422 CONTRAST_TOO_LOW` без
  `acceptContrastWarning`), `assertNoExternalPurchaseCalls` (`422 EXTERNAL_PURCHASE_CALL`,
  `BRD-07`).
- **`SpaceService`** + `PrismaShopSpaceRepository`: редактор (`getEditorState`, `saveSpace`,
  `publishSpace`, `getPreview`), публичные страницы (`getPublicSpace`, `getPublicAbout`,
  `getPublicTerms`), модерация правок (`listRevisions`, `decideRevision`).
- **Публичные** `GET /api/brands/:slug`, `…/about`, `…/terms` (`BrandsController`): правила
  видимости как у `/api/shops/:slug` — `410 SHOP_SUSPENDED` (`SYS-10`), `404 SHOP_NOT_FOUND`;
  блоки отдаются с разрешёнными адресами медиа (`media.getPublicUrls`).
- **Studio** `GET/PUT /api/studio/space`, `POST /api/studio/space/publish`,
  `GET /api/studio/space/preview` (право `BRAND_SPACE`: чтение — `READ`, запись — `FULL`).
  Новый блок — черновик, правка опубликованного видна сразу; `publish` публикует все блоки.
- **Модерация (`STF-10`)**: изменение `name`/`logoMediaId` создаёт активную правку
  `ShopBlockRevision` и не меняет публичные поля бренда; `GET /api/admin/brands/:id/space-revisions`
  и `POST …/:revisionId/decision` (`APPROVE` применяет название или лого, `REJECT` требует
  причину — `422 MODERATION_REASON_REQUIRED`, свой бренд — `403 OWN_SHOP_MODERATION`).
- **Медиа**: `MediaUsage` бренда = лого + обложка + медиа блоков + логотип из активной правки
  (`ShopsService.syncShopMedia` и `SpaceService.syncMedia`), чужой файл — `404 MEDIA_NOT_FOUND`.

### 1.3 Web

- **`BrandSpacePage`** (`PUB-08`, `/b/{brand}`): обложка с цветами текста и подложки, лого,
  название, специализация, значок «Бренд проверен ARTIMA» с пояснением (`BRD-12`), плашка
  отпуска (`BRD-13`), блоки, ссылки на «О бренде» и «Условия», товары бренда.
- **`BrandAboutPage`** (`PUB-10`, `/b/{brand}/about`): блоки процесса, команды, мастерской,
  материалов, лукбука; внешние ссылки помечены «внешняя ссылка» и предупреждением, что покупки
  вне ARTIMA не поддерживаются (`BRD-07`).
- **`BrandTermsPage`** (`PUB-11`): условия бренда и юрлицо продавца (`formatSeller`), значок
  проверки; данные — из `GET /api/brands/:slug/terms`.
- **`BrandBlocks`** — общий рендер блоков (текст, медиа-галерея с alt, ссылки).
- **`StudioSpaceEditorPage`** (`STU-04`, `/seller/space`): блоки с порядком (↑/↓), заголовок и
  текст, медиа с alt-текстами, внешние ссылки, цвета обложки; название и логотип с пометкой
  «на модерацию»; список активных правок; «Сохранить черновик», «Опубликовать блоки»,
  предупреждение контраста с кнопкой «Сохранить всё равно»; превью desktop/mobile (`STU-05`).
- `SellerNav` → «Витрина»; `app/paths.ts` — `brandAboutPath`; маршруты `/b/:brand/about`,
  `/seller/space`; `ShopPage` заменён на `BrandSpacePage`.

## 2. Файлы

Созданы:

- `apps/api/prisma/migrations/20261228203038_shop_space_blocks/migration.sql`;
- `apps/api/src/modules/shops/domain/space.ts` (+ `space.spec.ts`), `domain/space.repository.ts`;
- `apps/api/src/modules/shops/infrastructure/prisma-space.repository.ts`;
- `apps/api/src/modules/shops/application/space.service.ts` (+ `space.service.spec.ts`),
  `application/dto/space.dto.ts`;
- `apps/api/src/modules/shops/presentation/brands.controller.ts`;
- `apps/api/test/e2e/brand-space-editor.e2e-spec.ts`;
- `apps/web/src/api/brands.ts`;
- `apps/web/src/features/shop/BrandSpacePage.tsx` (+ `.test.tsx`), `BrandAboutPage.tsx`
  (+ `.test.tsx`), `BrandBlocks.tsx`;
- `apps/web/src/features/seller/StudioSpaceEditorPage.tsx` (+ `.test.tsx`), `SpaceBlockEditor.tsx`,
  `SpacePreview.tsx`, `spaceEditor.ts` (+ `spaceEditor.test.ts`);
- `docs/history/dev_stages/product-map-stage4.4.md` (этот отчёт).

Изменены: `apps/api/prisma/schema/shops.prisma`, `modules/shops/shops.module.ts`,
`modules/shops/index.ts`, `application/shops.service.ts` (+ `.spec.ts`),
`presentation/studio.controller.ts`, `presentation/admin-brands.controller.ts`;
`apps/web/src/api/types.ts`, `api/studio.ts`, `app/paths.ts`, `app/App.tsx`,
`features/shop/BrandTermsPage.tsx` (+ `.test.tsx`), `features/seller/SellerNav.tsx`,
`features/seller/queries.ts`; удалены `features/shop/ShopPage.tsx` и `ShopPage.test.tsx`;
документация: `docs/API.md`, `docs/DATA-MODEL.md`, `docs/DEMO.md`, `docs/STATUS.md`,
`docs/product/product-map-plan-v1.md`, `docs/history/dev_stages/README.md`,
`apps/web/README.md`.

## 3. Решения

- **Черновик и публикация — на уровне блока.** `PUT /api/studio/space` сохраняет блоки
  (новый блок — `isPublished = false`, правка опубликованного видна сразу — пост-модерация),
  `POST /api/studio/space/publish` публикует все блоки. Витрина отдаёт только `isPublished`.
- **Существенные правки — отдельной таблицей, а не флагом у блока.** Название и лого живут в
  `Shop`, поэтому их изменения копятся в `ShopBlockRevision` (`PENDING`) и применяются только
  после одобрения; активная правка одного вида одна (частичный уникальный индекс), повторное
  сохранение заменяет payload. Юрлицо (`LEGAL`) остаётся за заявкой бренда (`STU-24`).
- **Контраст обложки — предупреждение, а не блокер.** Цвета текста и подложки объявлены в
  `content` блока `COVER` (по умолчанию `#ffffff` на `#111111`), проверка — WCAG 2.x; без
  согласия `422 CONTRAST_TOO_LOW`, с `acceptContrastWarning: true` контент сохраняется, а
  предупреждение остаётся в `warnings` ответа и в превью.
- **Запрет внешних призывов — шаблоны в домене.** `BRD-07` проверяет заголовки, тексты,
  подписи ссылок и alt-тексты; сами ссылки на сайт и соцсети бренда разрешены и помечаются на
  витрине как внешние.
- **Медиа блоков — в `MediaUsage` бренда.** Отдельный тип владельца не вводился: `SHOP`-использования
  включают лого, обложку, медиа блоков и логотип из активной правки, иначе воркер удалил бы файлы.
- **Форма редактора держит состояние без `useEffect`.** Данные приходят из `useSpace`, форма
  инициализируется один раз (`useState(() => …)`) и сбрасывается ключом по бренду — правило
  `react-hooks/set-state-in-effect` не нарушается.

## 4. Заглушки

- Уведомления бренду о решении по правке (письмо/лента) не отправляются — решение видно в
  редакторе (`revisions`); письмо появится вместе с матрицей уведомлений бренда (`STU-30`).
- Коллекции бренда (`PUB-09`, `STU-06`) и метрики доверия (`BRD-09`) — P1, не в этом этапе.
- Отзывы бренда (`PUB-12`) — P1; агрегаты отзывов в `shops.prisma` не добавлялись.
- Юрлицо (`LEGAL`) в редакторе не меняется: источник — одобренная заявка бренда (`STU-24`).

## 5. Проверки

- `npm run prisma:validate` — схема валидна; миграция `shop_space_blocks` применена
  (`prisma migrate deploy`), клиент перегенерирован.
- `npm run api:check` — зелёный: eslint, depcruise, tsc (+ test tsconfig), unit 98 файлов /
  954 теста (включая `space.spec.ts` — 11, `space.service.spec.ts` — 11), e2e/integration
  55 файлов / 379 тестов (включая `brand-space-editor.e2e-spec.ts` — 6).
- `npm run web:check` — зелёный: eslint, tsc, vitest 98 файлов / 460 тестов (включая
  `BrandSpacePage.test.tsx` — 6, `BrandAboutPage.test.tsx` — 3, `BrandTermsPage.test.tsx` — 4,
  `StudioSpaceEditorPage.test.tsx` — 6, `spaceEditor.test.ts` — 5).

## 6. Ограничения и риски

- Правка опубликованного блока видна на витрине сразу (пост-модерация): отдельного «снимка
  опубликованной версии» нет — откат возможен только повторной правкой.
- Контраст считается по объявленным цветам текста и подложки, а не по пикселям фотографии
  обложки: если бренд не задал подложку, проверка идёт по цвету по умолчанию.
- В `prisma migrate dev` на dev-базе остаётся дрейф прошлых этапов (индекс
  `catalog.Product_reviewState_submittedAt_idx` есть в БД, но не в схеме) — в миграцию этапа
  не включался.
- Ручной сценарий `DEMO.md` §8.19 автоматикой не заменяется — в браузере не прогонялся.

## 7. Следующий шаг

Этап 4.5 плана — «Подборки, метки редакции, новинки, новые бренды, директория» (цикл 4
«Витрина и discovery»).

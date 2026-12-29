# Программа продуктовой карты · цикл 5 · этап 5.2: визуальный поиск и похожие

**Дата:** 2026-12-29.
**План:** [`docs/product/product-map-plan-v1.md`](../../product/product-map-plan-v1.md), §4.7.2.
**Статус:** закрыт — референс загружается приватно через `media`, признаки кадра считаются
по пикселям и показываются чипами «предположительно», выдача идёт по вектору товаров
(без AI — по словам, `degraded: true`); «похожие» освобождают первые 4 позиции от исходного
бренда; референс живёт до TTL (`D-15`) и удаляется вместе с файлом и вектором.

## 1. Что сделано

### 1.1 Данные (схемы `ai` и `media`)

- Миграция `ai_image_references`: enum `ai.ImageReferenceStatus` (`PENDING|READY|REJECTED|DELETED`),
  таблица `ai.ImageReference` (владелец `userId` **или** `guestSessionId`, `mediaId` без FK,
  `model`, `embedding vector(1024)`, `features` JSONB, `status`, `expiresAt`, индексы по
  владельцу и сроку), CHECK `ImageReference_owner_chk` (ровно один владелец) и
  `ImageReference_expires_chk` (`expiresAt > createdAt`); `media.MediaPurpose` дополнен
  значением `SEARCH_REFERENCE`.
- `SearchSchemaGuard` сверяет размерность обеих векторных колонок (`search.ProductEmbedding`
  и `ai.ImageReference`).

### 1.2 API

- **`media`**: `purpose` в `POST /api/media/uploads` (`PRODUCT` по умолчанию, `SEARCH_REFERENCE`
  — приватный референс, доступен гостю по cookie `guest_session`); `completeUpload` для
  референса пишет одно приватное производное `media/private/{id}/full.webp` и не отдаёт URL;
  `readReference`, `deleteReference`, `syncReferenceMedia`/`detachReferenceMedia` (файл
  защищён от очистки сирот, пока референс жив); `GET /api/media/files/*` отдаёт только
  `media/public/*`; контроллер переведён на `OptionalAuthGuard`.
- **Kernel**: `shared/kernel/web/guest-session.ts` — cookie `guest_session` (`httpOnly`,
  `SameSite=Lax`, срок `GUEST_SESSION_TTL_DAYS`), владелец файла у гостя `guest:<sessionId>`.
- **`search`**: `VisualSearchService` (`createReference`, `getReference`, `deleteReference`,
  `cleanupExpired`), порты `ImageAnalyzer` (`SharpImageAnalyzer`: средний цвет, яркость,
  насыщенность, ориентация, кадрирование `crop`) и `ImageModerationPort`
  (`FakeImageModeration`, `ST-12`: формат, минимальная сторона 64 px, пропорции ≤ 8:1);
  домен `image-features.ts` (названия цвета/тона/насыщенности/формы, текст описания и
  короткий запрос для FTS-фолбэка), `image-reference.entity.ts`, `similar-diversification.ts`.
- **API**: `POST /api/search/image` (`{ mediaId, crop? }` → `{ refId, status, features, items,
  degraded, expiresAt }`), `GET /api/search/image/:refId`, `DELETE /api/search/image/:refId`
  (`204`); `GET /api/products/:productId/similar` — исходный бренд уступает первые 4 позиции
  альтернативам (кандидатов берётся `limit + 4`).
- **Репозиторий**: `saveImageReference`, `findImageReference`, `deleteImageReference`,
  `findExpiredImageReferences`, `findProductShopId`; `assertEmbeddingDimensions` проверяет
  обе векторные колонки.
- **`SearchMaintenanceWorker`**: удаляет истёкшие референсы вместе с файлом и привязкой
  (`AI_IMAGE_CLEANUP_BATCH`).
- **Конфиг**: `AI_IMAGE_REFERENCE_TTL_DAYS` (30, `D-15`), `AI_IMAGE_CLEANUP_BATCH` (50),
  `GUEST_SESSION_TTL_DAYS` (30).

### 1.3 Web

- `api/search.ts` + `search-types.ts`: `searchByImage`, `getImageSearch`, `deleteImageSearch`,
  типы `ImageFeature`/`VisualSearchResponse`; `api/media.ts`: `uploadReferenceImage`
  (`purpose: SEARCH_REFERENCE`); `app/paths.ts`: `searchImagePath`.
- `VisualSearchPanel` — «Поиск по фото» на `/search` без запроса: выбор файла или вставка из
  буфера (Ctrl+V), нейтральное сообщение об отказе `422 IMAGE_REJECTED`.
- `VisualSearchResults` — выдача `/search?image={refId}`: чипы признаков с пометкой
  «предположительно», плашка `degraded`, сетка товаров, «Удалить фото».

## 2. Файлы

Созданы:

- `apps/api/prisma/migrations/20261229095547_ai_image_references/migration.sql`;
- `apps/api/src/shared/kernel/web/guest-session.ts`;
- `apps/api/src/modules/search/domain/{image-features,image-reference.entity,similar-diversification}.ts`
  (+ `*.spec.ts`), `domain/ports/{image-analyzer,image-moderation}.port.ts`;
- `apps/api/src/modules/search/infrastructure/{sharp-image-analyzer,fake-image-moderation}.ts`
  (+ `sharp-image-analyzer.spec.ts`);
- `apps/api/src/modules/search/application/visual-search.service.ts` (+ `.spec.ts`);
- `apps/api/test/e2e/visual-search.e2e-spec.ts`;
- `apps/web/src/features/search/{VisualSearchPanel,VisualSearchResults}.tsx`
  (+ `VisualSearchPanel.test.tsx`);
- `docs/history/dev_stages/product-map-c5-s2.md` (этот отчёт).

Изменены: `apps/api/prisma/schema/{ai,media}.prisma`; `media/{index.ts,application/media.service.ts,
application/dto/upload-intent.dto.ts,domain/media.entity.ts,domain/storage-key.ts,
presentation/media.controller.ts,presentation/media-files.controller.ts}`;
`search/{index.ts,search.module.ts,application/search.service.ts,application/search.service.spec.ts,
application/search-maintenance.worker.ts,application/search-maintenance.worker.spec.ts,
application/dto/search.query.ts,domain/search.repository.ts,
infrastructure/prisma-search.repository.ts,presentation/search.controller.ts}`;
`shared/kernel/config/index.ts`; `apps/api/.env.example`;
`apps/web/src/api/{media.ts,search.ts,search-types.ts,search.test.ts}`, `apps/web/src/app/paths.ts`,
`apps/web/src/features/search/{queries.ts,SearchPage.tsx,SearchPage.test.tsx}`;
документация: `docs/API.md`, `docs/DATA-MODEL.md`, `docs/ARCHITECTURE.md`, `docs/DEPLOYMENT.md`,
`docs/DEMO.md`, `docs/TESTING.md`, `docs/STATUS.md`, `docs/product/product-map-plan-v1.md`,
`docs/history/dev_stages/README.md`, `apps/web/README.md`,
`.cline/skills/artima-development/references/artima-repo-facts.md`.

## 3. Решения

- **Вектор референса — в пространстве товаров.** Признаки кадра (цвет, тон, насыщенность,
  форма) описываются текстом и эмбеддятся той же моделью, что и документы товаров, поэтому
  выдача идёт существующим `searchByVector` без нового индекса и без сравнения несравнимых
  пространств; при недоступном провайдере — `searchByText` по цвету (`degraded: true`).
- **Приватность файла — через назначение `media`.** `SEARCH_REFERENCE` получает только
  приватное производное `media/private/*` (политика бакета и локальная раздача отдают
  публично лишь `media/public/*`), EXIF снимается перекодированием в webp, как у товаров.
- **Гость — по cookie `guest_session`.** Владелец файла и референса у гостя —
  `guest:<sessionId>` в `media.MediaAsset.ownerUserId` (строка без FK): отдельная колонка в
  `media` не понадобилась, а CHECK `ImageReference_owner_chk` гарантирует ровно одного
  владельца. Cookie переиспользуется будущей гостевой корзиной (этап 6.1).
- **Кадрирование — параметр API, без ML-детекции объектов.** `crop` (доли кадра 0…1) режет
  изображение перед анализом; автопредзаполнение области при нескольких объектах требует
  детекции объектов, которой нет (`ST-12`), — в UI кадрирование не выводится.
- **Диверсификация «похожих» — в домене.** `diversifySimilar` выносит исходный бренд из
  первых 4 позиций, сохраняя порядок остальных; кандидатов берётся `limit + 4`, чтобы после
  перестановки выдача не стала короче.
- **`422 IMAGE_REJECTED` вместо `MEDIA_*`.** Для визуального поиска битый файл, превышение
  размера и неподходящие пропорции сводятся к нейтральному отказу с одним сообщением;
  `404 MEDIA_NOT_FOUND` (чужой файл) остаётся как есть.

## 4. Заглушки

- `ST-12` (проверка изображений): `FakeImageModeration` — формат, минимальная сторона 64 px,
  пропорции ≤ 8:1; ML-детекта недопустимого контента и детекции объектов нет. Условие
  замены — сервис модерации (`D-09`), порт и `422 IMAGE_REJECTED` не меняются.
- `D-15` (сроки и opt-in): TTL референса 30 дней для гостя и для вошедшего
  (`AI_IMAGE_REFERENCE_TTL_DAYS`), история и opt-in обучения — этап 5.4.
- Диверсификация выдачи поиска (`AI-F20`) и обратная связь (`AI-F10`) — этап 5.3; в 5.2
  диверсифицируются только «похожие» (`PDP-15`).

## 5. Проверки

- `npm run prisma:validate` — схема валидна; миграция `ai_image_references` применена к
  `art_shop` (`prisma migrate deploy`) и к `art_shop_test` (globalSetup e2e).
- `npm run test:unit -w art-shop-backend -- src/modules/search` — 16 файлов / 97 тестов
  зелёные (включая `image-features.spec.ts` — 4, `similar-diversification.spec.ts` — 4,
  `sharp-image-analyzer.spec.ts` — 3, `visual-search.service.spec.ts` — 11).
- `npm run test:e2e -w art-shop-backend -- test/e2e/visual-search.e2e-spec.ts` — 6 тестов
  зелёные; `media.e2e-spec.ts`, `media-local.e2e-spec.ts`, `search.e2e-spec.ts`,
  `recommendations.e2e-spec.ts` — 23 теста зелёные.
- `npm run web:check` — зелёный: eslint, tsc, vitest 107 файлов / 513 тестов (включая
  `SearchPage.test.tsx` — 7, `VisualSearchPanel.test.tsx` — 2, `search.test.ts` — 8).
- `npm run api:check` — зелёный: eslint, depcruise (642 модуля, нарушений нет), tsc (+ test
  tsconfig), unit 115 файлов / 1080 тестов, e2e/integration 60 файлов / 411 тестов.

## 6. Ограничения и риски

- Признаки кадра — эвристика по среднему цвету и пропорциям: материал, фактура и форма
  предмета не определяются; при нескольких объектах в кадре помогает только ручной `crop`
  через API (в UI кадрирования нет).
- Вектор референса — эмбеддинг текстового описания признаков, а не мультимодальный
  эмбеддинг изображения: качество выдачи зависит от того, насколько описание цвета/тона
  близко к текстам карточек; без AI-ключей выдача деградирует до FTS по цвету.
- Приватность файлов в S3-режиме держится на политике бакета (`media/public/*` — только
  публичное, `npm run media:init`); при ручной настройке бакета нужно сохранить это правило.
- Гостевая сессия — одна cookie без серверного реестра: очистка cookie теряет доступ к
  своим референсам (они удалятся по TTL), чужой `refId` неотличим от несуществующего.
- Ручной сценарий `DEMO.md` §8.23 добавлен; визуальный поиск с реальными AI-ключами
  (векторная выдача) проверяется только на стенде с `AI_*`.

## 7. Следующий шаг

Цикл 5 «ARTIMA AI» — этап 5.3 «Fair exposure, обратная связь, консоль качества» (`CAT-07`,
`AI-F20`, `AI-F10`, `AI-A04`, `ADM-33`).

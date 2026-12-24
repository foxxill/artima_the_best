# Демо v1 — этап 7 (Редакционные подборки)

**Статус:** закрыт · **Дата:** 24.12.2026 · **Основа:** `docs/product/demo-v1-plan.md`, раздел
«Этап 7. Редакционные подборки». Коммиты: 7a — `b220427` (схема и API), 7b — этот (web, seed,
документация).

## Цель

Ручные редакционные подборки ARTIMA SELECTS: редактор собирает до 24 товаров и публикует их;
публика видит список `/selects`, карточку подборки и баннер на главной, который без
опубликованных подборок скрыт.

## Что сделано — 7a (API и данные, коммит `b220427`)

- **Схема и миграция `20261224120207_editorial_collections`**: в `base.prisma` добавлена схема
  `editorial`; `editorial.prisma` — `CollectionStatus (DRAFT|PUBLISHED)`, `Collection` (`slug
  @unique`, `title`, `description`, `isSponsored`, `position`, `publishedAt?`, `createdByUserId`
  без FK на `identity`) и `CollectionItem` (`@@id([collectionId, productId])`, `position`,
  cascade на `Collection`, `productId` без FK на `catalog`). SQL — только `CREATE`, без `DROP`;
  `migrate:deploy`, `prisma:generate`, `prisma:validate` — ок.
- **`catalog`**: `ProductRepository.listPublishedByIds(ids, shopIds)` — raw SQL с теми же
  условиями видимости, что `listPublished` (`PUBLISHED`, `!isHidden`, `moderationHiddenAt IS NULL`,
  `publishedAt IS NOT NULL`, `shopId IN`); `CatalogService.getListItemsByIds(ids)` сохраняет
  порядок `ids`, схлопывает дубли и отбрасывает невидимое; маппинг `listProducts` вынесен в
  приватный `toListItems(rows)` без изменения поведения.
- **Модуль `editorial`** (domain/application/infrastructure/presentation, импорт `CatalogModule`):
  - публично: `GET /api/collections` (сводки опубликованных, порядок `position` → `createdAt`),
    `GET /api/collections/:slug` (состав в заданном порядке; черновик — `404 COLLECTION_NOT_FOUND`);
  - `ADMIN`/`EDITOR`: `GET|POST /api/admin/collections`, `PATCH /:id`, `PUT /:id/items` (полная
    замена, ≤ 24, порядок массива), `POST /:id/publish`, `POST /:id/unpublish`;
  - правила: slug обязателен (`^[a-z0-9-]{3,120}$`) и не меняется в `PATCH`; занятый slug —
    `409 COLLECTION_SLUG_TAKEN`; повторный `publish`/`unpublish` — `412 INVALID_STATUS_TRANSITION`;
    > 24 товаров — `422 VALIDATION_ERROR` (схема) или `COLLECTION_ITEMS_LIMIT` (домен); новый
    скрытый товар — `422 COLLECTION_PRODUCT_UNAVAILABLE`, уже добавленный скрытый остаётся в
    `itemIds`, но выпадает из публичного ответа; модератор получает `403 ROLE_REQUIRED`.
- `app.module.ts`, `editorial/index.ts`, `test/global-setup.ts` (`TRUNCATE` + `editorial` таблицы).
- **Тесты**: `editorial.service.spec.ts` (14), `catalog.service.spec.ts` (+2: порядок/отброс и
  пустые входы), `collections.e2e-spec.ts` (5: черновик и 403 модератора, 409, порядок и
  публикация, скрытие товара модератором и 422, лимит/412/PATCH/404, unpublish).
- **Итог 7a**: `api:check` — unit 44 файла / 284 теста, e2e+integration 22 файла / 147 тестов;
  `api:build` — код 0.

## Что сделано — 7b (web, seed, документация)

- **Клиент**: `api/collections.ts` + типы `CollectionSummary`, `CollectionDetail`,
  `AdminCollection`, `CreateCollectionInput`, `UpdateCollectionInput`.
- **Витрина**: `features/selects/SelectsPage.tsx` (`/selects`, карточки с числом товаров и
  меткой «Партнёрский материал»), `CollectionPage.tsx` (`/selects/:slug`, `ProductGrid`,
  `COLLECTION_NOT_FOUND` → «Подборка не найдена»); маршруты в `App.tsx`, ссылки «Подборки» в
  шапке и подвале.
- **Главная**: `PromoBanners` берёт подборки из `/api/collections`; без опубликованных баннер
  `ARTIMA SELECTS` скрыт, с ними — ведёт на `/selects` и на до трёх подборок. Экспорт
  `COLLECTION_TAGS` сохранён, подпись чипов «Коллекции» заменена на «Метки».
- **Админка**: вкладка «Подборки» (`ADMIN`/`EDITOR`) и `/admin/collections`
  (`features/admin/CollectionsPage.tsx`): создание черновика, правка текстов и партнёрской
  метки, поиск товаров через `useSearchProducts`, состав с ↑/↓ и удалением, сохранение порядка,
  публикация/снятие; скрытые товары показываются заглушкой «Товар недоступен». Редактор —
  дочерний компонент с `key` и локальным состоянием (без `setState` в `useEffect`: требование
  `react-hooks`).
- **Тесты web**: `SelectsPage.test.tsx` (2), `CollectionPage.test.tsx` (2),
  `CollectionsPage.test.tsx` (4), `HomePage.test.tsx` (+1 про скрытый баннер и ссылки на
  `/selects`). `web:check` — 27 файлов / 82 теста; `web:build` — код 0.
- **Seed**: `DEMO_COLLECTIONS` (`limit` «Лимит», `custom` «Кастом», `handmade` «Ручная работа»)
  и `ensureCollections`: вход `demo.editor@example.com`, создание отсутствующих по slug,
  наполнение по тегам опубликованного листинга (`GET /api/products?sort=new`, пагинация),
  публикация; существующие подборки не перетираются. Прогон дважды: 12/10/24 товара, затем
  «подборки ARTIMA SELECTS уже есть»; в БД 46 строк `editorial.CollectionItem`.
- **Документация**: `docs/API.md` (раздел «Подборки» и 4 кода ошибок), `docs/ARCHITECTURE.md`
  (модуль `editorial` и зависимость от `catalog`), `docs/DATA-MODEL.md` (11 схем, `editorial`,
  `CollectionStatus`), `apps/web/README.md`, этот отчёт, индекс этапов и статусы плана.

## Проверки

| Прогон | Результат |
|---|---|
| миграция `editorial_collections` | применена в dev и test БД; SQL без `DROP` |
| `api:check` | unit 44 файла / 284 теста; e2e + integration 22 файла / 147 тестов |
| `api:build` | код 0 |
| `web:check` | 27 файлов / 82 теста |
| `web:build` | код 0 |
| `npm run seed:demo` ×2 (API на 3100) | оба код 0; подборки 12/10/24; повтор — «уже есть» |
| `GET /api/collections` | 3 подборки: `limit` 12, `custom` 10, `handmade` 24 (позиции 0/1/2) |
| `GET /api/collections/limit` | 12 товаров, первый — «Лампа „Луна“» бренда «Тихие вещи»; `nope` → 404 |
| SQL `editorial` | 3 `PUBLISHED` подборки, 46 строк состава |

## Замечания

- **API перезапущен** на порту 3100 со свежей сборкой (прежний процесс до этапа 5 остановлен):
  `/selects` и `/admin/collections` можно смотреть вживую. Web dev-сервер не поднимал — ручная
  проверка в браузере не выполнялась, поведение закрыто тестами и сборкой.
- **Живые данные**: в dev-БД 59 товаров (один — остаток ручных проверок прошлых этапов), seed
  создаёт 58; подборки наполнились из демо-товаров (12 «лимит», 10 «кастом», 24 «ручная
  работа»). Существующие подборки повторный seed не трогает — правки редактора сохраняются.
- **Поиск товаров в админке** идёт через `/api/search` (нужен непустой `q` и embeddings); долг
  `search:rebuild` из этапа 6 остаётся — до него часть товаров перемещённых категорий может не
  находиться текстовым поиском с фильтром по категории.
- **Slug подборки** вводится вручную и не меняется после создания (ссылки `/selects/:slug`
  стабильны); обложек у подборок нет — схема их не предусматривает, карточки типографские.
# «Демо v2» · Этап 4 — Админка: категории (CRUD и проекция поиска)

**Дата:** 2026-12-24. **Статус:** закрыт по коду и автоматическим проверкам.
**План:** [`docs/product/demo-v2-plan.md`](../../product/demo-v2-plan.md), раздел «Этап 4».

## Что сделано

1. **API `/api/admin/categories` (только `ADMIN`).** `AdminCategoriesController`:
   `GET` — дерево категорий со счётчиком товаров (`productCount` — все товары категории),
   `POST` — создание, `PATCH /:id` — имя/родитель/позиция, `DELETE /:id` → `204`.
   DTO `admin-category.dto.ts` (`createCategorySchema`, `updateCategorySchema`), `slug` в
   `PATCH` не принимается; пустой `PATCH` — `422 VALIDATION_ERROR`.
2. **Домен `domain/category-tree.ts`.** Чистые функции: `buildCategoryPath`,
   `categoryDepth`, `collectSubtree`, `assertCategoryMoveAllowed` (`409 CATEGORY_CYCLE`),
   `rebuildSubtreePaths` (новые `path`/`depth` всей ветки), `nextSiblingPosition`.
3. **Репозитории.** `CategoryRepository` += `create`, `updateTree` (корень и потомки одной
   транзакцией), `delete`; `PrismaCategoryRepository` маппит уникальность slug в
   `409 SLUG_TAKEN`, нарушение FK — в `CATEGORY_NOT_FOUND` / `CATEGORY_NOT_EMPTY`.
   `ProductRepository` += `countByCategoryIds` (`groupBy`) и `listIdsByCategoryIds`.
4. **Use-case `AdminCategoryService`.**
   - `list()` — дерево + счётчики товаров;
   - `create()` — родитель проверяется, `slug` из `name` (`slugifyTitle` + `withSlugSuffix`
     при занятости), явный занятый — `409 SLUG_TAKEN`, `position` по умолчанию в конец
     соседей;
   - `update()` — перенос в себя/потомка → `409 CATEGORY_CYCLE`, пересчёт поддерева одной
     транзакцией; при смене имени/родителя обновляются снимок категорий и
     `ProductSearchDoc` товаров поддерева;
   - `delete()` — дети или товары → `409 CATEGORY_NOT_EMPTY`, иначе удаление и
     `removeCategories([slug])` в проекции поиска.
5. **Проекция поиска.** В порт `SearchProjection`/`SearchRepository` добавлен
   `removeCategories(slugs)` (`PrismaSearchRepository` — `deleteMany` по `slug`), чтобы
   удалённая категория уходила из `search.SearchCategory`; `applyCategories` не менялся.
   Ошибки проекции CRUD не отменяют (восстановит `npm run search:rebuild`).
6. **Web: слой API.** `api/catalog.ts` — `listAdminCategories`, `createCategory`,
   `updateCategory`, `deleteCategory`; `api/types.ts` — `AdminCategory`,
   `CreateCategoryInput`, `UpdateCategoryInput`.
7. **Web: раздел «Категории».** Новый `features/admin/CategoriesPage.tsx`: дерево с путями и
   числом товаров, форма создания (имя, необязательный slug, родитель), inline-правка
   (имя, select родителя без себя и своего поддерева, `slug` только для чтения),
   «Вверх/Вниз» с выравниванием `position` соседей, удаление с подтверждением и показом
   `409 CATEGORY_NOT_EMPTY` в строке, тосты и инвалидация `['admin-categories']`,
   `categories`, `products`, `search`.
8. **Навигация.** Вкладка «Категории» в `AdminLayout` (только `ADMIN`) и маршрут
   `/admin/categories` с `RequireRole roles={['ADMIN']}`. Витрина продолжает работать от
   `GET /api/categories`, `FALLBACK_NAV` не менялся.
9. **Тесты.**
   - API unit: новый `domain/category-tree.spec.ts` (7); новый
     `application/admin-category.service.spec.ts` (14: дерево и счётчики, генерация slug и
     суффикс, `SLUG_TAKEN`, неизвестный родитель, ошибка проекции, переименование и
     refresh, перенос поддерева, цикл, порядок без проекции, удаление с детьми/товарами,
     пустая категория + `removeCategories`);
   - API e2e: новый `test/e2e/admin-categories.e2e-spec.ts` (5: права `401/403/200` и дерево,
     создание + валидация, переименование + `ProductSearchDoc`, перенос + цикл, удаление
     непустой/пустой + очистка `SearchCategory`);
   - web: новый `features/admin/CategoriesPage.test.tsx` (7); `api/catalog.test.ts` (+4).
10. **Документация.** `docs/API.md` (раздел «Категории» в админке, коды
    `CATEGORY_CYCLE`, `CATEGORY_NOT_EMPTY`), `docs/DATA-MODEL.md` (инварианты дерева),
    `docs/ARCHITECTURE.md` (§3 — `catalog` и `AdminCategoryService`, §10 — категории есть,
    нет только покупателей и заказов), `docs/SECURITY.md` (ограничение сузилось до
    покупателей и заказов), `apps/web/README.md` (маршрут и описание раздела),
    `docs/DEMO.md` (§4.9 — сценарий администратора, §4.8, §7).

## Файлы

Созданы:
- `apps/api/src/modules/catalog/domain/category-tree.ts`
- `apps/api/src/modules/catalog/domain/category-tree.spec.ts`
- `apps/api/src/modules/catalog/application/dto/admin-category.dto.ts`
- `apps/api/src/modules/catalog/application/admin-category.service.ts`
- `apps/api/src/modules/catalog/application/admin-category.service.spec.ts`
- `apps/api/src/modules/catalog/presentation/admin-categories.controller.ts`
- `apps/api/test/e2e/admin-categories.e2e-spec.ts`
- `apps/web/src/features/admin/CategoriesPage.tsx`
- `apps/web/src/features/admin/CategoriesPage.test.tsx`
- `docs/history/dev_stages/demo-v2-stage4.md` (этот отчёт)

Изменены (API):
- `modules/catalog/domain/category.repository.ts`, `modules/catalog/infrastructure/prisma-category.repository.ts`
- `modules/catalog/domain/product.repository.ts`, `modules/catalog/infrastructure/prisma-product.repository.ts`
- `modules/catalog/application/admin-category.service.ts`, `modules/catalog/catalog.module.ts`, `modules/catalog/index.ts`
- `modules/search/domain/search.repository.ts`, `modules/search/application/search-projection.ts`,
  `modules/search/infrastructure/prisma-search.repository.ts`

Изменены (web):
- `api/catalog.ts`, `api/types.ts`, `api/catalog.test.ts`
- `features/admin/AdminLayout.tsx`, `app/App.tsx`

Документация: `docs/API.md`, `docs/DATA-MODEL.md`, `docs/ARCHITECTURE.md`,
`docs/SECURITY.md`, `docs/DEMO.md`, `apps/web/README.md`, `docs/product/demo-v2-plan.md`,
`docs/history/dev_stages/README.md`.

## Решения

- **Миграции нет.** Схема `catalog.Category` и индексы уже подходили; пересчёт `path`/`depth`
  поддерева идёт `UPDATE` в одной транзакции, `slug` неизменяем и защищён уникальным
  индексом. `ON DELETE RESTRICT` по `parentId` и `categoryId` — последняя страховка от
  потери данных при гонке.
- **`slug` не меняется** (по плану): переименование не ломает внешние ссылки и путь на
  витрине. Явный занятый `slug` при создании — `409 SLUG_TAKEN`, сгенерированный из имени
  получает суффикс `-2`, `-3`… (до 20 попыток).
- **Удаление категории чистит проекцию.** Существующий `applyCategories` делает только
  upsert по `slug`, поэтому в порт добавлен `removeCategories(slugs)` — иначе удалённая
  категория оставалась бы в `search.SearchCategory`. Полная замена набора категорий в
  `applyCategories` была бы рискованной для пустого списка.
- **`productCount` — все товары категории** (любой статус): тот же счётчик объясняет
  `409 CATEGORY_NOT_EMPTY` и не даёт «потерять» черновики/архив при удалении.
- **Порядок «Вверх/Вниз» — несколько `PATCH`** (выравнивание `position` по индексам
  соседей), не одна транзакция: для дерева из десятков категорий это приемлемо, дубли
  позиций у старых записей не ломают сортировку (`position`, затем `name`). Атомарный
  reorder отдельным маршрутом — вне плана.
- **Ошибки проекции не ломают CRUD**: снимок категорий и `ProductSearchDoc` обновляются
  best-effort (как в `CatalogService.listCategories`/`refreshSearch`), восстановление —
  `npm run search:rebuild`.

## Проверки

- `npm run check:all` — **exit 0** (API: eslint → depcruise → typecheck → unit 49 файлов /
  340 тестов → e2e 25 файлов / 162 теста; web: eslint → tsc → vitest 38 файлов / 137
  тестов; `search-schema-isolation.spec.ts` зелёный).
- `npm run api:build` — exit 0; `npm run web:build` — exit 0 (предупреждение Vite о чанке
  637.50 kB / 178.63 kB gzip — существующее ограничение сборки).
- Точечно: `npm run test:unit -w art-shop-backend -- src/modules/catalog` (12 файлов / 104
  теста), `npm run test:e2e -w art-shop-backend -- test/e2e/admin-categories.e2e-spec.ts`
  (5 тестов), `npm run test -w art-shop-web -- src/features/admin/CategoriesPage.test.tsx
  src/api/catalog.test.ts` (2 файла / 13 тестов).

## Ограничения и риски

- ручной браузерный сценарий `docs/DEMO.md` §4.9 («создать подкатегорию → перенести →
  переименовать → проверить витрину и поиск → удалить пустую») не выполнялся — нужен
  живой стенд;
- ручные прогоны этапов 1–3 (`docs/DEMO.md` §4.8, §4.2, §4.4) всё ещё не закрыты;
- `DELETE` категории, у которой одновременно появился товар или ребёнок, отдаёт
  `409 CATEGORY_NOT_EMPTY` через FK `P2003` (перехвачено в репозитории), но отдельного
  теста на эту гонку нет — штатный путь закрыт предпроверкой;
- демо-`seed:categories` остаётся как способ восстановить базовое дерево; админка с ним
  совместима (создаёт/меняет те же поля).

## Следующий шаг

Этап 5 — «Админка: покупатели» (`docs/product/demo-v2-plan.md`, раздел «Этап 5»).
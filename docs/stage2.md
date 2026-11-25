Этап 2 готов. DoD проверен на живой БД: юнит-тесты, интеграционный тест резерва, e2e по сценарию
§11.1 и ручной прогон `scripts/smoke-stage2.mjs` на собранном приложении.

## Что создано

```
prisma/schema/catalog.prisma
prisma/migrations/20261124232930_catalog_products/migration.sql   # + CHECK §9.2 + partial unique index
scripts/seed-categories.mjs
scripts/smoke-stage2.mjs

src/modules/catalog/
  domain/{category.entity,product.entity,stock.entity,listing-cursor,slug,price}.ts
  domain/{category,product,stock}.repository.ts
  application/{catalog.service,seller-catalog.service}.ts
  application/dto/{list-products.query,create-product.dto,adjust-stock.dto}.ts
  infrastructure/{prisma-category,prisma-product,prisma-stock}.repository.ts
  presentation/{catalog,categories,seller-catalog}.controller.ts
  catalog.module.ts  index.ts

src/shared/database/prisma-errors.ts       # + isUniqueViolationOn, violatesConstraint
test/integration/catalog-stock.integration-spec.ts
test/e2e/catalog.e2e-spec.ts
```

## DoD этапа 2

| Требование | Результат |
|---|---|
| Мастер публикует товар с вариантами | ✅ `POST /api/seller/products` (DRAFT) → `POST /:id/publish`; `priceFromMinor` = минимум по активным вариантам, первый вариант становится `isDefault` |
| Листинг с фильтрами и курсором | ✅ `GET /api/products`: `category` (поддерево по `path`), `minPriceMinor`/`maxPriceMinor`, `inStock`, keyset-курсор `(publishedAt, id)`, `limit ≤ 48` |
| Гонка за последний экземпляр даёт один `409` | ✅ интеграционный тест: два параллельных `reserve` — один `ok`, второй `OUT_OF_STOCK`/409, `reservedQty = 1` |
| MTO-переключение при `reservedQty > 0` отклоняется БД | ✅ прямой `UPDATE` падает на `ProductVariant_mto_no_reserve_chk`; сервис отдаёт `409 MTO_WITH_ACTIVE_RESERVATIONS` |
| `npm run check` | ✅ lint + depcruise (94 модуля, 0 нарушений) + `tsc` + 79 unit + 32 e2e/integration |
| Ручной прогон | ✅ 18/18 в `scripts/smoke-stage2.mjs` на `node dist/main.js` |

## Решения, принятые при реализации

1. **Slug товара уникален внутри мастерской** (`@@unique([shopId, slug])`, §6.3), поэтому карточка
   живёт по `/api/shops/:shopSlug/products/:slug`, а не по `/api/products/:slug`. Плоский путь
   потребовал бы глобальной уникальности, то есть правки схемы.
2. **Листинг — один сырой SQL-запрос.** «В наличии» — это `stockQty - reservedQty > 0`,
   а keyset-курсор — сравнение пары `(publishedAt, id)`; Prisma-фильтрами ни то, ни другое
   не выразить. Запрос лежит в `prisma-product.repository.ts` с комментарием.
3. **`Category.path` — со слэшами по краям** (`/dom-i-interer/tekstil/pledy/`): поддерево
   фильтруется `LIKE '/dom-i-interer/%'` без рекурсивных CTE. Справочник идемпотентно наполняет
   `npm run seed:categories` (14 категорий), админ-CRUD в MVP не нужен.
4. **`priceFromMinor` не приходит из формы** — считается по активным вариантам при создании
   и пересчитывается при публикации. Так листинг не может показать цену, которой нет.
5. **Резервы не выходят в HTTP.** `reserve`/`commit`/`release` — публичный
   API модуля для `orders` (этап 6). Гонка проверяется интеграционным тестом, а не эндпоинтом,
   которого в MVP не будет.
6. **Безлимитные варианты не резервируются**: `mto_no_reserve_chk` запрещает `reservedQty > 0`
   при `stockQty IS NULL`, поэтому `reserve` для MTO ничего не делает и не пишет резерв.
7. **`commit` списывает остаток, `release` — только `reservedQty`.** Оба идемпотентны по статусу
   резерва: повтор не двигает остатки и не плодит движения.
8. **Ошибки уникальности маппятся по имени индекса.** Prisma с драйвер-адаптером отдаёт
   `meta.target` непредсказуемо (колонки, имя индекса, только текст), поэтому появился
   `isUniqueViolationOn(error, 'slug')`; тот же фикс применён к `Shop.ownerUserId`.
9. **Интеграционные тесты идут тем же конфигом, что e2e** (`vitest.e2e.config.ts`,
   `test/**/*.integration-spec.ts`), на отдельной базе `art_shop_test`.

## Исправлено после перепроверки (2.2)

1. **`catalog` больше не читает `shops."Shop"`.** Листинг джойнил чужую схему, хотя MVP §4
   разрешает это только `search`. Теперь `shops` отдаёт `listActiveShopIds()`, SQL фильтрует
   `p."shopId" IN (…)`, а `shopSlug`/`shopName` добавляет `CatalogService` через `getShopsByIds`
   с защитным отбрасыванием скрытых мастерских. Ответ API не изменился; e2e добавлен кейс
   «скрытая мастерская исчезает из листинга и карточки».
2. **Имена публичного API приведены к §4:** `getProductCard` → `getProduct`,
   `commitReservation` → `commit`, `releaseReservation` → `release`.
3. **`GET /api/shops/me` доступен любому вошедшему** и отвечает `404 SHOP_NOT_FOUND`, если
   мастерской нет (раньше — `403 ROLE_REQUIRED`). Причина в `stage1.md`, §5.

## Ограничения этапа

- Вариант нельзя отредактировать или деактивировать: меняются только остаток и сам товар.
  Появится вместе с карточкой управления товаром.
- Нет архив/снятие с публикации (`ARCHIVED` в схеме есть, эндпоинт — позже).
- `reserve` открывает собственную транзакцию. На этапе 6 checkout будет вызывать его до создания
  заказов и компенсировать `releaseReservation` при сбое; полностью атомарный «заказ + резерв»
  потребует передавать unit-of-work — это зафиксировано в комментарии сервиса.
- `VIEW` и `salesCount` не пишутся: это этапы 7 и 6.
- Фильтр `inStock` считает MTO-вариант доступным (так и должно быть: срок изготовления,
  а не отсутствие товара).

## Как пользоваться

```bash
docker start art_shop_pg        # Postgres 18 + pgvector, порт 5433
npm run seed:categories         # справочник категорий (идемпотентно)
npm run dev                     # разработка
npm run check                   # lint + depcruise + typecheck + unit + e2e/integration
npm run build && npm start      # прод-сборка
node scripts/smoke-stage2.mjs   # ручная проверка на запущенном приложении
```

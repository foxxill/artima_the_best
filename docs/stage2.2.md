Готово. Полный объём API-правок выполнен, всё проверено на живой БД.

## Что изменено

**1. Контракт `GET /api/shops/me`**
- `shops.controller.ts` — метод больше не под `RolesGuard`: любой вошедший получает `200` или `404 SHOP_NOT_FOUND` («мастерской ещё нет»). `POST /api/shops` и `PATCH /api/shops/me` (роль `SELLER`) не тронуты.
- `auth-shop.e2e-spec.ts` — ожидание `404 SHOP_NOT_FOUND` вместо `403 ROLE_REQUIRED`.
- `smoke-stage1.mjs` — добавлена проверка «до создания `/shops/me` = 404» (17 проверок).

**2. Границы модулей (MVP §4: чужие таблицы читает только `search`)**
- `shops`: `ShopRepository.findActiveIds()` + `ShopsService.listActiveShopIds()`.
- `catalog`: из листинга убран `JOIN shops."Shop"`. SQL фильтрует `p."shopId" IN (Prisma.join(shopIds))`, а `shopSlug`/`shopName` собирает `CatalogService` через `getShopsByIds` с защитным отбрасыванием скрытых/неактивных мастерских. Пустой список витринных мастерских → пустая страница без SQL. Формат ответа API не изменился.
- Новый `catalog.service.spec.ts` (7 тестов): обогащение, фильтр `?shop=`, отбрасывание скрытой мастерской, пустой список, `404`/`422` на категорию и курсор, карточка.

**3. Имена публичного API по §4**
`getProductCard` → `getProduct`, `commitReservation` → `commit`, `releaseReservation` → `release` (сервис, контроллер, интеграционный тест, `stage2.md`).

**4. Документация**
- §4 — сноска: `upsertShop` реализован как `createShop`/`updateMyShop`, добавлены `listActiveShopIds` и `listCategories`.
- §7.8 — таблица эндпоинтов мастерской; у `/shops/me` явно: любой вошедший, `404` = мастерской нет.
- §10 — реестр кодов ошибок 401/403/404/409/412/422/500 и пояснение двойного статуса `CATEGORY_NOT_FOUND`.
- `stage1.md` — решение №8 (почему `/shops/me` без роли), `stage2.md` — раздел «Исправлено после перепроверки (2.2)», changelog MVP → **1.3**.

**5. `seed-demo.mjs`** — `ensureShop` различает `200` / `404` / всё остальное (раньше `500` молча считалось «мастерской нет»).

## Проверки

| Проверка | Результат |
|---|---|
| `npm run api:check` | ✅ lint + depcruise (0 нарушений) + `tsc` (src и test) + **86 unit** + **34 e2e/integration** (catalog 12, auth-shop 14, integration 8) |
| `npm run api:build` | ✅ Prisma generate + `tsc` |
| `npm run smoke:stage1` | ✅ 17/17, включая `до создания /shops/me = 404 SHOP_NOT_FOUND` |
| `npm run smoke:stage2` | ✅ 18/18 |
| `npm run web:check` | ✅ 7 тестов, lint, tsc — веб не тронут, контракт ответов прежний |
| Миграции | не нужны, схема БД не менялась |

## Что это даёт

- Веб-клиент теперь создаёт первую мастерскую без единой правки: `getMyShop()` уже трактует `404` как «мастерской нет».
- `catalog` соблюдает границу домена: единственное разрешённое чтение чужой таблицы (`search` → `catalog`/`cart`) осталось единственным.
- Второй веб-дефект (`disabled={field.unlimited}` в `ProductForm.tsx`) остаётся — он лечится только на фронте, API для него уже всё умеет.

Изменённые файлы: 13 в `apps/api` (+ новый `catalog.service.spec.ts`) и 3 в `docs/`.
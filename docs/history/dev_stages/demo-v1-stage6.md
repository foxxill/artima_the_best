# Демо v1 — этап 6 (Шесть категорий)

**Статус:** закрыт · **Дата:** 24.12.2026 · **Основа:** `docs/product/demo-v1-plan.md`, раздел
«Этап 6. Шесть категорий». Коммиты: 6a — `34ceefc` (данные и скрипт), 6b — этот (web, тесты,
документация). По решению владельца `npm run search:rebuild` в этапе не запускался.

## Цель

Верхний уровень каталога — шесть категорий стратегии вместо пяти; существующие подкатегории
сохраняют slug и распределяются по новым корням, товары не осиротеют.

## Что сделано — 6a (данные, коммит `34ceefc`)

- `apps/api/scripts/seed-categories.mjs`: новое дерево `TREE` из 6 корней (порядок = `position`):
  - `odezhda` «Одежда»: `futbolki-i-hudi`, `svitshoty`, `golovnye-ubory`, `nosti-i-perchatki`,
    `obuv` «Обувь» (новый);
  - `aksessuary` «Аксессуары»: `sumki`, `ukrasheniya` (`sergi`, `kolca`, `chokery-i-cepochki`),
    `aksessuary-dlya-gadzhetov`, `parfyumeriya`;
  - `dom` «Дом и объекты»: `svechi`, `keramika`, `tekstil` (`pledy`, `podushki`), `lampy`,
    `rabochee-prostranstvo`, `kancelariya` (`stikery`, `ruchki-i-zakladki`), `eko-tovary`;
  - `art-print` «Искусство и печать»: `postery`, `grafika` «Графика и иллюстрации» (новый),
    `fotografiya` «Фотография» (новый), `ziny`;
  - `kollektsionnoe` «Коллекционное»: `limited-dropy`, `figurki`, `znachki-i-nashivki`,
    `stikerpaki`, `vinil`;
  - `personalizaciya` «Кастом и персонализация»: `chehly`, `bloknoty`, `kruzhki-i-butylki`,
    `podarochnye-nabory`.
- `OBSOLETE`: `aksessuary` убран (снова корень), добавлен `{ slug: 'povsednevnost', fallbackSlug: 'dom' }`;
  `kartiny-i-postery` и `dekor` оставлены для идемпотентности.
- При удалении категории теперь удаляется и строка проекции
  `DELETE FROM "search"."SearchCategory" WHERE "slug" = $1` (раньше чистилась только `catalog`).
- Dev-БД: было 38 категорий / 5 корней / 38 строк `SearchCategory` — стало **42 / 6 / 42**;
  товаров **59** (не изменилось, `povsednevnost` прямых товаров не имела); `povsednevnost`
  отсутствует в `catalog."Category"` и в `search."SearchCategory"`. Новые пути: `postery`/`ziny` →
  `/art-print/...`, `ukrasheniya`/`chokery-i-cepochki` → `/aksessuary/ukrasheniya/...`,
  `kancelariya` → `/dom/kancelariya/`, `stikery` → `/dom/kancelariya/stikery/`.
- Идемпотентность: повторный запуск — без `rename/moved/removed/keep`, md5 снимка
  `catalog."Category"` до и после совпал (`5f9c934d…`).

## Что сделано — 6b (web, тесты, документация)

- `app/AppLayout.tsx`: `FALLBACK_NAV` — 6 корней с названиями стратегии.
- `features/catalog/categories.ts`: `SHORT_CATEGORY_NAMES` — 6 названий стратегии,
  `povsednevnost` убран.
- `features/home/categoryCovers.ts`: ключ `povsednevnost` убран; файл
  `public/design/categories/povsednevnost.jpg` оставлен в ассетах (не используется), новые
  обложки для `aksessuary`/`art-print` не добавлялись — `CategoryStrip` возьмёт обложку первого
  товара (`curatedCategoryCover → null`).
- `features/home/CategoryStrip.tsx`: `TILE_GRID` → `lg:grid-cols-7`, скелетон `count={7}`
  (6 корней + плитка «Все категории»).
- Тесты: `features/catalog/categories.test.ts` переписан под 6 корней; `HomePage.test.tsx`
  («Дом и объекты»); `CatalogPage.test.tsx` (чип «Одежда» с `title` из фикстуры, чип
  «Кастом и персонализация»).
- Документация: этот отчёт, строка «Демо v1 · 6» в индексе этапов, статусы «0–6» в
  `docs/product/demo-v1-plan.md` и `docs/product/README.md`, блок «Категории и коллекции» в
  `docs/DATA-MODEL.md`.

## Проверки

| Прогон | Результат |
|---|---|
| `node --check apps/api/scripts/seed-categories.mjs` | код 0 |
| `npm run seed:categories` | код 0; `removed povsednevnost`; «Категорий в справочнике: 42» |
| SQL по dev-БД | 42 категории / 6 корней / 59 товаров / 42 `SearchCategory` / 0 устаревших; повторный сид — md5 совпал, без `moved`/`removed` |
| `GET /api/categories` (API на 3100) | ровно 6 корней: `odezhda`, `aksessuary`, `dom`, `art-print`, `kollektsionnoe`, `personalizaciya`; детей 5/4/7/4/5/4 |
| `api:check` | unit 43 файла / 268 тестов; e2e + integration 21 файл / 142 теста (без изменений — API-код не менялся) |
| `web:check` | 24 файла / 73 теста |
| `api:build`, `web:build` | коды 0 |

## Замечания

- **`search:rebuild` отложен.** `SearchCategory` обновлён самим `seed:categories` (включая удаление
  `povsednevnost`), поэтому фильтр поиска по категориям уже работает с новым деревом. Старыми
  остаются `ProductSearchDoc.categoryPath/categoryTitle` у товаров перемещённых подкатегорий
  (`postery`, `ziny`, `chokery-i-cepochki`, `stikery`, `ruchki-i-zakladki`): текстовый поиск с
  фильтром по этим категориям до `npm run search:rebuild` может не находить товары. Каталог без
  `q` работает корректно (читает `catalog`). Запустить до демо или в следующем этапе: тогда же
  воркер пересчитает эмбеддинги (платные запросы AITunnel).
- **Названия новых листьев** выбраны при подготовке: `obuv` «Обувь», `grafika`
  «Графика и иллюстрации», `fotografiya` «Фотография». Меняются правкой `TREE` и повторным сидом.
- **`aksessuary`** создан заново: в `catalog` его не было (удалён на прошлых этапах), поэтому
  `SearchCategory` получил новую строку через upsert.
- **Ассеты и README.** `apps/web/README.md` (таблица обложек) и `CREDITS.md` не менялись —
  файлы на месте; актуализация README запланирована на этап 10.
- **API и миграции** не менялись; перезапуск процессов не нужен (категории читаются из БД
  без кеша). Старый процесс API на 3100 уже отдаёт новое дерево — проверено.
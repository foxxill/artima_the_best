# Этап 14 — витрина ARTIMA: редизайн (этап 1) и демо-фото (этап 1.1)

**Статус:** закрыт · **Дата:** 24.12.2026 · **Основа:** спецификация
`docs/main_spec/ARTIMA_Product_and_Brand_Strategy_v1.0.md` §1, §10, §17; ADR
`docs/decisions/0002-frontend-visual-system.md`
Этап 1 — коммит `1af82f0`; этап 1.1 — рабочее дерево (коммит после ревью).

## Цель

1. Перевести витрину на направление «Editorial Culture × Artistic Avant-garde» (§10):
   палитра, типографика, один сигнальный акцент, честные аналоги фич из макета.
2. Развести главную (`/`) и каталог (`/catalog`), собрать главную по макету: hero, плитки
   категорий, «Новое», баннеры подборок и «Стать автором».
3. Дать плитке товара быстрый «В корзину» и новые обложки, не трогая API.
4. Заменить графические заглушки и `picsum.photos` в демо-сиде на настоящие фото.

## Что сделано

### Этап 1 — визуальная система и структура (коммит `1af82f0`)

- **Токены** (`apps/web/src/styles.css`, Tailwind 4 `@theme`): `paper #F4F1EA`,
  `card #E9E5DC`, `ink #111110`, `muted #6F6A61`, `line #D3CDC0`, `signal #E8320C`,
  `lime #C9F200` (только баннер «Стать автором»); радиусы `rounded-card` 10px /
  `rounded-btn` 6px. Шрифты `Inter Tight` (700–900) + `Inter` (400–700) в `index.html`,
  `Unbounded` удалён.
- **UI-кит:** `src/ui/Container.tsx`, `Button.tsx` (+ `buttonClass`), `icons.tsx`;
  переписаны `Logo.tsx` (`ARTIMA.`), `Badge.tsx` (тон `signal`), `Chip.tsx`,
  `PageState.tsx` (скелетон принимает `className`).
- **Каркас и роуты:** `AppLayout.tsx` — шапка с поиском-пилюлей, рейл категорий, футер;
  `/` → `HomePage`, `/catalog` → `CatalogPage`; `CatalogHero.tsx` удалён; все `to="/"`
  переведены на `/catalog`; `HomePage` перенаправляет любые `/?…` на `/catalog`
  с сохранением параметров.
- **Главная** (`features/home/`): `Hero.tsx` (слоган `NOT FOR EVERYONE.`, тикер),
  `CategoryStrip.tsx`, `FeaturedProducts.tsx` («Новое», `sort=new`), `PromoBanners.tsx`
  (`ARTIMA SELECTS` по тегам-коллекциям + лаймовый `JOIN ARTIMA`), `HomePage.tsx`.
  «Best Sellers» и сердечки осознанно не делались: сортировки по продажам и API избранного
  нет, публикация товара не равна редакционному отбору (§6C).
- **Каталог:** `ProductTile.tsx`, `QuickAddButton.tsx` (запрашивает карточку товара и
  добавляет вариант по умолчанию/первый с остатком; гостя отправляет на `/login` с
  возвратом), `ProductGrid.tsx` упрощён (проп `className`).
- **Тесты веб:** `home/HomePage.test.tsx`, `catalog/ProductGrid.test.tsx` (переписан),
  `catalog/QuickAddButton.test.tsx` (новый), `catalog/CatalogPage.test.tsx` (обновлён).
- **Документы:** `apps/web/README.md`, `docs/DEMO.md` §4, `docs/ARCHITECTURE.md` §8,
  `docs/README.md`, новый ADR `docs/decisions/0002-frontend-visual-system.md`.

### Этап 1.1 — демо-фото вместо заглушек и `picsum`

- **Ассеты** `apps/web/public/design/` (51 файл, ~2,2 МБ): слоты `hero.jpg` (1400×1050),
  `categories/{odezhda,dom,personalizaciya,povsednevnost,kollektsionnoe}.jpg` (600×450),
  `banner-selects.jpg` (1000×700), `banner-join-chair.jpg` (700×900) и пул
  `products/*.jpg` (800×800, 42 файла: керамика, свечи, одежда, аксессуары, текстиль,
  канцелярия, украшения, коллекционное, парфюм, лампы, рабочий стол, подарки).
  `CREDITS.md` — происхождение и лицензии: плейсхолдеры под Unsplash License, не контент
  ARTIMA, таблица «файл → исходный ID».
- **Подключение в UI:** `Hero.tsx` — фото в скруглённой рамке на `card`-подложке с красным
  овалом (запрос `useProductList` ушёл); `PromoBanners.tsx` — фоновое ч/б фото с градиентом
  в `ARTIMA SELECTS` и фото стула в лаймовом баннере; новый
  `features/home/categoryCovers.ts` — карта корневых категорий → файл,
  `CategoryStrip.tsx` берёт курированную обложку и отключает запрос обложки (`enabled`),
  откат — первый товар категории, затем типографская плитка.
- **Демо-сид** `apps/api/scripts/seed-demo.mjs`: `WEB_PUBLIC_URL` (по умолчанию
  `http://localhost:5173`) → `imageUrls` = `${WEB_PUBLIC_URL}/design/products/<файл>`;
  `PRODUCT_IMAGES` — пул файлов по `categorySlug`, ротация обложек по кругу, одиночный пул
  даёт галерею из одного фото. Новые товары создаются с этими URL, **существующие**
  получают галерею через `PATCH /api/seller/products/:id` (бэкфилл без сброса БД).
- **CSRF в клиенте сида:** double-submit — `csrf_token` берётся из `GET /api/categories`
  и уходит заголовком `x-csrf-token`. Без этого `POST/PATCH` после входа отвечали
  `403 CSRF_TOKEN_INVALID` (в старом процессе API проверка не срабатывала).
- **API:** `imageUrls` в `create-product.dto.ts` — свой `refine` вместо `z.httpUrl()`:
  тот требует точку в домене и отвергал `localhost`, где живёт демо-статика. Абсолютные
  `http(s)`-URL с точкой или петлевым хостом проходят, относительные пути и прочие схемы —
  нет. Тесты в `create-product.dto.spec.ts` (localhost принят, `/design/...` отклонён).
- **Документы:** `docs/DEMO.md` (состояние стенда, пул галерей, fallback без S3),
  `apps/web/README.md` (секция «Демо-ассеты», правило обложек, этап 1.1), ADR-0002
  (последствия про ассеты), `apps/api/.env.example` (комментарий к `WEB_PUBLIC_URL`).

## Проверки

- `npm run web:check` — **exit 0**: eslint, tsc, 17 тест-файлов / 53 теста;
- `npm run web:build` — **exit 0** (только предупреждение о размере чанка);
- backend: `npm run lint`, `npm run typecheck` — **exit 0**; unit 40 файлов / 232 теста;
  DTO-спека 7/7; e2e `catalog` 15/15;
- `npm run seed:demo` против `http://localhost:3100` — **exit 0** («6 мастерских,
  58 товаров»), галереи существующих товаров обновлены через `PATCH`;
- в выдаче `GET /api/products` нет `picsum.photos`, 105 ссылок на
  `http://localhost:5173/design/products/…`, статика отвечает `200 image/jpeg`.

## Что сделать при выкатке

1. Web поднять на адресе из `WEB_PUBLIC_URL` (по умолчанию `http://localhost:5173`); если
   хост/порт другой — поправить `WEB_PUBLIC_URL` в `apps/api/.env`.
2. `npm run seed:categories && npm run seed:demo` — сид проставит галереи новым товарам и
   перепишет галереи существующих (сброс БД не нужен).
3. API перезапустить: `POST/PATCH` теперь требуют CSRF, а `imageUrls` принимает `localhost`.

## Ограничения и следующий шаг

- Фото — плейсхолдеры под Unsplash License: перед продакшеном заменить собственной съёмкой
  или галереями авторов через медиа-пайплайн (`POST /api/media/uploads`).
- Демо-фото раздаёт фронтенд (`apps/web/public/design/`), а не медиа-хранилище: для прода
  либо тот же хост/CDN, либо перевод галерей в медиа-пайплайн.
- Сеть окружения: `unsplash.com`/`pexels.com`/`pixabay.com` и поисковики недоступны напрямую
  (таймауты, капча, 429), поэтому файлы получены по известным ID Unsplash через прокси
  `wsrv.nl` с локальным кропом `sharp`. Скрипт подбора в репозиторий не вносился —
  источники зафиксированы в `CREDITS.md`.
- Остальные страницы (карточка товара, корзина, checkout, заказы, авторизация, профиль,
  кабинет мастера) остаются в старой стилистике: следующие этапы — каталог (фильтры и
  мобильные панели), карточка товара, Brand Space, затем остальные разделы.

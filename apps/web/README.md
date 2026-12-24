# apps/web — витрина ARTIMA

SPA на Vite 8 + React 19 + TypeScript + Tailwind 4. Без SSR: важнее скорость и простая
cookie-авторизация.

## Дизайн-система

Визуальное направление — «Editorial Culture × Artistic Avant-garde»
(`docs/main_spec/ARTIMA_Product_and_Brand_Strategy_v1.0.md`, §10, и ADR
`docs/decisions/0002-frontend-visual-system.md`): плотная журнальная типографика, крупные
заголовки прописными, тёплая бумага и один сигнальный акцент.

Токены объявлены в `src/styles.css` через Tailwind 4 `@theme`:

| Токен | Значение | Где применяется |
|---|---|---|
| `paper` | `#F4F1EA` | фон страниц |
| `card` | `#E9E5DC` | подложки фото и плиток |
| `ink` | `#111110` | текст, основные кнопки |
| `muted` | `#6F6A61` | вторичный текст |
| `line` | `#D3CDC0` | границы и разделители |
| `signal` | `#E8320C` | красный акцент: точка логотипа, бейдж корзины, точка в hero, бейдж `NEW` |
| `lime` | `#C9F200` | только баннер «Стать автором» |

Шрифты: `Inter Tight` (700–900) — заголовки (`font-display`), `Inter` (400–700) — текст;
подключены в `index.html`. Радиусы: `rounded-card` (10px), `rounded-btn` (6px).

Язык интерфейса — русский, цены — рубли (API хранит копейки, `src/lib/money.ts`).
По-английски остаются только бренд-константы: `ARTIMA.`, слоган `NOT FOR EVERYONE.`,
`Independent design. Individual identity.`, акценты `NEW IN`, `ARTIMA SELECTS`, `JOIN ARTIMA`.

## Демо-ассеты

`public/design/` — статика-плейсхолдер для демо-стенда (не контент ARTIMA, происхождение
и лицензии — в `public/design/CREDITS.md`, все файлы под Unsplash License):

| Что | Файлы | Где используется |
|---|---|---|
| Hero | `design/hero.jpg` (1400×1050) | `features/home/Hero.tsx` |
| Обложки корневых категорий | `design/categories/{odezhda,dom,personalizaciya,povsednevnost,kollektsionnoe}.jpg` (600×450) | `features/home/CategoryStrip.tsx` через `features/home/categoryCovers.ts` |
| Баннеры | `design/banner-selects.jpg` (1000×700), `design/banner-join-chair.jpg` (700×900) | `features/home/PromoBanners.tsx` |
| Пул товаров | `design/products/*.jpg` (800×800, 42 файла) | `apps/api/scripts/seed-demo.mjs` → `imageUrls` товаров |

Как устроено:

- обложки корневых категорий берутся из `categoryCovers.ts` по `slug`; для остальных
  категорий и при отсутствии файла — откат на первый товар категории
  (`GET /api/products?category=…&limit=1`), затем на типографскую плитку;
- товары демо-сида ссылаются на `design/products/*.jpg` абсолютными URL от
  `WEB_PUBLIC_URL` (по умолчанию `http://localhost:5173`) — API принимает только
  `http(s)`-ссылки, поэтому web должен быть доступен по этому адресу;
- замена: положить свои файлы с теми же именами (или поправить `PRODUCT_IMAGES`) и
  повторить `npm run seed:demo` — сид обновит галереи существующих товаров;
- перед продакшеном эти файлы заменяются собственной съёмкой или галереями авторов
  (медиа-пайплайн API: `POST /api/media/uploads`).

## Запуск

```powershell
npm run web:dev      # Vite на http://localhost:5173 (из корня репозитория)
npm run web:build    # tsc --noEmit + vite build → apps/web/dist
npm run web:check    # eslint + tsc + vitest
```

Нужен запущенный API (`npm run api:dev`) и демо-данные (`npm run seed:demo`). Запросы идут на
`/api` через прокси Vite; цель меняется `VITE_API_PROXY_TARGET` в `apps/web/.env.local`
(по умолчанию `http://localhost:3000`).

## Структура

```
src/
├── api/        # fetch-клиент, типы контрактов, модули эндпоинтов
├── app/        # роутинг, layout, сессия, query-client, RequireAuth
├── features/   # home, catalog, product, search, selects, cart, orders, seller, shop,
│               # profile, community, reviews, recommendations, auth, admin, not-found
├── lib/        # деньги (копейки ↔ рубли), даты (isNewProduct)
├── ui/         # Container, Button, icons, Logo, Chip, Badge, PageState
└── test/       # setup для Testing Library
```

## Маршруты

| Путь | Страница | Основные API |
|---|---|---|
| `/` | главная: hero `NOT FOR EVERYONE.`, плитки категорий с обложками, «Новое» (`NEW IN`), баннеры подборок (скрыт, пока нет опубликованных) и «Стать брендом», «Для вас» | `GET /api/categories`, `/api/products?sort=new`, `/api/collections`, `/api/recommendations` |
| `/catalog` | каталог и поиск: `?q=`, категории, метки-теги, фильтры, сортировка, пагинация | `GET /api/products`, `/api/search`, `/api/categories` |
| `/selects`, `/selects/:slug` | подборки редакции ARTIMA SELECTS: список и карточка с товарами; метка «Партнёрский материал» | `GET /api/collections`, `/api/collections/:slug` |
| `/shops/:shopSlug` | витрина мастерской | `GET /api/shops/:slug`, `/api/products?shop=` |
| `/shops/:shopSlug/products/:productSlug` | карточка товара, варианты, отзывы (средняя оценка, форма после получения заказа, скрытие для `ADMIN`/`MODERATOR`) | `GET /api/shops/:shopSlug/products/:slug`, `/api/products/:id/reviews*` |
| `/login`, `/register` | вход и регистрация по email+паролю | `POST /api/auth/login`, `/api/auth/register` |
| `/cart` | корзина: группировка по мастерским | `GET/POST/PATCH/DELETE /api/cart*` |
| `/checkout` | контакты, доставка, итог | `POST /api/checkout` (`Idempotency-Key`) |
| `/orders`, `/orders/:id` | заказы и заказ: история, действия; часть личного кабинета | `GET /api/orders*`, `POST .../complete`, `.../cancel` |
| `/favorites` | избранное покупателя: сетка отмеченных товаров, сердечко на плитке снимает метку | `GET /api/me/favorites`, `PUT/DELETE /api/me/favorites/:productId` |
| `/following` | подписки: бренды с отпиской и лента «Новинки брендов» (до 24 товаров) | `GET /api/me/follows`, `PUT/DELETE /api/me/follows/:shopId` |
| `/seller`, `/seller/orders` | кабинет автора: навигация, сводка, товары и жизненный цикл, заказы мастерской | `/api/shops/me`, `/api/seller/products*`, `/api/seller/orders*` |
| `/pay/sbp/:orderId`, `/dev/pay/:orderId` | демо-оплата (`PAYMENT_FAKE_UI=sbp\|dev`) | `POST /api/orders/:id/pay` |
| `/profile` | центр аккаунта: имя, телефон, аватар, роли, быстрые переходы и последние заказы | `GET/PATCH /api/profile`, `GET /api/orders` |

## Что важно помнить

- старые адреса `/?category=…`, `/?q=…` и любые другие `/?…` `HomePage` перенаправляет на
  `/catalog` с теми же параметрами — внешние ссылки не ломаются;
- плитка товара (`features/catalog/ProductTile.tsx`) несёт кнопку быстрого «В корзину»
  (`QuickAddButton.tsx`): она запрашивает карточку товара и добавляет вариант по умолчанию
  (или первый доступный с остатком), гостя отправляет на `/login` с возвратом; выбор
  конкретного варианта — на странице товара;
- обложка плитки категории — сначала курированный файл из `features/home/categoryCovers.ts`
  (только корневые категории), иначе первый товар категории (`GET /api/products?category=…&limit=1`):
  отдельного поля картинки у категории нет, при пустой категории — типографская плитка;
- «Best Sellers» из ранних макетов не реализован осознанно: сортировки по продажам нет,
  а публикация товара не равна редакционному отбору ARTIMA (§6C спецификации), поэтому на
  главной блок «Новое» (`sort=new`);
- сердечки избранного (этап 8) — сосед ссылки в `ProductTile` (`FavoriteButton`), поэтому
  плитка получила `relative`, а кнопка — `absolute right-2 top-2`; состояние берётся из
  общего кэша `['favorites']` (гость запросов не делает, клик уводит на `/login` с
  возвратом); подписка на бренд — `FollowButton` в шапке витрины и в `/following`, лента
  подписок — до 24 новинок;
- отзывы (этап 9) — `ReviewsBlock` на странице товара: средняя оценка и только видимые
  отзывы, форма доступна покупателю с полученным заказом (`eligibility`), свой скрытый отзыв
  виден автору с пометкой; `ADMIN`/`MODERATOR` скрывают отзыв с обязательной внутренней
  причиной; ключи кэша избранного, подписок и `eligibility` включают `userId` — после выхода
  чужое состояние не показывается;
- подборки ARTIMA SELECTS собираются вручную в админке `/admin/collections` (вкладка
  «Подборки», роли `ADMIN`/`EDITOR`): поиск товаров, порядок, публикация; на главной баннер
  `ARTIMA SELECTS` показывается только при наличии опубликованных подборок, а чипы каталога
  «Метки» — это теги товаров, не подборки;
- `slug` товара генерирует сервер из названия (транслит, `-2` при занятости) — в форме создания
  поля нет, а `CreateProductInput.slug` необязателен;
- типы ответов синхронизируются с бэкендом **вручную** (`src/api/*-types.ts`), OpenAPI в MVP нет;
- ошибки приходят конвертом `{ code, message, details?, requestId }` → `ApiError`
  (`src/api/client.ts`); полный контракт — `docs/API.md`;
- деньги — только копейки (`*Minor`), форматирование — `src/lib/money.ts`;
- вход — `httpOnly` cookie `access_token`; в dev cookie same-origin за счёт прокси, в проде
  фронт и API должны жить на одном сайте за reverse proxy;
- после создания мастерской сервер перевыпускает cookie с ролью `SELLER`, интерфейс
  инвалидирует `/api/auth/me`.

## Чего в UI пока нет

- редактирования галереи после создания товара (при создании фото загружаются в S3 или
  задаются внешними URL, до 10);
- реальной оплаты: `/pay/sbp` и `/dev/pay` — заглушки, деньги не списываются;
- журнала и страницы «О проекте» — соответствующих API нет.

## Этапы переделки дизайна

Этап 1 (сделан): дизайн-токены, UI-кит, новый `AppLayout`, главная `/`, каталог на `/catalog`,
новые плитки товара и быстрый «В корзину».
Этап 1.1 (сделан): фото-плейсхолдеры в `public/design/` (hero, обложки категорий, баннеры,
пул товаров) и подключение их в hero/баннеры/плитки; демо-сид переведён с `picsum.photos`
на локальные файлы.
Сделан центр аккаунта (`/profile`, `/orders`) и кабинет автора (`/seller`, `/seller/orders`):
общая навигация, сводка по витрине и заказам, действия жизненного цикла товара.
Следующие этапы: каталог (фильтры и мобильные панели), карточка товара, Brand Space.

## Тесты

`vitest` + `jsdom` (Testing Library): деньги и конверт ошибок, query string листинга,
главная (`HomePage`), быстрый add-to-cart (`QuickAddButton`), страницы каталога, товара,
корзины, checkout, редактирование товара, профиль и роли, действия жизненного цикла товара,
избранное и подписки (`FavoriteButton`, `FollowButton`, `/favorites`, `/following`),
отзывы (`ReviewsBlock`), рекомендации, `shortCategoryName`, `isNewProduct`. Запросы подменяются через `vi.mock`
модулей `src/api` (MSW не используется).


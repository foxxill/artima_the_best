# apps/web — витрина artima

SPA на Vite 8 + React 19 + TypeScript + Tailwind 4. Без SSR: важнее скорость и простая
cookie-авторизация. Дизайн-токены — в `src/styles.css` через Tailwind 4 `@theme` (палитра
`paper`/`ink`/`line`/`accent`, шрифты `Unbounded` + `Inter` подключены в `index.html`).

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
├── features/   # auth, catalog, product, search, cart, orders, seller, shop, profile,
│               # recommendations, not-found
├── lib/        # деньги (копейки ↔ рубли), даты (isNewProduct)
├── ui/         # Logo, Chip, Badge, PageState
└── test/       # setup для Testing Library
```

## Маршруты

| Путь | Страница | Основные API |
|---|---|---|
| `/` | витрина: hero, рейл категорий, коллекции, фильтры, сортировка, «для вас» | `GET /api/categories`, `/api/products`, `/api/recommendations` |
| `/shops/:shopSlug` | витрина мастерской | `GET /api/shops/:slug`, `/api/products?shop=` |
| `/shops/:shopSlug/products/:productSlug` | карточка товара и варианты | `GET /api/shops/:shopSlug/products/:slug` |
| `/login`, `/register` | вход и регистрация по email+паролю | `POST /api/auth/login`, `/api/auth/register` |
| `/cart` | корзина: группировка по мастерским | `GET/POST/PATCH/DELETE /api/cart*` |
| `/checkout` | контакты, доставка, итог | `POST /api/checkout` (`Idempotency-Key`) |
| `/orders`, `/orders/:id` | заказы и заказ: история, действия | `GET /api/orders*`, `POST .../complete`, `.../cancel` |
| `/seller`, `/seller/orders` | кабинет мастера и заказы мастерской | `/api/shops/me`, `/api/seller/products*`, `/api/seller/orders*` |
| `/pay/sbp/:orderId`, `/dev/pay/:orderId` | демо-оплата (`PAYMENT_FAKE_UI=sbp\|dev`) | `POST /api/orders/:id/pay` |
| `/profile` | имя, телефон, аватар | `GET/PATCH /api/profile` |

## Что важно помнить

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
- снятия с публикации, архивации и скрытия товара: API есть (`PATCH .../visibility`,
  `POST .../unpublish|archive|restore`), в кабинете — только публикация;
- реальной оплаты: `/pay/sbp` и `/dev/pay` — заглушки, деньги не списываются.

## Тесты

`vitest` + `jsdom` (Testing Library): деньги и конверт ошибок, query string листинга,
страницы каталога, товара, корзины, checkout, редактирование товара, рекомендации,
`shortCategoryName`, `isNewProduct`. Запросы подменяются через `vi.mock` модулей `src/api`
(MSW не используется).

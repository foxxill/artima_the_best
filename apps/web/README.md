# apps/web — витрина artima

SPA на Vite 8 + React 19 + TypeScript + Tailwind 4. Собирается в статические файлы; серверного
рендеринга нет — для MVP важнее скорость и простая cookie-авторизация.

Дизайн-система — в `src/styles.css` через Tailwind 4 `@theme`: тёплая бумага `paper`,
почти чёрный `ink`, hairline `line` и кислотный `accent`; шрифты `Unbounded` (display) и
`Inter` (текст) подключены в `index.html` с системным fallback.

## Команды

```powershell
npm run web:dev      # Vite на http://localhost:5173 (из корня репозитория)
npm run web:build    # tsc --noEmit + vite build → apps/web/dist
npm run web:check    # eslint + tsc + vitest
```

Для данных поднимите API (`npm run api:dev`) и загрузите демо: `npm run seed:demo`.

## Структура

```
src/
├── api/        # клиент (fetch + cookie), типы ответов, модули эндпоинтов
├── app/        # маршруты, layout, сессия, query-client
├── features/   # auth, cart, catalog, product, search, recommendations, shop, profile, seller, orders, not-found
├── lib/        # деньги (копейки ↔ рубли), даты (isNewProduct)
├── ui/         # Logo, Chip, Badge, PageState, ProductGridLoading
└── test/       # setup для Testing Library
```

Каталог: `CatalogPage` (состояние в URL), `CatalogHero`, `CategoryRail`, `CollectionChips`,
`FilterBar`, `ProductGrid`. Верхние группы в шапке и рейле сокращаются через
`shortCategoryName` (`categories.ts`), полное название показывается в `h1` выбранной
категории и в подвале.

## Маршруты

| Путь | Страница | API |
|---|---|---|
| `/` | витрина artima: hero, рейл категорий, коллекции, фильтры, сортировка, «показать ещё», «для вас» | `GET /api/categories`, `GET /api/products`, `GET /api/recommendations` |
| `/shops/:shopSlug` | витрина мастерской | `GET /api/shops/:slug`, `GET /api/products?shop=` |
| `/shops/:shopSlug/products/:productSlug` | карточка товара и варианты | `GET /api/shops/:shopSlug/products/:slug` |
| `/login` | вход по email+паролю | `POST /api/auth/login` |
| `/register` | регистрация покупателя | `POST /api/auth/register` |
| `/cart` | корзина: группировка по мастерским, количество, удаление | `GET /api/cart`, `POST/PATCH/DELETE /api/cart/items*` |
| `/checkout` | контакты, доставка по мастерским, итог | `POST /api/checkout` (`Idempotency-Key`) |
| `/orders` | мои заказы | `GET /api/orders` |
| `/orders/:id` | заказ, история, действия | `GET /api/orders/:id`, `POST .../complete`, `POST .../cancel` |
| `/seller/orders` | заказы мастерской, отправка | `GET /api/seller/orders`, `POST .../ship`, `POST .../cancel` |
| `/pay/sbp/:orderId` | демо-оплата через СБП (тестовый режим) | `POST /api/orders/:id/pay` |
| `/dev/pay/:orderId` | отладочное подтверждение fake-оплаты | `POST /api/orders/:id/pay` |
| `/profile` | имя, телефон, аватар | `GET/PATCH /api/profile` |
| `/seller` | создание мастерской, товары, публикация, остатки, редактирование товара и настроек | `POST /api/shops`, `GET/PATCH /api/shops/me`, `/api/seller/products*` |

## Контракт с API

Полный контракт — `docs/API.md`. Ниже — только то, что важно фронтенду.

- Типы ответов повторяют серверные интерфейсы вручную (`src/api/types.ts`). При изменении
  ответа на бэкенде тип нужно поправить здесь — OpenAPI в MVP нет.
- Ошибки приходят конвертом `{ code, message, details?, requestId }` и превращаются в `ApiError`
  (`src/api/client.ts`); UI показывает `message` и `code`.
- Деньги — только копейки (`*Minor`), форматирование на фронте (`src/lib/money.ts`).
- Листинг принимает `tags` (CSV, OR), `sort=new|price_asc|price_desc`; элемент содержит
  `tags`, `category { slug, name }`, `leadTimeDays`. Поиск (`/api/search`) сортировку и теги
  не поддерживает — в режиме поиска эти контролы скрыты.
- Вход — `httpOnly` cookie `access_token`. В dev запросы идут на `/api` через прокси Vite, поэтому
  cookie same-origin. В проде фронт и API обязаны жить на одном сайте (`/api` за реверс-прокси),
  иначе браузер не отправит cookie при `SameSite=Lax`.
- После создания мастерской сервер перевыпускает cookie с ролью `SELLER`; интерфейс обновляет
  сессию через инвалидацию запроса `/api/auth/me`.

## Чего в этом срезе нет

- реальной оплаты: `/pay/sbp` и `/dev/pay` — заглушки, деньги не списываются, в БД
  провайдер `fake`;
- редактирования галереи после создания товара: при создании фото загружаются в MinIO
  или задаются внешними URL (до 10);
- снятия с публикации/архивации и скрытия товара/мастерской (API `PATCH` меняет поля,
  но статусные операции ещё не выведены в UI).

## Тесты

`vitest` + `jsdom`: разбор денег и конверта ошибок API, сборка query string листинга,
страница каталога (поиск/degraded, hero, категория, коллекции, сортировка, короткие подписи
верхних групп), `shortCategoryName`, карточка товара (бейджи и вторая картинка),
`isNewProduct`, страница корзины, checkout, редактирование товара, блок рекомендаций.
Запросы в компонентных тестах подменяются через `vi.mock` модулей `src/api`; MSW не нужен.

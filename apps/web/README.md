# apps/web — фронтенд MVP

SPA на Vite 8 + React 19 + TypeScript + Tailwind 4. Собирается в статические файлы; серверного
рендеринга нет — для MVP важнее скорость и простая cookie-авторизация.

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
├── features/   # auth, cart, catalog, product, search, shop, profile, seller, not-found
├── lib/        # деньги: копейки ↔ рубли, Intl.NumberFormat
├── ui/         # небольшие презентационные компоненты
└── test/       # setup для Testing Library
```

## Маршруты

| Путь | Страница | API |
|---|---|---|
| `/` | каталог: категории, цена, наличие, «показать ещё» | `GET /api/categories`, `GET /api/products` |
| `/shops/:shopSlug` | витрина мастерской | `GET /api/shops/:slug`, `GET /api/products?shop=` |
| `/shops/:shopSlug/products/:productSlug` | карточка товара и варианты | `GET /api/shops/:shopSlug/products/:slug` |
| `/login` | вход по email (MVP-заглушка) | `POST /api/auth/dev-login` |
| `/cart` | корзина: группировка по мастерским, количество, удаление | `GET /api/cart`, `POST/PATCH/DELETE /api/cart/items*` |
| `/profile` | имя, телефон, аватар | `GET/PATCH /api/profile` |
| `/seller` | создание мастерской, товары, публикация, остатки | `POST /api/shops`, `/api/shops/me`, `/api/seller/products*` |

## Контракт с API

- Типы ответов повторяют серверные интерфейсы вручную (`src/api/types.ts`). При изменении
  ответа на бэкенде тип нужно поправить здесь — OpenAPI в MVP нет.
- Ошибки приходят конвертом `{ code, message, details?, requestId }` и превращаются в `ApiError`
  (`src/api/client.ts`); UI показывает `message` и `code`.
- Деньги — только копейки (`*Minor`), форматирование на фронте (`src/lib/money.ts`).
- Вход — `httpOnly` cookie `access_token`. В dev запросы идут на `/api` через прокси Vite, поэтому
  cookie same-origin. В проде фронт и API обязаны жить на одном сайте (`/api` за реверс-прокси),
  иначе браузер не отправит cookie при `SameSite=Lax`.
- После создания мастерской сервер перевыпускает cookie с ролью `SELLER`; интерфейс обновляет
  сессию через инвалидацию запроса `/api/auth/me`.

## Чего в этом срезе нет

- оформления заказа и оплаты (этап 6 бэкенда) — кнопка «Оформить заказ» отключена;
- рекомендаций (этап 7); поиск и «похожие» уже есть (этапы 3–4);
- загрузки файлов: фото товара — только внешние URL (до 10);
- редактирования и архивации товара, настроек мастерской (API готов, формы появятся позже).

## Тесты

`vitest` + `jsdom`: разбор денег и конверта ошибок API, страница корзины (пустое состояние,
группировка по мастерским, недоступный товар). Запросы в компонентных тестах подменяются через
`vi.mock` модулей `src/api`; MSW не нужен.

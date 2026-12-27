# ARTIMA — план «Кабинеты v1»: кабинет покупателя и рабочий кабинет бренда

> **Архив.** Цикл закрыт, этап 5 (аналитика) отложен 2026-12-27. Актуальное состояние — [../STATUS.md](../STATUS.md), активный план — [product-map-plan-v1.md](product-map-plan-v1.md).

**Статус:** цикл закрыт (архив; этап 5 отложен). Этап 0 закрыт ([отчёт](../history/dev_stages/cabinets-v1-stage0.md)); этап 1 закрыт по коду и автоматике ([отчёт](../history/dev_stages/cabinets-v1-stage1.md)); этапы 2, 3, 4, 6, 7 и 8 закрыты полностью — миграции применены, e2e зелёные ([отчёты](../history/dev_stages/cabinets-v1-stage2.md), [3](../history/dev_stages/cabinets-v1-stage3.md), [4](../history/dev_stages/cabinets-v1-stage4.md), [6](../history/dev_stages/cabinets-v1-stage6.md), [7](../history/dev_stages/cabinets-v1-stage7.md), [8](../history/dev_stages/cabinets-v1-stage8.md)); этап 5 отложен решением от 2026-12-27 (метрики выводимы, материализация преждевременна).
**Дата:** 2026-12-25.
**Основа:** запрос владельца от 2026-12-25 (список возможностей покупателя и автора/бренда), аудит
репозитория на HEAD `396a15e`, [`ARCHITECTURE.md`](../ARCHITECTURE.md), [`API.md`](../API.md),
[`DATA-MODEL.md`](../DATA-MODEL.md), [`ROADMAP.md`](../ROADMAP.md), ADR-0001…0003.
**Как читать:** это задание для исполнителя: атомарные шаги с путями, именами, аналогами и
критериями проверки. Статусы этапов обновляются прямо здесь после отчёта в
`docs/history/dev_stages/`.

## 0. Контекст для исполнителя

### Решения владельца

| Вопрос | Решение | Что это значит для плана |
|---|---|---|
| Объём цикла | этапы 0–8: кабинет покупателя и инструменты бренда; **денежный контур не трогаем** | возвраты, выплаты, реальный платёж, промокоды и скидки — отдельный цикл |
| Кабинет покупателя | объединить профиль, заказы, избранное, бренды и отзывы в раздел `/account` | единый каркас с вкладками; старые маршруты — редиректы |
| Персональные подборки | покупатель создаёт собственные коллекции | новая схема в `community`; публичных ссылок и шеринга в цикле нет |
| Адреса доставки | адресная книга покупателя | схема `users.Address`; checkout не меняет контракт — подстановка текста в поле `address` |
| Уведомления | только лента в приложении и настройки событий | писем и push нет: провайдера и Outbox в проекте нет (ADR-0004) |
| Аналитика бренда | просмотры, избранное, корзина, оплаченные заказы, выручка, комиссия, выплата к получению, конверсия, топ товаров, динамика по дням | новый модуль `analytics` без своей схемы; история выплат и возвратов — вне цикла |
| Управление товарами | массовые операции, копирование, планирование публикации, сроки изготовления | коллекции бренда на витрине, скидки, промокоды, персонализация — вне цикла |
| Работа с покупателями | ответы на отзывы, уведомления о новых заказах | индивидуальные (кастомные) заказы и Q&A — вне цикла: Q&A в системе нет |
| Формат работы | сначала план в документации, потом строго по нему | статусы и отчёты по этапам; нормативные доки обновляются в том же этапе |

### Что уже есть (точка старта)

- «Демо v2» закрыт: витрина и каталог, бренды и заявки на допуск, заказы с fake-оплатой,
  подборки ARTIMA SELECTS, избранное и подписки, отзывы, админка `/admin` (бренды, товары,
  отзывы, покупатели, заказы — чтение, категории, подборки, команда), кабинет бренда с
  галереей, категорией и seller-заказами.
- Модули API: `identity`, `users`, `shops`, `catalog`, `media`, `cart`, `editorial`, `community`,
  `reviews`, `orders`, `payments`, `search`, `platform`, `health`.
- Покупатель: `/profile` (имя, телефон, аватар), `/orders` и `/orders/:id`, `/favorites`,
  `/following`; всё под `RequireAuth`, навигация — `AccountNav`.
- Бренд: `/seller` (сводка, товары, «Новый товар», настройки, заявка), `/seller/orders`
  (детали, отправка, отмена), `leadTimeDays` у товара и варианта.
- Документация: `docs/ARCHITECTURE.md`, `docs/API.md`, `docs/DATA-MODEL.md`, `docs/DEMO.md`,
  `docs/DEPLOYMENT.md`, `docs/SECURITY.md`, `docs/TESTING.md`, `docs/ROADMAP.md`.
- Проверки cycles «Демо v2» были зелёными на момент закрытия (см. отчёты
  `docs/history/dev_stages/demo-v2-stage*.md`). Первым действием этапа 1 запустить
  `npm run check:all` (нужна БД на `5433`) и зафиксировать результат в отчёте этапа.

### Разрывы, которые закрывает этот цикл

| # | Разрыв | Где | Этап |
|---|---|---|---|
| 1 | кабинет покупателя разрознен: 4 разных страницы, нет «Моих отзывов» | `apps/web/src/features/{profile,orders,community}`, `modules/reviews` | 1 |
| 2 | нет адресной книги: адрес вводится строкой при каждом checkout | `schema/users.prisma`, `features/orders/CheckoutPage.tsx` | 2 |
| 3 | персональных подборок покупателя нет (есть только редакционные `editorial.Collection`) | `schema/community.prisma`, `modules/community` | 3 |
| 4 | уведомлений нет: ни ленты, ни настроек событий | новый `modules/notifications` | 4 |
| 5 | нет аналитики бренда: сырые данные есть, агрегатов и портов нет | новый `modules/analytics`, порты `search`/`community`/`orders`/`catalog` | 5 |
| 6 | нет массовых операций, копирования товара и массового срока изготовления | `modules/catalog/application/seller-catalog.service.ts`, `features/seller/SellerProducts.tsx` | 6 |
| 7 | публикация только вручную: нет отложенной публикации | `schema/catalog.prisma`, `modules/catalog` | 7 |
| 8 | бренд не может ответить на отзыв; нет списка отзывов бренда | `schema/reviews.prisma`, `modules/reviews`, `features/reviews/ReviewsBlock.tsx` | 8 |

### Вне плана (осознанно)

- денежный контур: реальный платёжный провайдер и вебхуки, `REFUNDED`, возвраты, выплаты и
  история выплат (`payments`), скидки, спецпредложения, промокоды;
- индивидуальные (кастомные) заказы «запрос → смета → заказ»; вопросы и ответы о товаре (Q&A);
- управление персонализацией товара как отдельной сущностью (сейчас — `ProductVariant.attributes`
  и теги `Product.tags`);
- коллекции бренда на витрине, публичные/шеринговые коллекции покупателя, «переместить в
  корзину» из коллекций;
- личные предпочтения покупателя с влиянием на рекомендации;
- письма и push-уведомления, Outbox/BullMQ, распределённый rate limit, Playwright, pino;
- снятие общего `tx` из `catalog.reserve/commit/release/restock` (12B из `docs/ROADMAP.md`).

Эти пункты остаются в `docs/ROADMAP.md` и возвращаются в следующем цикле.

### Обозначения путей

Полный путь = префикс + путь:

- `ROOT` = `c:\_my_projects\art_shop`
- `API` = `c:\_my_projects\art_shop\apps\api`
- `MOD` = `c:\_my_projects\art_shop\apps\api\src\modules`
- `WEB` = `c:\_my_projects\art_shop\apps\web\src`
- `DOC` = `c:\_my_projects\art_shop\docs`

### Обязательные правила

- Соблюдать `ROOT\CONTRIBUTING.md`: ESM-импорты с `.js`; Prisma только в `infrastructure`;
  чужие модули — только через `index.ts`; чужие схемы БД не читать; `domain/` не зависит от
  Nest/Prisma; `application/` не импортирует `shared/database`.
- Не включать `@typescript-eslint/consistent-type-imports` — ломает DI Nest.
- Новых зависимостей не добавлять.
- Документация и комментарии — на русском; идентификаторы — на английском.
- `shop` в коде и `/shops/...` в URL не переименовывать: в интерфейсе — «бренд».
- Деньги — целые копейки с суффиксом `Minor`; `Decimal` запрещён.
- Этапы выполнять по порядку. Следующий этап начинается только после зелёных проверок
  предыдущего и отчёта в `DOC\history\dev_stages\cabinets-v1-stageN.md`.
- Любое изменение поведения или контракта → обновление нормативного документа в том же этапе
  (`DOC\API.md`, `DOC\DATA-MODEL.md`, `DOC\ARCHITECTURE.md`, `apps/web/README.md`).
- Никаких временных заглушек «для галочки»: если функция вне этапа — она в списке «Вне плана».

### Миграции (порядок действий для любого изменения схемы)

1. Изменить `API\prisma\schema\*.prisma` (для новой схемы — добавить её в
   `datasource db.schemas` в `API\prisma\schema\base.prisma`).
2. Создать пустую миграцию: `npm run migrate:dev -w art-shop-backend -- --create-only --name <имя>`
   (в PowerShell при проблемах с `--` запустить из `API`: `npx prisma migrate dev --create-only --name <имя>`).
3. Прочитать SQL, удалить лишние `DROP INDEX`/`DROP CONSTRAINT`; для новой схемы добавить
   `CREATE SCHEMA "<name>"`; ручные partial/CHECK-индексы писать здесь же.
4. `npm run migrate:deploy`, затем `npm run prisma:generate` и `npm run prisma:validate`.
5. Если Prisma предлагает reset базы — остановиться и спросить владельца.

Новых значений enum цикл не добавляет (проверено: все нужные значения уже есть). Значения enum
в одной миграции с `ALTER TYPE ... ADD VALUE` не использовать (см. `demo-v1-plan.md`).

### Как запускать проверки

1. БД: `docker start art_shop_pg` (контейнер `art_shop_pg`, порт 5433).
2. Точечно: `npm run test:unit -w art-shop-backend -- src/modules/<путь>`,
   `npm run test:e2e -w art-shop-backend -- test/e2e/<файл>`.
3. Этап: `npm run api:check` (eslint → depcruise → tsc → unit → e2e/integration) и
   `npm run web:check` (eslint → tsc → vitest). Оба зелёные — этап закрыт.
4. Перед приёмкой цикла: `npm run api:build`, `npm run web:build`, `npm run prisma:validate`,
   `npm run seed:demo` дважды, `npm run embeddings:status`, `npm run smoke:stage1`,
   `npm run smoke:stage2`.
5. Два e2e-прогона одновременно не запускать (`fileParallelism: false`).

### Definition of Done этапа

- [ ] код этапа соответствует аналогам из плана, границы модулей не нарушены (depcruise зелёный);
- [ ] новые ошибки — через `DomainError` и внесены в реестр `DOC\API.md`;
- [ ] unit/e2e (API) + web-тесты на новое поведение;
- [ ] нормативные доки обновлены в том же этапе;
- [ ] отчёт `DOC\history\dev_stages\cabinets-v1-stageN.md` + строка в индексе `dev_stages/README.md`;
- [ ] статус этапа в таблице ниже обновлён на «закрыт»;
- [ ] ручной сценарий из `DOC\DEMO.md` (или его дополнение этапа) пройден.

### Журнал статусов

| Этап | Тема | Статус | Отчёт |
|---|---|---|---|
| 0 | План «Кабинеты v1», ADR-0004/0005, документация | закрыт | [cabinets-v1-stage0.md](../history/dev_stages/cabinets-v1-stage0.md) |
| 1 | Каркас `/account` и «Мои отзывы» | закрыт по коду и автоматике | [cabinets-v1-stage1.md](../history/dev_stages/cabinets-v1-stage1.md) |
| 2 | Адреса доставки | закрыт: миграция применена, e2e зелёный | [cabinets-v1-stage2.md](../history/dev_stages/cabinets-v1-stage2.md) |
| 3 | Персональные подборки покупателя | закрыт: миграция применена, e2e зелёный | [cabinets-v1-stage3.md](../history/dev_stages/cabinets-v1-stage3.md) |
| 4 | Уведомления v1 (лента и настройки) | закрыт: миграция применена, e2e зелёный | [cabinets-v1-stage4.md](../history/dev_stages/cabinets-v1-stage4.md) |
| 5 | Аналитика магазина | отложен решением от 2026-12-27: метрики выводимы через порты, материализация преждевременна | — |
| 6 | Массовые операции, копирование, сроки изготовления | закрыт: api/web-проверки и e2e зелёные | [cabinets-v1-stage6.md](../history/dev_stages/cabinets-v1-stage6.md) |
| 7 | Планирование публикаций | закрыт: миграция, unit/e2e/web зелёные | [cabinets-v1-stage7.md](../history/dev_stages/cabinets-v1-stage7.md) |
| 8 | Ответ бренда на отзыв | закрыт: миграция применена, e2e зелёный | [cabinets-v1-stage8.md](../history/dev_stages/cabinets-v1-stage8.md) |

## Этап 0. План «Кабинеты v1» и документация

### 0.1. План и ADR

- создать `DOC\product\cabinets-v1-plan.md` (этот документ);
- создать `DOC\decisions\0004-notifications-and-analytics.md` — уведомления и аналитика как
  композиция публичных портов владельцев данных, без событийной шины и без чтения чужих схем;
- создать `DOC\decisions\0005-addresses-and-user-collections.md` — адресная книга в `users`,
  коллекции покупателя в `community`, checkout без изменения контракта.

### 0.2. Ссылки и актуализация

- `DOC\README.md` — строки про план «Кабинеты v1» и ADR-0004/0005 в таблицах источников истины и
  карты каталога;
- `DOC\product\README.md` — строка про `cabinets-v1-plan.md`, актуальный цикл;
- `ROOT\README.md` — строка плана в таблице документации;
- `DOC\ROADMAP.md` — раздел «Текущий цикл — Кабинеты v1» и перенос выплат/возвратов/промокодов
  в «Следующий цикл»;
- `DOC\ARCHITECTURE.md` — актуальный срез (дата и HEAD) и строка о текущем плане в §10;
- `DOC\history\dev_stages\README.md` — строка отчёта этапа 0.

### 0.3. Приёмка

- ссылки на план и ADR из `DOC\README.md`, `DOC\product\README.md`, `ROOT\README.md`,
  `DOC\ROADMAP.md`, `DOC\ARCHITECTURE.md` ведут на существующие файлы;
- `npm run prisma:validate` — схема валидна (этап 0 схемы не меняет);
- полный `npm run check:all` не запускается: изменены только документы (первый шаг этапа 1 —
  запустить его и зафиксировать результат в отчёте этапа 1).

## Этап 1. Каркас личного кабинета покупателя и «Мои отзывы»

Цель: один раздел `/account` с вкладками вместо разрозненных страниц; покупатель видит свои
отзывы, включая скрытые модератором. Схема БД не меняется.

### 1.1. API: `GET /api/me/reviews`

- `MOD\reviews\domain\review.repository.ts` — новый метод
  `listByAuthor(authorUserId: string, limit: number): Promise<ReviewRecord[]>` (порядок
  `updatedAt DESC, id DESC`, лимит передаёт сервис);
- `MOD\reviews\application\review.service.ts` — `listMine(userId): Promise<OwnReviewListItem[]>`;
  названия товаров и брендов — публичными портами `CatalogService.getListItemsByIds` и
  `ShopsService.getShopsByIds`, как в `listForModeration`; у скрытого товара
  `productTitle: null`, `productSlug: null`;
- форма элемента: `{ id, productId, productTitle, productSlug, shopId, shopName, shopSlug,
  rating, text, status, createdAt, updatedAt }` (`shopSlug` — чтобы витрина строила ссылку
  `/shops/:shopSlug/products/:productSlug`); `authorUserId` и `orderId` не отдаются; лимит 100
  записей, порядок `updatedAt DESC, id DESC`;
- `MOD\reviews\presentation\me-reviews.controller.ts` — `@Controller('me')`,
  `@UseGuards(AuthGuard)`, `@Get('reviews')`; зарегистрировать в `reviews.module.ts`;
- типы экспортировать через `MOD\reviews\index.ts`; маршрут и форму ответа внести в `DOC\API.md`.

**Проверка:** unit — вызов репозитория с автором и лимитом, маппинг портов, скрытый товар даёт
`null` в названиях, пустой список не ходит в порты; e2e — гость получает `401`, покупатель
видит свои `VISIBLE` и `HIDDEN` отзывы, скрытый товар остаётся с `productTitle: null`;
порядок `updatedAt DESC, id DESC` задан в репозитории.

### 1.2. Web: каркас `/account`

- `WEB\features\account\AccountLayout.tsx` — каркас раздела: вкладки и `<Outlet />`; собственного
  заголовка у него нет — `label-micro` + `h1` рисует каждая страница (как `AccountProfilePage`);
  вкладки этапа 1: «Профиль» (`/account/profile`), «Заказы» (`/account/orders`), «Избранное»
  (`/account/favorites`), «Бренды» (`/account/brands`), «Отзывы» (`/account/reviews`); для роли
  `SELLER` — ссылка «Кабинет бренда →» (`/seller`); вкладки этапов 2–4 добавляются в своих этапах;
- `WEB\features\account\AccountIndexPage.tsx` — `<Navigate to="/account/profile" replace />`;
- перенести (или переиспользовать) страницы: `ProfilePage` → `AccountProfilePage`,
  `OrderListPage` → `AccountOrdersPage`, `FavoritesPage`, `FollowingPage`; из страниц убрать
  `AccountNav` (навигация теперь в `AccountLayout`), `AccountNav.tsx` удалить;
- `WEB\features\account\AccountReviewsPage.tsx` — список своих отзывов: карточка товара
  (ссылка на карточку, если товар виден), звёзды, текст, дата, пометка «Скрыт модератором»,
  пустое состояние; `WEB\api\reviews.ts` — `listMyReviews()`;
- заказы: группировка на клиенте — «Текущие» (`PENDING_PAYMENT`, `PAID`, `SHIPPED`) и
  «Завершённые» (`COMPLETED`, `CANCELLED`, `REFUNDED` — архив; отдельного раздела «Возвраты» нет,
  пока `REFUNDED` не достигается);
- «Бренды» — подписки на бренды (бывшее `/following`), «Избранное» — бывшее `/favorites`.

### 1.3. Маршруты и навигация

- `WEB\app\App.tsx`: группа маршрутов `/account` под `RequireAuth` с `AccountLayout` и
  вложенными страницами; старые пути `/profile`, `/orders`, `/favorites`, `/following` —
  `<Navigate replace>` на новые (внешние ссылки и закладки не ломаются); `/orders/:id` остаётся
  отдельной страницей без вкладок;
- `WEB\app\AppLayout.tsx`: ссылки «Профиль» → `/account/profile`, «Заказы» → `/account/orders`,
  иконка пользователя → `/account/profile`;
- `apps/web/README.md`: таблица маршрутов (`/account/*`) и раздел «Чего в UI пока нет».

### 1.4. Тесты и приёмка

- API unit + e2e (`test/e2e/me-reviews.e2e-spec.ts` или раздел в `reviews.e2e-spec.ts`);
- web: `AccountReviewsPage` (список, пусто, ошибка), `AccountLayout` (вкладки и ссылка `SELLER`),
  `AccountIndexPage` (редирект), `AccountOrdersPage` (группировка); перенесённые тесты
  `AccountProfilePage.test.tsx`, `AccountFavoritesPage.test.tsx`, `AccountBrandsPage.test.tsx`
  обновить под новые маршруты и заголовки;
- первым шагом — `npm run check:all` (базовый прогон), результат в отчёт этапа;
- в конце — `npm run api:check`, `npm run web:check`.

## Этап 2. Адреса доставки покупателя

Цель: адресная книга в `users`, выбор адреса на checkout без изменения контракта `orders`.

### 2.1. Схема и миграция

- `API\prisma\schema\users.prisma`: модель `Address`:
  `id`, `accountId`, `recipientName`, `phone`, `city`, `street`, `building?`, `apartment?`,
  `postalCode?`, `comment?`, `isDefault Boolean @default(false)`, `createdAt`, `updatedAt`;
  `@@index([accountId])`;
- миграция: **частичный уникальный индекс** «один основной адрес на аккаунт»:
  `CREATE UNIQUE INDEX "Address_default_per_account_uq" ON "users"."Address"("accountId") WHERE "isDefault";`
- инвариант: лимит 10 адресов на аккаунт проверяет сервис (`409 ADDRESS_LIMIT`).

### 2.2. API `users`

- `MOD\users\domain\address.repository.ts` (abstract class), `infrastructure\prisma-address.repository.ts`,
  `application\address.service.ts`, `application\dto\address.dto.ts`,
  `presentation\me-addresses.controller.ts` (`@Controller('me')`, `@UseGuards(AuthGuard)`);
  зарегистрировать провайдеры и контроллер в `users.module.ts`, экспорт — через
  `MOD\users\index.ts` (`AddressService`, типы `Address`, `AddressInput`, `AddressPatch`);
- маршруты:
  - `GET /api/me/addresses` → `Address[]`, порядок `isDefault DESC, createdAt DESC`;
  - `POST /api/me/addresses` → `201 Address`; первый адрес автоматически становится основным;
    `isDefault: true` снимает флаг с остальных в одной транзакции;
  - `PATCH /api/me/addresses/:id` → `Address`; смена `isDefault` на `true` снимает флаг с других;
  - `DELETE /api/me/addresses/:id` → `204`; если удалён основной адрес, основным становится
    самый новый из оставшихся (одна транзакция);
- валидация (zod, 422): `recipientName` 2–100, `phone` по правилу профиля `^\+?[0-9 ()-]{7,20}$`,
  `city` 2–100, `street` 3–200, `building` ≤ 30, `apartment` ≤ 20, `postalCode` ≤ 12,
  `comment` ≤ 200; `ADDRESS_NOT_FOUND` — 404;
- `DOC\API.md`: новый раздел «Адреса доставки» + коды `ADDRESS_NOT_FOUND`, `ADDRESS_LIMIT`;
  `DOC\DATA-MODEL.md`: схема `users` → таблица `Address` и инвариант одного основного адреса.

### 2.3. Web: адреса и checkout

- `WEB\api\profile.ts` (или новый `WEB\api\addresses.ts`) — `listAddresses`, `createAddress`,
  `updateAddress`, `deleteAddress`; типы в `WEB\api\types.ts`;
- `WEB\features\account\AddressesPage.tsx` — маршрут `/account/addresses`, вкладка «Адреса» в
  `AccountLayout`; список карточек с меткой «Основной», форма создания/правки (react-hook-form +
  zod, зеркалит DTO), «Сделать основным», «Удалить» (с `ConfirmDialog`);
- `WEB\features\orders\CheckoutPage.tsx`: у поля адреса доставки — выбор из сохранённых
  («Выбрать адрес» → селект сохранённых адресов), при открытии формы подставляется основной
  адрес, если поле пустое; отправляемый контракт `POST /api/checkout` **не меняется**
  (в `delivery[].address` уходит текст адреса);
- `apps/web/README.md`: маршрут `/account/addresses`, сценарий подстановки адреса.

### 2.4. Тесты и приёмка

- API unit (`address.service.spec.ts`: лимит 10, первый адрес основной, смена основного,
  удаление основного) + `test/e2e/addresses.e2e-spec.ts` (гость `401`, CRUD, чужой адрес `404`,
  лимит `409`);
- web: `AddressesPage.test.tsx`, обновить `CheckoutPage.test.tsx` (подстановка адреса);
- `npm run api:check`, `npm run web:check`.

## Этап 3. Персональные подборки покупателя

Цель: покупатель создаёт свои коллекции товаров («Идеи для подарков», «Моя мастерская» и т. п.).
Схема — `community`, по образцу избранного и подписок.

### 3.1. Схема и миграция

- `API\prisma\schema\community.prisma`:
  - `UserCollection`: `id`, `userId`, `title`, `description?`, `createdAt`, `updatedAt`,
    `@@index([userId, createdAt])`, `items UserCollectionItem[]`;
  - `UserCollectionItem`: `collectionId`, `productId`, `position Int @default(0)`, `createdAt`,
    `@@id([collectionId, productId])`, `@@index([collectionId, position])`,
    `collection UserCollection @relation(fields: [collectionId], references: [id], onDelete: Cascade)`;
  - `userId` и `productId` — межмодульные id без FK (как `Favorite`).
- лимиты: 30 коллекций на пользователя (`409 USER_COLLECTION_LIMIT`), 100 товаров в коллекции
  (`422 VALIDATION_ERROR` на схему списка, `409 USER_COLLECTION_ITEMS_LIMIT` при добавлении
  одного товара в полную коллекцию); название 1–80, описание ≤ 500.

### 3.2. API `/api/me/collections`

- `MOD\community\domain\user-collection.repository.ts`, `infrastructure\prisma-user-collection.repository.ts`,
  `application\user-collection.service.ts`, `application\dto\user-collection.dto.ts`,
  `presentation\me-collections.controller.ts` (`@Controller('me')`, `@UseGuards(AuthGuard)`);
  зарегистрировать в `community.module.ts`, экспорт через `MOD\community\index.ts`
  (`UserCollectionService`, типы `UserCollectionSummary`, `UserCollectionView`);
- маршруты:
  - `GET /api/me/collections` → `UserCollectionSummary[]`:
    `{ id, title, description, itemCount, preview (до 4 видимых ProductListItem), createdAt, updatedAt }`,
    порядок `updatedAt DESC, id DESC`;
  - `POST /api/me/collections` `{ title, description? }` → `201 UserCollectionSummary`;
  - `GET /api/me/collections/:id` → `UserCollectionView`:
    `{ id, title, description, items: ProductListItem[], itemCount, createdAt, updatedAt }`;
  - `PATCH /api/me/collections/:id` `{ title?, description? }` → `UserCollectionSummary`;
  - `DELETE /api/me/collections/:id` → `204` (товары уходят каскадом);
  - `PUT /api/me/collections/:id/items` `{ productIds: string[] }` — полная замена состава
    (≤ 100, порядок массива = порядок в коллекции, дубли схлопываются, пустой список очищает);
  - `PUT /api/me/collections/:id/items/:productId` → `204` (идемпотентно, товар в конец);
  - `DELETE /api/me/collections/:id/items/:productId` → `204` (отсутствие — тоже `204`);
- видимость: товары обогащаются `CatalogService.getListItemsByIds`; скрытый товар остаётся в БД,
  но не попадает в ответ (как в избранном); добавить скрытый/несуществующий товар нельзя —
  `422 COLLECTION_PRODUCT_UNAVAILABLE` (код переиспользуется из `editorial`);
- чужая или несуществующая коллекция — `404 USER_COLLECTION_NOT_FOUND`;
- `DOC\API.md`: раздел «Персональные подборки» + коды `USER_COLLECTION_NOT_FOUND`,
  `USER_COLLECTION_LIMIT`, `USER_COLLECTION_ITEMS_LIMIT`;
  `DOC\DATA-MODEL.md`: таблицы `community.UserCollection` и `UserCollectionItem`.

### 3.3. Web: коллекции

- `WEB\api\community.ts` — функции коллекций + типы `UserCollectionSummary`, `UserCollectionView`
  в `WEB\api\types.ts`;
- `WEB\features\account\CollectionsPage.tsx` (`/account/collections`, вкладка «Коллекции»):
  список с превью, создание, переход в коллекцию;
- `WEB\features\account\CollectionPage.tsx` (`/account/collections/:id`): сетка `ProductGrid`,
  переименование/описание, удаление товара, удаление коллекции (`ConfirmDialog`), пустое состояние;
- `WEB\features\product\AddToCollectionButton.tsx` на `ProductPage.tsx`: поповер со списком
  коллекций с чекбоксами и «Новая коллекция»;
- `apps/web/README.md`: маршруты коллекций.

### 3.4. Тесты и приёмка

- API unit (`user-collection.service.spec.ts`: лимиты, порядок, фильтрация скрытых,
  идемпотентность) + `test/e2e/me-collections.e2e-spec.ts` (CRUD, чужая коллекция `404`,
  лимит коллекций `409`);
- web: `CollectionsPage.test.tsx`, `CollectionPage.test.tsx`; обновить моки `api/community` в
  тестах `ProductPage.test.tsx`;
- `npm run api:check`, `npm run web:check`.

## Этап 4. Уведомления v1: лента в приложении и настройки

Цель: покупатель и бренд видят в приложении события, которые уже выводимы из данных владельцев
(ADR-0004). Писем и push нет; Outbox не вводится.

### 4.1. Схема `notifications`

- `API\prisma\schema\base.prisma`: добавить `"notifications"` в `datasource db.schemas`;
- `API\prisma\schema\notifications.prisma`: модель `NotificationSetting` (одна строка на
  пользователя, `userId @id` — id без FK на `identity`):
  `newProduct Boolean @default(true)`, `orderStatus Boolean @default(true)`,
  `backInStock Boolean @default(true)`, `newOrder Boolean @default(true)`,
  `lastSeenAt DateTime?`, `createdAt`, `updatedAt`;
- миграция: `CREATE SCHEMA "notifications"` + таблица;
- `API\prisma\schema\catalog.prisma`: `StockMovement` получает `@@index([createdAt])` — для
  выборки восстановлений остатка за окно (нужен порту этапа 4).

### 4.2. Порты владельцев данных

- `catalog`:
  - `CatalogService.listRestockedProducts(since: Date, limit: number): Promise<RestockedProduct[]>`
    — последние `StockMovement` с `delta > 0` за окно, по видимым товарам
    (`PUBLISHED`, `isHidden = false`, `moderationHiddenAt IS NULL`, бренд `ACTIVE && !isHidden`);
    элемент `{ productId, restockedAt }`;
  - `CatalogService.listNewestByShops` — уже есть (лента подписок).
- `community`:
  - `CommunityService.listFollowedShops(userId): Promise<{ shopId: string; followedAt: Date }[]>`
    — по `BrandFollow` (видимые бренды);
  - `CommunityService.listFavorites` — уже есть.
- `orders`:
  - `OrderService.listBuyerOrderEvents(userId: string, since: Date): Promise<BuyerOrderEvent[]>`
    — записи `OrderStatusHistory` заказов покупателя с `createdAt >= since` и
    `actorType !== 'BUYER'` (действия бренда и системы), `{ orderId, number, toStatus, createdAt }`;
  - `OrderService.listShopOrderEvents(ownerUserId: string, since: Date): Promise<ShopOrderEvent[]>`
    — оплаченные заказы бренда (`paidAt >= since`), `{ orderId, number, paidAt, totalMinor }`.

### 4.3. Модуль `notifications`

- `MOD\notifications\{domain,application,infrastructure,presentation}` + `index.ts` +
  `notifications.module.ts`; импортирует `CatalogModule`, `CommunityModule`, `OrdersModule`,
  `ShopsModule`; зарегистрировать в `API\src\app.module.ts`; без воркера;
- `application\notification.service.ts` — `getFeed(userId)` и `markSeen(userId)`,
  `getPreferences(userId)`, `updatePreferences(userId, patch)`;
- окно ленты — 30 дней, лимит — 30 записей, сортировка `createdAt DESC`; `id` события
  детерминированный (`product:{id}`, `order:{orderId}:{historyCreatedAt}`,
  `restock:{productId}:{restockedAt ISO}`, `sale:{orderId}:{paidAt ISO}`);
- события и настройки:
  - `newProduct` (покупатель): товары `publishedAt > followedAt` брендов из подписок;
  - `orderStatus` (покупатель): `listBuyerOrderEvents` за окно; заголовок — «Заказ {number}:
    {статус}»;
  - `backInStock` (покупатель): пересечение `listRestockedProducts(окно)` с избранным
    (эвристика: восстановление остатка после добавления в избранное; фиксируется в ADR-0004);
  - `newOrder` (бренд, только при наличии мастерской `getMyShop`): `listShopOrderEvents`;
- `GET /api/me/notifications` → `{ items: NotificationItem[], unseenCount: number,
  preferences: NotificationPreferences }`, где `NotificationItem = { id, type, title, body?,
  link, createdAt }`; `unseenCount` — число событий с `createdAt > lastSeenAt`; сам `GET`
  `lastSeenAt` не меняет;
- `POST /api/me/notifications/seen` → `204`, ставит `lastSeenAt = now` (создаёт настройку,
  если её ещё нет);
- `PATCH /api/me/notifications/preferences` `{ newProduct?, orderStatus?, backInStock?,
  newOrder? }` → `200 NotificationPreferences`;
- все маршруты — `@Controller('me')`, `@UseGuards(AuthGuard)`, только текущий пользователь;
- `DOC\API.md`: раздел «Уведомления»; `DOC\DATA-MODEL.md`: схема `notifications`;
  `DOC\ARCHITECTURE.md`: модуль `notifications` и его зависимости; `DOC\SECURITY.md`: лента
  строится только по данным текущего пользователя.

### 4.4. Web: лента и настройки

- `WEB\api\notifications.ts` + типы `NotificationItem`, `NotificationFeed`,
  `NotificationPreferences` в `WEB\api\types.ts`;
- `WEB\app\AppLayout.tsx`: иконка колокольчика со счётчиком `unseenCount` (запрос только для
  вошедшего, `staleTime` 60 с), ссылка на `/account/notifications`;
- `WEB\features\account\NotificationsPage.tsx` (`/account/notifications`, вкладка «Уведомления»):
  лента с ссылками, пустое состояние; при открытии страницы — `POST .../seen` и инвалидация
  запроса; блок настроек с переключателями `newProduct`, `orderStatus`, `backInStock`;
  для роли `SELLER` — переключатель `newOrder` и пояснение, что события бренда тоже приходят сюда;
- `WEB\features\seller\SellerPage.tsx`: счётчик новых событий продавца в шапке (та же лента);
- `apps/web/README.md`: маршрут `/account/notifications`, раздел уведомлений.

### 4.5. Тесты и приёмка

- API unit (`notification.service.spec.ts` с фейковыми портами: фильтр по настройкам, окно 30
  дней, `unseenCount`, детерминированные id, `backInStock` только по избранному);
  unit воркеров не нужен (воркера нет);
- API e2e (`notifications.e2e-spec.ts`): подписка → новый товар бренда → событие в ленте;
  смена статуса заказа продавцом → событие покупателю; отключение настройки скрывает тип;
  `POST /seen` обнуляет `unseenCount`; гость `401`;
- web: `NotificationsPage.test.tsx` (лента, пусто, переключатели), обновить `AppLayout`
  (или `HomePage`/`ProductPage` тесты, где мокается `api`);
- `npm run api:check`, `npm run web:check`; миграция и `npm run prisma:validate`.

## Этап 5. Аналитика магазина

Цель: бренд видит спрос и продажи по своим товарам. Новый модуль `analytics` без собственной
схемы: только композиция публичных портов владельцев (ADR-0004).

### 5.1. Порты владельцев данных

- `catalog`: `CatalogService.listShopProductsBrief(shopId: string): Promise<ShopProductBrief[]>`
  — все товары бренда (любой статус) `{ id, title, slug, status, isHidden, priceFromMinor,
  publishedAt }`; используется для списка id и названий (в том числе черновиков и скрытых);
- `search`: `SearchService.getInteractionStats(input: { productIds: readonly string[]; from: Date;
  to: Date }): Promise<InteractionStats>` — SQL по своей `UserInteraction`:
  `GROUP BY productId, kind` за `createdAt >= from AND createdAt < to`;
  результат `Record<productId, { views: number; cartAdds: number }>` (сигналы `ORDER` не нужны —
  продажи берутся из `orders`);
- `community`: `CommunityService.getFavoriteStats(input: { productIds; from; to })` — SQL по
  своей `Favorite` (`createdAt` в окне), результат `Record<productId, number>`;
  миграция добавляет `@@index([productId, createdAt])` в `community.Favorite`;
- `orders`: `OrderService.getShopSalesStats(ownerUserId: string, from: Date, to: Date)` —
  владелец мастерской определяется внутри через `shops.getMyShop`; SQL по своим `Order`/`OrderItem`:
  оплаченные заказы (`paidAt >= from AND paidAt < to`, статус `PAID`/`SHIPPED`/`COMPLETED`):
  - `totals`: `ordersPaid`, `revenueMinor` (сумма `totalMinor`), `platformFeeMinor`
    (сумма `platformFeeMinor`), `sellerPayoutMinor` (сумма `sellerPayoutMinor`);
  - `byProduct`: `{ productId, qtySold, revenueMinor }` (по `OrderItem.lineTotalMinor`);
  - `byDay`: `{ date: 'YYYY-MM-DD', ordersPaid, revenueMinor }` (UTC).

### 5.2. Модуль `analytics`

- `MOD\analytics\domain\analytics.entity.ts` (типы), `application\analytics.service.ts`,
  `presentation\seller-analytics.controller.ts`, `analytics.module.ts`, `index.ts`
  (слой `infrastructure` не создаётся — своей схемы нет, как у `health`);
- импортирует `CatalogModule`, `CommunityModule`, `OrdersModule`, `SearchModule`, `ShopsModule`;
  зарегистрировать в `API\src\app.module.ts`;
- `GET /api/seller/analytics?from=YYYY-MM-DD&to=YYYY-MM-DD` (`AuthGuard` + `RolesGuard`,
  `@Roles('SELLER')`):
  - `from`/`to` — даты UTC, включительно (`to` — конец дня UTC); по умолчанию — последние 30
    дней (`to` = сегодня, `from` = `to − 29 дней`); `from > to` или диапазон > 365 дней —
    `422 VALIDATION_ERROR`;
  - ответ:
    ```json
    {
      "range": { "from": "2026-11-26", "to": "2026-12-25" },
      "totals": {
        "views": 120, "cartAdds": 14, "favorites": 9, "ordersPaid": 3,
        "revenueMinor": 450000, "platformFeeMinor": 45000, "sellerPayoutMinor": 405000,
        "conversionPercent": 2.5
      },
      "series": [{ "date": "2026-12-01", "views": 12, "ordersPaid": 1, "revenueMinor": 120000 }],
      "products": [
        { "productId": "…", "title": "…", "slug": "…", "views": 40, "cartAdds": 6,
          "favorites": 3, "ordersPaid": 2, "qtySold": 3, "revenueMinor": 300000 }
      ]
    }
    ```
  - `conversionPercent` = `ordersPaid / views * 100`, один знак после запятой, `null` при
    `views = 0`; `products` — до 10 товаров, сортировка `revenueMinor DESC, views DESC`;
  - `totals.revenueMinor` и `totals.ordersPaid` равны суммам по `products` и `series`;
  - суммы по товарам сопоставляются с `listShopProductsBrief`; товар, удалённый из выдачи, не
    роняет ответ (title `null` не бывает: товары не удаляются, только архивируются).

### 5.3. Web: раздел «Аналитика»

- `WEB\api\analytics.ts` + типы `SellerAnalytics`, `SellerAnalyticsProduct` в `WEB\api\types.ts`;
- `WEB\features\seller\analytics\SellerAnalyticsPage.tsx` (`/seller/analytics`), вкладка
  «Аналитика» в `SellerNav` (видна при наличии мастерской);
- селектор периода 7 / 30 / 90 дней (значение в URL: `?range=7|30|90`), карточки итогов:
  просмотры, добавления в корзину, избранное, оплаченные заказы, выручка, комиссия ARTIMA,
  выплата к получению, конверсия; подпись «Начислено по оплаченным заказам; выплаты не
  подключены» — честная граница денежного контура;
- таблица топ‑10 товаров (название, просмотры, корзина, избранное, заказы, продано штук,
  выручка); простая столбчатая диаграмма выручки по дням без новых зависимостей (CSS-полосы);
- пустое состояние и состояния загрузки/ошибки; тексты — про ограничения метрик.

### 5.4. Документация, тесты и приёмка

- `DOC\API.md`: раздел «Аналитика бренда» + форма ответа и ограничения;
- `DOC\ARCHITECTURE.md`: модуль `analytics` в таблице модулей и в зависимостях;
- ограничения в `DOC\API.md` и `apps/web/README.md`: `VIEW` пишется только для вошедших
  не-владельцев; `CART` — только при добавлении в корзину; уникальные посетители не считаются;
  окно ограничено `USER_INTERACTION_RETENTION_DAYS` (по умолчанию 180 дней); деньги — снимки
  заказов; `REFUNDED` не достигается, поэтому возвраты в выручке не вычитаются;
- API unit (`analytics.service.spec.ts`: валидация диапазона, конверсия, `null` при нулевых
  просмотрах, агрегация по товарам и дням) + `test/e2e/seller-analytics.e2e-spec.ts`
  (гость `401`, покупатель без `SELLER` — `403`, бренд видит только свои данные, диапазон > 365
  дней — `422`);
- web: `SellerAnalyticsPage.test.tsx` (карточки, таблица, пусто, переключение периода);
- `npm run api:check`, `npm run web:check`.

## Этап 6. Массовые операции, копирование товара, сроки изготовления

Цель: бренд быстрее ведёт ассортимент. Схема БД не меняется; всё — `catalog`.

### 6.1. Массовые операции

- `MOD\catalog\application\dto\bulk-products.dto.ts`:
  - `productIds`: массив строк 1–50 (уникальные; дубли схлопываются);
  - ровно одно из двух: `patch` (`isHidden?`, `leadTimeDays?` 0–60 или `null`, `categoryId?`)
    **или** `action` (`publish` | `unpublish` | `archive`); иначе `422 VALIDATION_ERROR`;
- `SellerCatalogService.bulkUpdate(ownerUserId, body): Promise<BulkResult>`:
  `{ updated: string[]; failed: { productId: string; code: string }[] }`;
  - `categoryId` проверяется один раз до цикла (`CATEGORY_NOT_FOUND` → `422`);
  - каждый товар обрабатывается существующими методами сервиса (своя транзакция и своя
    проекция поиска): `setProductVisibility`, `updateProduct({ leadTimeDays })`,
    `updateProduct({ categoryId })`, `publishProduct`, `unpublishProduct`, `archiveProduct`;
  - ошибка по товару (`SHOP_NOT_ACTIVE`, `INVALID_STATUS_TRANSITION`, `PRODUCT_NOT_FOUND`,
    `NO_ACTIVE_VARIANTS`) не обрывает пачку — попадает в `failed`;
  - чужой товар → `PRODUCT_NOT_FOUND` в `failed`;
- `POST /api/seller/products/bulk` (`AuthGuard` + `RolesGuard`, `@Roles('SELLER')`) → `200 BulkResult`;
- `leadTimeDays` в `patch` меняет `Product.leadTimeDays` (срок по умолчанию для вариантов без
  своего срока); варианты не переписываются.

### 6.2. Копирование товара

- `POST /api/seller/products/:id/duplicate` → `201 ProductWithVariants` — новый черновик:
  - копируются `title` (с суффиксом « (копия)», ≤ 200), `description`, `materials`, `tags`,
    `leadTimeDays`, `categoryId`, галерея (те же `mediaId` — `MediaUsage` допускает один файл у
    нескольких товаров, `@@unique([mediaId, ownerType, ownerId])`), варианты (названия,
    атрибуты, цены, `isActive`, `isDefault`, `leadTimeDays`);
  - остаток: `stockQty = null` (безлимит) копируется как `null`, конечный остаток — **0**
    (иначе один и тот же физический товар учитывается дважды);
  - `status = DRAFT`, `publishedAt = null`, `salesCount = 0`, `isHidden = false`,
    `moderationHiddenAt = null`, `moderationNote = null`, `scheduledPublishAt = null`
    (поле появится в этапе 7 — там же учесть в копировании);
  - `slug` подбирается генератором из названия (как при создании);
  - `media.syncProductMedia` вызывается после commit; ошибка — только лог (как в `updateProduct`).

### 6.3. Web

- `WEB\api\seller.ts` — `bulkUpdateProducts`, `duplicateProduct`; типы `BulkProductPatch`,
  `BulkProductResult` в `WEB\api\types.ts`;
- `WEB\features\seller\SellerProducts.tsx`: чекбоксы у товаров, панель массовых действий
  («Скрыть с витрины», «Показать на витрине», «В архив», «Срок изготовления», «Категория»),
  результат — тост «Обновлено N, ошибок M» + список ошибок; кнопка «Копировать» в строке товара
  (после успеха — переход к новому черновику или обновление списка);
- срок изготовления: массовое поле в панели + существующее поле в `ProductEditForm` (уже есть);
  в `SellerOrdersPage` показывать срок изготовления позиций заказа (данные уже есть в `OrderItem`);
- `apps/web/README.md`: возможности кабинета бренда.

### 6.4. Тесты и приёмка

- API unit (`seller-catalog.service.spec.ts`: пачка с частичными ошибками, валидация
  «patch или action», копирование с `null`-остатком и с конечным остатком, запрет публикации
  при неактивном бренде);
- API e2e (`seller-products-bulk.e2e-spec.ts`): массовое скрытие и срок изготовления,
  копирование создаёт черновик с нулевым остатком и новым `slug`, чужой товар — в `failed`;
- web: обновить `SellerProducts.test.tsx` (панель и «Копировать»);
- `DOC\API.md`: два маршрута и правила; `apps/web/README.md`; `npm run api:check`, `npm run web:check`.

## Этап 7. Планирование публикаций

Цель: бренд назначает дату публикации черновика; воркер `catalog` публикует товар в срок.

### 7.1. Схема и миграция

- `API\prisma\schema\catalog.prisma`: `Product.scheduledPublishAt DateTime?` и
  `@@index([status, scheduledPublishAt])`;
- миграция: колонка + индекс; существующие товары не меняются.

### 7.2. API

- `POST /api/seller/products/:id/schedule` `{ publishAt: string }` (ISO с временной зоной) →
  `ProductWithVariants`:
  - только `DRAFT` (иначе `412 INVALID_STATUS_TRANSITION`), `publishAt` в будущем и не дальше
    90 дней (`422 VALIDATION_ERROR`);
  - повторный вызов перезаписывает дату; бренд должен быть `ACTIVE` (`412 SHOP_NOT_ACTIVE`);
  - товар остаётся в `DRAFT` до срока; `scheduledPublishAt` — часть ответа продавца
    (`ProductWithVariants`), в публичных ответах не отдаётся;
- `DELETE /api/seller/products/:id/schedule` → `204`; снятие даты у уже снятого товара — тоже
  `204`; неизвестный/чужой товар — `404 PRODUCT_NOT_FOUND`;
- `publishProduct`, `unpublishProduct`, `archiveProduct`, `restoreProduct` очищают
  `scheduledPublishAt`; `duplicate` (этап 6) его не копирует;
- `DOC\API.md`: маршруты `schedule`, коды и семантика; `DOC\DATA-MODEL.md`: колонка
  `Product.scheduledPublishAt`.

### 7.3. Воркер `ProductPublishWorker`

- `MOD\catalog\application\product-publish.worker.ts` — по образцу `OrderExpiryWorker`:
  интервал 60 с, env `PRODUCT_PUBLISH_WORKER_ENABLED` (default `true`) в
  `shared/kernel/config/index.ts` и `apps/api/.env.example`;
- тик: выбирает `DRAFT`-товары с `scheduledPublishAt <= now`; для каждого — проверка бренда
  (`shops.getShopsByIds`: только `ACTIVE && !isHidden`); если бренд не активен — товар
  пропускается, дата остаётся (повтор на следующем тике), пишется лог; иначе публикация:
  `status = PUBLISHED`, `publishedAt = now`, `scheduledPublishAt = null`, `priceFromMinor`
  пересчитывается по активным вариантам (как в `publishProduct`), после commit —
  `projection.apply` (как `applySearch` с `requestEmbedding: true`); ошибка — лог и повтор;
- воркер регистрируется в `CatalogModule` и отключается env-флагом (как остальные);
- `DOC\ARCHITECTURE.md`: воркер в таблице §6; `DOC\DEPLOYMENT.md`: флаг; `DOC\TESTING.md`:
  флаг в списке отключаемых воркеров; `apps/api/test/env.ts` и CI — `PRODUCT_PUBLISH_WORKER_ENABLED=false`.

### 7.4. Web

- `WEB\api\seller.ts`: `scheduleProductPublish`, `cancelProductSchedule`;
- `WEB\features\seller\ProductEditForm.tsx`: поле «Опубликовать в» (`datetime-local`) для
  черновика + кнопка «Снять расписание»; подсказка о диапазоне «будущее время — 90 дней»;
- `WEB\features\seller\SellerProducts.tsx`: бейдж «Запланирован: {дата}» у черновика;
- `apps/web/README.md`: строка про планирование.

### 7.5. Тесты и приёмка

- API unit: `product-publish.worker.spec.ts` (публикация в срок, пропуск при неактивном бренде,
  ошибка репозитория → лог и продолжение), тесты сервиса расписания (валидация даты, снятие при
  publish/archive, статус не `DRAFT` → `412`);
- API e2e (`product-schedule.e2e-spec.ts`): установка и отмена расписания, `DELETE` идемпотентен,
  чужой товар `404`, `publishAt` в прошлом `422`; сам воркер в e2e выключен и покрывается
  unit-тестом с фейковым репозиторием;
- web: обновить `ProductEditForm.test.tsx` и `SellerProducts.test.tsx`;
- `npm run api:check`, `npm run web:check`, `npm run prisma:validate`.

## Этап 8. Ответ бренда на отзыв

Цель: бренд отвечает на отзывы, покупатель видит ответ на странице товара.

### 8.1. Схема и миграция

- `API\prisma\schema\reviews.prisma`: модель `ReviewReply`:
  `id`, `reviewId @unique`, `shopId`, `authorUserId`, `text`, `createdAt`, `updatedAt`,
  `review Review @relation(fields: [reviewId], references: [id], onDelete: Cascade)`,
  `@@index([shopId, createdAt])`;
- миграция: таблица + индекс; существующие отзывы не меняются.

### 8.2. API

- `MOD\reviews\domain\review.repository.ts`: методы `findReplyByReview(reviewId)`,
  `upsertReply(data)`, `listByShop(shopId, cursor, limit)` с keyset-курсором
  `(createdAt DESC, id DESC)`; типы `ReviewReplyRecord`, `SellerReviewRecord`;
- `ReviewService.reply(ownerUserId, reviewId, text)`:
  - мастерская — `shops.getMyShop(ownerUserId)` (нет мастерской — `404 SHOP_NOT_FOUND`);
  - отзыв ищется по id и должен принадлежать этой мастерской (`review.shopId === shop.id`),
    иначе `404 REVIEW_NOT_FOUND`;
  - `text` 2–2000 после trim; upsert: один ответ на отзыв, повторный `PUT` обновляет текст и
    `updatedAt`; ответ разрешён и на `HIDDEN`-отзыв (публично не показывается);
- `ReviewService.listForSeller(ownerUserId, query)` — `{ items, nextCursor }`:
  элемент `{ id, productId, productTitle, rating, text, status, authorName, createdAt,
  updatedAt, reply: { text, createdAt, updatedAt } | null }`; названия товаров — через
  `CatalogService.getListItemsByIds`, как в `listForModeration`; `limit` 20 (максимум 50),
  мусорный курсор — `422 INVALID_CURSOR`;
- `MOD\reviews\presentation\seller-reviews.controller.ts`:
  - `GET /api/seller/reviews?cursor=&limit=` (`@Roles('SELLER')`);
  - `PUT /api/seller/reviews/:id/reply` `{ text }` (`@Roles('SELLER')`) → `200 ReviewReplyView`;
- публичный список `GET /api/products/:productId/reviews`: элемент получает
  `sellerReply: { text, createdAt, updatedAt } | null` (только у `VISIBLE` отзывов; у скрытого
  отзыва ответа в выдаче нет);
- `DOC\API.md`: маршруты и поле `sellerReply`; `DOC\DATA-MODEL.md`: `ReviewReply`.

### 8.3. Web

- `WEB\api\reviews.ts`: `listSellerReviews`, `replyToReview`; `WEB\api\types.ts`: `SellerReview`,
  `ReviewReplyView`;
- `WEB\features\reviews\ReviewsBlock.tsx`: под отзывом — блок «Ответ бренда» (текст, дата);
  ответ виден гостю;
- `WEB\features\seller\SellerReviewsPage.tsx` (`/seller/reviews`), вкладка «Отзывы» в `SellerNav`:
  список отзывов бренда с фильтром по статусу (все / видимые / скрытые), форма ответа
  (textarea ≤ 2000, счётчик), «Опубликовать ответ» / «Изменить ответ», тост об успехе;
- `apps/web/README.md`: маршрут `/seller/reviews`.

### 8.4. Тесты и приёмка

- API unit (`review.service.spec.ts`: upsert ответа, чужой отзыв `404`, ответ на скрытый
  отзыв, список бренда с пагинацией, публичная выдача с `sellerReply`);
- API e2e (`seller-reviews.e2e-spec.ts`): бренд отвечает на свой отзыв, другой бренд — `404`,
  гость видит ответ на карточке, скрытый модератором отзыв не показывает ответ;
- web: `ReviewsBlock.test.tsx` (блок ответа), `SellerReviewsPage.test.tsx` (список, отправка,
  изменение ответа);
- `npm run api:check`, `npm run web:check`, `npm run prisma:validate`.

## Следующий цикл (после «Кабинетов v1»)

Денежный контур и отложенные продуктом вещи — отдельными циклами с ADR и решениями владельца:

- реальный платёжный провайдер, вебхуки, сверка; `REFUNDED` и возвраты, история возвратов в
  кабинете покупателя; выплаты брендам, история выплат и полный финансовый кабинет (`payments`);
- скидки, специальные предложения и промокоды (меняют базу комиссии, снимки `Order` и
  денежные CHECK-инварианты — нужен ADR «Промо и ценообразование»);
- индивидуальные (кастомные) заказы; Q&A о товарах и уведомление «автор ответил на вопрос»;
- управление персонализацией товара; коллекции бренда на витрине; публичные ссылки на
  коллекции покупателя; личные предпочтения с влиянием на рекомендации;
- письма и push-уведомления (нужен провайдер), Outbox/BullMQ, распределённый rate limit,
  Playwright, pino, HNSW/RRF, снятие общего `tx` (12B).

## Шаблон отчёта этапа

Файл `DOC\history\dev_stages\cabinets-v1-stageN.md`:

1. **Что сделано** — по пунктам этапа.
2. **Файлы** — созданные и изменённые пути.
3. **Решения** — что пришлось уточнить и почему (если ничего — «решений сверх плана нет»).
4. **Проверки** — команды и фактический результат (зелёный/красный, что именно запускалось).
5. **Ограничения и риски** — что не вошло, что осталось проверить руками.
6. **Следующий шаг** — ссылка на следующий этап плана.


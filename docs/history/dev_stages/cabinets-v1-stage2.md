# «Кабинеты v1» — этап 2: адреса доставки

**Дата:** 2026-12-27.
**План:** [`docs/product/cabinets-v1-plan.md`](../../product/cabinets-v1-plan.md), этап 2.
**Статус:** закрыт по коду и автоматике; миграция и e2e не прогонялись — PostgreSQL на `5433`
в момент работы был недоступен (см. «Проверки» и «Ограничения»).

## 1. Что сделано

- схема `users.Address` (адресная книга покупателя) и миграция `20261227101500_user_addresses`
  с частичным уникальным индексом «один основной адрес на аккаунт»;
- API `/api/me/addresses`: `GET` (порядок `isDefault DESC, createdAt DESC`), `POST` (первый адрес
  становится основным, `isDefault: true` снимает флаг с остальных, лимит 10 → `409 ADDRESS_LIMIT`),
  `PATCH` (частичное обновление, `isDefault`, передача флага), `DELETE` (`204`, чужой или
  несуществующий — `404 ADDRESS_NOT_FOUND`);
- слой модуля `users`: `AddressRepository` (порт) → `PrismaAddressRepository` (транзакции),
  `AddressService`, zod-DTO, `MeAddressesController`; экспорт через `modules/users/index.ts`;
- web: `api/addresses.ts`, `lib/address.ts` (`formatAddressLine`), страница
  `/account/addresses` (`features/account/AddressesPage.tsx`, экспорт `AccountAddressesPage`)
  со списком, формой создания/правки, «Сделать основным» и удалением через `ConfirmDialog`;
- вкладка «Адреса» в `AccountLayout` и маршрут `/account/addresses` в `App.tsx`;
- checkout: селект «Сохранённый адрес» из адресной книги, автоматическая подстановка основного
  адреса при выборе доставки (и при переключении способа получения), ссылка «Управлять адресами»;
  контракт `POST /api/checkout` не менялся — в `delivery[].address` уходит текст адреса;
- нормативные документы: `docs/API.md` (раздел «Адреса доставки», коды `ADDRESS_NOT_FOUND`,
  `ADDRESS_LIMIT` и пояснение), `docs/DATA-MODEL.md` (`users.Address` + инвариант основного адреса),
  `docs/ARCHITECTURE.md` (модуль `users`), `apps/web/README.md` (маршруты и checkout);
- тесты: unit `address.service.spec.ts` (9), e2e `test/e2e/addresses.e2e-spec.ts` (9 сценариев),
  web `AddressesPage.test.tsx` (6), обновлены `CheckoutPage.test.tsx` (+2) и `AccountLayout.test.tsx`.

## 2. Файлы

Созданы:

- `apps/api/prisma/migrations/20261227101500_user_addresses/migration.sql`;
- `apps/api/src/modules/users/domain/address.entity.ts`;
- `apps/api/src/modules/users/domain/address.repository.ts`;
- `apps/api/src/modules/users/infrastructure/prisma-address.repository.ts`;
- `apps/api/src/modules/users/application/address.service.ts`;
- `apps/api/src/modules/users/application/address.service.spec.ts`;
- `apps/api/src/modules/users/application/dto/address.dto.ts`;
- `apps/api/src/modules/users/presentation/me-addresses.controller.ts`;
- `apps/api/test/e2e/addresses.e2e-spec.ts`;
- `apps/web/src/api/addresses.ts`;
- `apps/web/src/lib/address.ts`;
- `apps/web/src/features/account/AddressesPage.tsx`;
- `apps/web/src/features/account/AddressesPage.test.tsx`.

Изменены:

- `apps/api/prisma/schema/users.prisma` (`model Address`);
- `apps/api/src/modules/users/users.module.ts`, `apps/api/src/modules/users/index.ts`;
- `apps/web/src/api/types.ts` (`Address`);
- `apps/web/src/features/account/AccountLayout.tsx`, `apps/web/src/features/account/AccountLayout.test.tsx`;
- `apps/web/src/app/App.tsx`;
- `apps/web/src/features/orders/CheckoutPage.tsx`, `apps/web/src/features/orders/CheckoutPage.test.tsx`;
- `docs/API.md`, `docs/DATA-MODEL.md`, `docs/ARCHITECTURE.md`, `apps/web/README.md`;
- `docs/product/cabinets-v1-plan.md` (статус этапа), `docs/history/dev_stages/README.md`.

## 3. Решения

- **Снятие флага у основного адреса.** План описывал только `isDefault: true`. Чтобы книга не
  осталась без основного адреса, `isDefault: false` у основного передаёт флаг самому новому из
  оставшихся — то же правило, что и при удалении основного. Флаг «ровно один основной» держат
  сервис (внутри транзакции) и частичный уникальный индекс.
- **`DELETE` отсутствующего адреса — `404`, а не `204`.** У избранного и подписок удаление
  идемпотентно; здесь план требует `ADDRESS_NOT_FOUND`, и это же правило даёт одинаковый ответ для
  чужого и несуществующего адреса (не раскрываем существование чужих записей).
- **Гонка двух «основных» при создании.** Если два параллельных `POST` увидят пустую книгу,
  частичный уникальный индекс отклонит второй; репозиторий повторяет вставку без флага, чтобы
  адрес не потерялся.
- **Имя React-компонента.** Файл по плану — `AddressesPage.tsx`, экспорт — `AccountAddressesPage`
  (единый стиль страниц кабинета: `AccountProfilePage`, `AccountOrdersPage`, …).
- **Селект адресной книги на checkout** появляется только когда книга непустая; `value=""`
  сбрасывается после выбора, потому что в заказ уходит текст адреса, а не id.

## 4. Проверки

Выполнено (зелёное):

- `npm run prisma:validate -w art-shop-backend` — схема валидна (13 схем, `users.Address`);
- `npm run prisma:generate -w art-shop-backend` — клиент пересобран;
- `npx tsc --noEmit` и `npx tsc -p tsconfig.test.json` в `apps/api` — 0 ошибок;
- `npm run lint -w art-shop-backend` — 0 ошибок; `npm run depcruise -w art-shop-backend` —
  «no dependency violations found (363 modules, 997 dependencies)»;
- `npm run test:unit -w art-shop-backend` — 56 файлов, 388 тестов зелёные
  (включая 9 новых тестов `AddressService`);
- `npm run web:check` — eslint + tsc + vitest: 48 файлов, 184 теста зелёные
  (включая `AddressesPage.test.tsx`, обновлённые `CheckoutPage.test.tsx`, `AccountLayout.test.tsx`).

Не выполнено (окружение):

- `npm run migrate:deploy` / `npx prisma migrate dev` — контейнер `art_shop_pg` (порт `5433`)
  остановлен, Docker Desktop недоступен; миграция написана вручную по правилам плана
  («порядок миграций», п. 3) и должна быть проверена при поднятой БД;
- `npm run test:e2e -w art-shop-backend -- test/e2e/addresses.e2e-spec.ts` — требует БД;
- `npm run check:all` — упирается в e2e (БД);
- ручной сценарий `docs/DEMO.md` (checkout с адресной книгой) — требует поднятого стенда.

## 5. Ограничения и риски

- Реальные проверки схемы (применение миграции, частичный индекс, транзакции передачи флага)
  идут только при живой БД: до прогона `migrate:deploy` + e2e этап нельзя считать проверенным
  на данных.
- Адресная книга не участвует в расчёте доставки: цены и сроки по-прежнему задаёт бренд, адрес
  остаётся текстом в заказе (осознанно — денежный контур вне цикла).
- Редактирование адреса не влияет на уже созданные заказы: `Order` хранит снимок адреса.

## 6. Следующий шаг

Этап 3 — персональные подборки покупателя (`docs/product/cabinets-v1-plan.md`, §3): схема
`community.UserCollection` / `UserCollectionItem`, API `/api/me/collections`, страницы
`/account/collections` и `/account/collections/:id`, кнопка «В коллекцию» на карточке товара.

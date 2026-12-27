# «Кабинеты v1» — этап 3: персональные подборки покупателя

**Дата:** 2026-12-27.
**План:** [`docs/product/cabinets-v1-plan.md`](../../product/cabinets-v1-plan.md), этап 3.
**Статус:** закрыт по коду и автоматике; миграция и e2e не прогонялись — PostgreSQL на `5433`
недоступен (см. «Проверки» и «Ограничения»).

## 1. Что сделано

- схема `community`: `UserCollection` (`id`, `userId` без FK, `title`, `description?`,
  `createdAt`, `updatedAt`) и `UserCollectionItem` (`@@id([collectionId, productId])`,
  `position`, `createdAt`, каскад по `collectionId`); миграция
  `20261227113000_user_collections` + CHECK `UserCollection_title_chk`;
- API `/api/me/collections`: список (с `preview` до 4 видимых и `itemCount`),
  карточка (`items` в порядке `position`), создание, правка, удаление, полная замена состава,
  одиночные идемпотентные `PUT`/`DELETE` товара;
- дополнительно к плану: `GET /api/me/collections?product=<id>` добавляет к каждой подборке
  `hasProduct` — чекбоксы «В коллекцию» на карточке товара работают без N+1 (состав уже в
  строке, сервис не делает лишних запросов);
- лимиты: 30 подборок → `409 USER_COLLECTION_LIMIT`, 100 товаров → `409
  USER_COLLECTION_ITEMS_LIMIT` (одиночное добавление) и `422 VALIDATION_ERROR` (полная замена);
  чужая/несуществующая подборка → `404 USER_COLLECTION_NOT_FOUND`; скрытый или несуществующий
  товар → `422 COLLECTION_PRODUCT_UNAVAILABLE` (код переиспользован из `editorial`);
- слой модуля `community`: порт `UserCollectionRepository` → `PrismaUserCollectionRepository`
  (транзакции, `updatedAt` двигается вручную при изменении состава), `UserCollectionService`,
  zod-DTO, `MeCollectionsController`; экспорт через `modules/community/index.ts`;
- web: `api/user-collections.ts`, страницы `/account/collections` (`AccountCollectionsPage`) и
  `/account/collections/:id` (`AccountCollectionPage`: переименование, удаление товара,
  удаление коллекции через `ConfirmDialog`), вкладка «Коллекции» в `AccountLayout`, маршруты в
  `App.tsx`, кнопка «В коллекцию» (`AddToCollectionButton`) рядом с избранным на карточке
  товара, иконка `FolderIcon`;
- нормативные документы: `docs/API.md` (раздел «Персональные подборки», коды и пояснения),
  `docs/DATA-MODEL.md` (две таблицы `community` и инварианты), `docs/ARCHITECTURE.md`
  (модуль `community`), `apps/web/README.md` (маршруты, PDP-кнопка);
- тесты: unit `user-collection.service.spec.ts` (30 тестов модуля с учётом существующих),
  e2e `test/e2e/me-collections.e2e-spec.ts` (9 сценариев), web `CollectionsPage.test.tsx` (4),
  `CollectionDetailPage.test.tsx` (5), `AddToCollectionButton.test.tsx` (4), обновлён
  `AccountLayout.test.tsx`.

## 2. Файлы

Созданы:

- `apps/api/prisma/migrations/20261227113000_user_collections/migration.sql`;
- `apps/api/src/modules/community/domain/user-collection.entity.ts`;
- `apps/api/src/modules/community/domain/user-collection.repository.ts`;
- `apps/api/src/modules/community/infrastructure/prisma-user-collection.repository.ts`;
- `apps/api/src/modules/community/application/user-collection.service.ts`;
- `apps/api/src/modules/community/application/user-collection.service.spec.ts`;
- `apps/api/src/modules/community/application/dto/user-collection.dto.ts`;
- `apps/api/src/modules/community/presentation/me-collections.controller.ts`;
- `apps/api/test/e2e/me-collections.e2e-spec.ts`;
- `apps/web/src/api/user-collections.ts`;
- `apps/web/src/features/account/CollectionsPage.tsx` + `.test.tsx`;
- `apps/web/src/features/account/CollectionDetailPage.tsx` + `.test.tsx`;
- `apps/web/src/features/product/AddToCollectionButton.tsx` + `.test.tsx`.

Изменены:

- `apps/api/prisma/schema/community.prisma`;
- `apps/api/src/modules/community/community.module.ts`, `apps/api/src/modules/community/index.ts`;
- `apps/web/src/api/types.ts` (`UserCollectionSummary`, `UserCollectionView`);
- `apps/web/src/app/App.tsx`, `apps/web/src/features/account/AccountLayout.tsx` (+ тест),
  `apps/web/src/features/product/ProductPage.tsx`, `apps/web/src/ui/icons.tsx` (`FolderIcon`);
- `docs/API.md`, `docs/DATA-MODEL.md`, `docs/ARCHITECTURE.md`, `apps/web/README.md`;
- `docs/product/cabinets-v1-plan.md`, `docs/product/product-map-plan-v1.md`,
  `docs/history/dev_stages/README.md`.

## 3. Решения

- **`itemCount` против видимых товаров.** Счётчик показывает весь сохранённый состав (честное
  «в коллекции N товаров»), а `items`/`preview` — только видимые: скрытый брендом товар не
  исчезает из подборки и возвращается в выдачу вместе с товаром.
- **`position` = индекс массива** при полной замене; одиночный `PUT` дописывает товар в конец,
  повтор не меняет порядок (идемпотентность важнее «перемещения в конец»).
- **`updatedAt` подборки двигается при изменении состава** явным `UPDATE` в транзакции: иначе
  `@updatedAt` реагирует только на правку самой строки, и список `updatedAt DESC` не отражал бы
  добавление товара.
- **`DELETE` отсутствующего товара — `204`**, а отсутствующая подборка — `404`: так удаление
  элемента идемпотентно, но чужая подборка не раскрывается.
- **`?product=` вместо N+1.** Плановые «чекбоксы» требовали знания состава: расширение списка
  флагом `hasProduct` решает это одним запросом и не меняет остальной контракт.
- **Сетка карточки подборки** сделана своим `<ul>` с теми же классами, что `ProductGrid`:
  у плитки нет слота под «Убрать», а вкладывать кнопку в `<Link>` нельзя. Визуально сетка
  совпадает, действие доступно с клавиатуры.

## 4. Проверки

Выполнено (зелёное):

- `npx prisma generate`, `npx tsc --noEmit` и `tsc -p tsconfig.test.json` (API) — 0 ошибок;
- `npm run lint -w art-shop-backend`, `npm run depcruise -w art-shop-backend` — 0 ошибок,
  границы модулей не нарушены;
- `npx vitest run src/modules/community` — 29 тестов (включая 10 новых по сервису и `hasProduct`);
- `npm run web:check` — eslint + tsc + vitest: 51 файл, 197 тестов зелёные
  (новые: `CollectionsPage`, `CollectionDetailPage`, `AddToCollectionButton`).

Не выполнено (окружение):

- `prisma migrate deploy` — контейнер `art_shop_pg` (порт `5433`) остановлен, Docker Desktop
  недоступен; миграция написана вручную и проверена только `prisma validate`/`generate`;
- `test/e2e/me-collections.e2e-spec.ts` — требует БД (9 сценариев написаны и типизированы);
- `npm run check:all` — упирается в e2e;
- ручной прогон `docs/DEMO.md` — требует поднятого стенда.

## 5. Ограничения и риски

- Лимиты, каскад и порядок состава проверены unit-тестами с фейковым репозиторием; поведение
  SQL (транзакции, `@@id`, CHECK на title) подтвердится только после `migrate deploy` + e2e.
- Список подборок делает один запрос в `catalog` на подборку (до 30 запросов на страницу
  кабинета). Это осознанный компромисс: один общий запрос на 3000 id тяжелее и не даёт
  «первые 4 видимых» без дополнительной логики.
- Публичных ссылок и шеринга подборок нет (вне цикла по плану); «переместить в корзину» из
  подборки тоже не входит.

## 6. Следующий шаг

Этап 8 — ответ бренда на отзыв (`docs/product/cabinets-v1-plan.md`, §8): `reviews.ReviewReply`,
`GET /api/seller/reviews`, `PUT /api/seller/reviews/:id/reply`, поле `sellerReply` в публичной
выдаче, страница `/seller/reviews`, блок «Ответ бренда» на карточке товара.

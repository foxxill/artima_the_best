# ARTIMA — план «Демо v2»: чистое состояние закрытого демо-стенда

**Статус:** этап 0 закрыт ([отчёт](../history/dev_stages/demo-v2-stage0.md)); этап 1 закрыт по коду и автоматике ([отчёт](../history/dev_stages/demo-v2-stage1.md)); этап 2 закрыт по коду и автоматике ([отчёт](../history/dev_stages/demo-v2-stage2.md)); этап 3 закрыт по коду и автоматике ([отчёт](../history/dev_stages/demo-v2-stage3.md)); этап 4 закрыт по коду и автоматике ([отчёт](../history/dev_stages/demo-v2-stage4.md)); этап 5 закрыт по коду и автоматике ([отчёт](../history/dev_stages/demo-v2-stage5.md)); этап 6 закрыт по коду и автоматике ([отчёт](../history/dev_stages/demo-v2-stage6.md)); этап 7 закрыт по коду и автоматике, ручная приёмка §4.8–§4.11 — за владельцем ([отчёт](../history/dev_stages/demo-v2-stage7.md)).
**Дата:** 2026-12-24.
**Основа:** аудит репозитория (API + Web) от 2026-12-24, [`demo-v1-plan.md`](demo-v1-plan.md)
(история предыдущего цикла), [`CONTRIBUTING.md`](../../CONTRIBUTING.md), ADR-0002 и ADR-0003.
**Как читать:** это задание для исполнителя: атомарные шаги с путями, именами, аналогами и
критериями проверки. Статусы этапов обновляются прямо здесь после отчёта в
`docs/history/dev_stages/`.

## 0. Контекст для исполнителя

### Решения владельца

| Вопрос | Решение | Что это значит для плана |
|---|---|---|
| Цель ближайшего цикла | **закрытый демо-стенд** для брендов и партнёров | стенд за basic-auth/reverse proxy; реальные платежи, вебхуки, возвраты и выплаты не нужны |
| Оплата | **достаточно ручного подтверждения** | канон стенда: `PAYMENT_PROVIDER=fake`, `PAYMENT_FAKE_MODE=manual`, `PAYMENT_FAKE_UI=sbp`; `auto` — только тесты/CI |
| Регистрация | **не меняем** | сброса пароля, подтверждения email и писем в этом цикле нет; это ограничение стенда |
| Админка | **нужны категории, покупатели и все заказы** | три новых раздела: API + Web + тесты + документация (этапы 4–6) |
| Формат работы | **сначала план в документации, потом строго по нему** | статусы и отчёты по этапам; нормативные доки обновляются в том же этапе |

### Что уже есть (точка старта)

- «Демо v1» закрыт: витрина и каталог, бренды и заявки, заказы с fake-оплатой, подборки
  ARTIMA SELECTS, избранное и подписки, отзывы, роли команды и админка
  `/admin` (бренды, товары, подборки, команда).
- Документация нормативная: `docs/ARCHITECTURE.md`, `docs/API.md`, `docs/DATA-MODEL.md`,
  `docs/SECURITY.md`, `docs/TESTING.md`, `docs/DEMO.md`, `docs/DEPLOYMENT.md`,
  `docs/TROUBLESHOOTING.md`, `docs/ROADMAP.md`.
- по отчёту `docs/history/dev_stages/demo-v1-stage10.md` `npm run check:all`, `npm run api:build`
  и `npm run web:build` были зелёными на конец «Демо v1»; на старте этапа 1 их нужно перепроверить
  и зафиксировать результат в отчёте.

### Разрывы, которые закрывает этот цикл (из аудита)

| # | Разрыв | Где | Этап |
|---|---|---|---|
| 1 | две типографики и две системы кнопок; успех показывается разнобойно, toast-слоя нет | `features/cart/CartPage.tsx`, `features/orders/*`, `features/product/ProductPage.tsx`, `seller/ProductForm.tsx`, `profile/ProfilePage.tsx` | 1 |
| 2 | нет галереи и категории при редактировании товара | `features/seller/ProductEditForm.tsx` | 2 |
| 3 | `DELETE /api/media/:id` не вызывается из web | `api/media.ts`, `seller/ImageUploader.tsx` | 2 |
| 4 | отмена заказа продавцом идёт через покупательский маршрут | `features/orders/SellerOrdersPage.tsx` | 2 |
| 5 | скрытый отзыв нельзя вернуть из UI, списка скрытых отзывов в API нет | `api/reviews.ts`, `features/admin/*` | 3 |
| 6 | категории управляются только `seed:categories` | `prisma/schema/catalog.prisma`, `catalog` | 4 |
| 7 | в админке нет покупателей и заказов | `identity`, `orders`, `features/admin/*` | 5–6 |
| 8 | нет security headers; закрытый стенд описан только в `SECURITY.md` | `shared/kernel/web/setup-app.ts`, `docs/DEPLOYMENT.md` | 7 |
| 9 | устаревшие места в документации | `docs/ARCHITECTURE.md` §10, `docs/API.md`, `apps/web/README.md` | 0 |

### Вне плана (осознанно)

- реальный платёжный провайдер, вебхуки, сверка, `REFUNDED`, выплаты;
- письма, подтверждение email, сброс пароля;
- распределённый rate limit (Redis/edge) и несколько инстансов API;
- браузерные e2e (Playwright), pino/структурированные логи, Outbox/BullMQ;
- HNSW/`halfvec` и гибрид RRF; payout; трек-интеграции перевозчиков;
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
  чужие модули — только через `index.ts`; чужие схемы БД не читать.
- Не включать `@typescript-eslint/consistent-type-imports` — ломает DI Nest.
- Новых зависимостей не добавлять (кроме отдельного решения владельца).
- Документация и комментарии — на русском; идентификаторы — на английском.
- `shop` в коде и `/shops/...` в URL не переименовывать: в интерфейсе — «бренд».
- Деньги — целые копейки с суффиксом `Minor`.
- Этапы выполнять по порядку. Следующий этап начинается только после зелёных проверок
  предыдущего и отчёта в `DOC\history\dev_stages\demo-v2-stageN.md`.
- Любое изменение поведения или контракта → обновление нормативного документа в том же этапе.
- Никаких временных заглушек «для галочки»: если функция вне этапа — она в списке «Вне плана».

### Миграции (порядок действий для любого изменения схемы)

Этапы 3–6 схемы БД не меняют: `reviews.Review.status`, `catalog.Category`
(`parentId/slug/path/depth/position`), `identity.Account.status` уже существуют. Если по ходу
понадобится индекс или ограничение:

1. Изменить `API\prisma\schema\*.prisma`.
2. Создать пустую миграцию: `npm run migrate:dev -w art-shop-backend -- --create-only --name <имя>`
   (в PowerShell при проблемах с `--` запустить из `API`: `npx prisma migrate dev --create-only --name <имя>`).
3. Прочитать SQL, удалить лишние `DROP INDEX`/`DROP CONSTRAINT`.
4. `npm run migrate:deploy`, затем `npm run prisma:generate` и `npm run prisma:validate`.
5. Если Prisma предлагает reset базы — остановиться и спросить владельца.

Значения enum в одной миграции с `ALTER TYPE ... ADD VALUE` не использовать (см.
`demo-v1-plan.md`, раздел «Миграция»).

### Как запускать проверки

1. БД: `docker start art_shop_pg` (контейнер `art_shop_pg`, порт 5433).
2. Точечно: `npm run test:unit -w art-shop-backend -- src/modules/<путь>`,
   `npm run test:e2e -w art-shop-backend -- test/e2e/<файл>`.
3. Этап: `npm run api:check` (eslint → depcruise → tsc → unit → e2e/integration) и
   `npm run web:check` (eslint → tsc → vitest). Оба зелёные — этап закрыт.
4. Перед приёмкой: `npm run api:build`, `npm run web:build`, `npm run seed:demo` дважды,
   `npm run embeddings:status`, `npm run smoke:stage1`, `npm run smoke:stage2`.
5. Два e2e-прогона одновременно не запускать (`fileParallelism: false`).

### Definition of Done этапа

- [ ] код этапа соответствует аналогам из плана, границы модулей не нарушены (depcruise зелёный);
- [ ] новые ошибки — через `DomainError` и внесены в реестр `DOC\API.md`;
- [ ] unit/e2e (API) + web-тесты на новое поведение;
- [ ] нормативные доки обновлены в том же этапе;
- [ ] отчёт `DOC\history\dev_stages\demo-v2-stageN.md` + строка в индексе `dev_stages/README.md`;
- [ ] статус этапа в таблице ниже обновлён на «закрыт»;
- [ ] ручной сценарий из `DOC\DEMO.md` (или его дополнение этапа) пройден.

### Журнал статусов

| Этап | Тема | Статус | Отчёт |
|---|---|---|---|
| 0 | База документации и фиксация плана | закрыт | [demo-v2-stage0.md](../history/dev_stages/demo-v2-stage0.md) |
| 1 | UI-фундамент: стиль, уведомления, доступность | закрыт | [demo-v2-stage1.md](../history/dev_stages/demo-v2-stage1.md) |
| 2 | Кабинет бренда: медиа, категория, заказы продавца | закрыт по коду и автоматике | [demo-v2-stage2.md](../history/dev_stages/demo-v2-stage2.md) |
| 3 | Админка: отзывы (список + возврат) | закрыт по коду и автоматике | [demo-v2-stage3.md](../history/dev_stages/demo-v2-stage3.md) |
| 4 | Админка: категории (CRUD + проекция поиска) | закрыт по коду и автоматике | [demo-v2-stage4.md](../history/dev_stages/demo-v2-stage4.md) |
| 5 | Админка: покупатели | закрыт по коду и автоматике | [demo-v2-stage5.md](../history/dev_stages/demo-v2-stage5.md) |
| 6 | Админка: заказы (read-only) | закрыт по коду и автоматике | [demo-v2-stage6.md](../history/dev_stages/demo-v2-stage6.md) |
| 7 | Харденинг закрытого стенда и приёмка | закрыт по коду и автоматике; ручная приёмка §4.8–§4.11 — за владельцем | [demo-v2-stage7.md](../history/dev_stages/demo-v2-stage7.md) |

## Этап 0. База документации и фиксация плана

**Цель:** нормативная документация описывает фактическое состояние, план «Демо v2» лежит в
репозитории и на него ссылаются все входные точки. Код не меняется (кроме комментария в
конфиге).

### 0.1. План

- создать `DOC\product\demo-v2-plan.md` (этот файл);
- сослаться на него: `DOC\README.md` (карта документов), `ROOT\README.md` (таблица
  документации), `DOC\ROADMAP.md` (раздел «Текущий цикл — Демо v2»).

### 0.2. Исправления расхождений

| Файл | Что исправить |
|---|---|
| `DOC\ARCHITECTURE.md` | срез HEAD (`ba9d5ad`); §10 — отзывы и админка уже есть, перечислить реальные пробелы (нет раздела отзывов, CRUD категорий, покупателей, заказов; нет галереи товара в кабинете) и дать ссылку на этот план |
| `DOC\API.md` | добавить отсутствующие разделы: админка (`admin/staff`, `admin/shops`, `admin/products`), `GET /api/shops`, `GET|POST /api/shops/me/application`; в реестр кодов — `OWN_SHOP_MODERATION`, `CANNOT_REVOKE_OWN_ADMIN` |
| `WEB\..\README.md` | в таблицу маршрутов добавить `/brands` и `/admin/*`; убрать устаревший блок «Следующие этапы»; в «Чего в UI пока нет» перечислить актуальные пробелы |
| `WEB\..\.env.example` | новый файл: `VITE_API_PROXY_TARGET` с пояснением (по образцу `API\.env.example`) |
| `ROOT\README.md` | в «Первый запуск» добавить `Copy-Item apps/web/.env.example apps/web/.env.local` |
| `DOC\SECURITY.md` | в известные ограничения добавить строку про отсутствующие админ-разделы |
| `DOC\DEPLOYMENT.md` | уточнить, что стенд закрытый: basic-auth/allowlist перед всем стендом |
| `DOC\TESTING.md` | ссылка на этот план как на перечень проверок цикла |
| `API\src\shared\kernel\config\index.ts` | комментарий к `APP_PUBLIC_URL`: он используется локальным хранилищем медиа |

### 0.3. Приёмка

- все ссылки в `DOC\README.md` и `README.md` открываются;
- `grep` по документации не находит утверждений «отзывов и админки нет», «следующие этапы:
  каталог/карточка/Brand Space»;
- `npm run prisma:validate` зелёный (конфиг не задет);
- отчёт `DOC\history\dev_stages\demo-v2-stage0.md`.

## Этап 1. UI-фундамент: единый стиль, уведомления, доступность

**Цель:** витрина и кабинет выглядят и ведут себя одинаково; пользователь всегда получает
понятную обратную связь; формы и изображения соответствуют Web Interface Guidelines.
API не меняется.

**Ориентиры (аналоги):** `WEB\ui\PageState.tsx`, `WEB\ui\Button.tsx`, `WEB\ui\Container.tsx`,
`WEB\ui\Badge.tsx`, `WEB\features\auth\LoginPage.tsx`, `WEB\features\seller\ProductForm.tsx`,
`WEB\features\home\FeaturedProducts.tsx`.

### 1.1. Единый слой уведомлений

- новый `WEB\ui\Toaster.tsx` (провайдер + хук `useToast`) с `role="status"`,
  `aria-live="polite"`, автоскрытием; подключается в `WEB\app\App.tsx`;
- заменить локальные «saved»-блоки на тосты: `seller\ProductForm.tsx:296-300`,
  `profile\ProfilePage.tsx:170-174`, `admin\StaffPage.tsx:104-108`, `admin\CollectionsPage.tsx`,
  `seller\ShopSettingsForm.tsx`, `seller\ProductEditForm.tsx`;
- ошибки остаются `ErrorBox` (`role="alert"`), тост — только для успеха и нейтральных сообщений.

### 1.2. Единая типографика и кнопки

- привести `cart\CartPage.tsx`, `orders\CheckoutPage.tsx`, `orders\OrderPage.tsx`,
  `orders\OrderListPage.tsx` (проверить), `product\ProductPage.tsx`, `shop\ShopPage.tsx`,
  `selects\CollectionPage.tsx` к масштабу `label-micro` + `font-display … uppercase
  tracking-[-0.03em]` (как `profile\ProfilePage.tsx:95-97`, `orders\OrderListPage.tsx:25-28`);
- самописные кнопки заменить на `ui\Button` (`CartPage.tsx:214-219`,
  `CheckoutPage.tsx:278-283`, `OrderPage.tsx:154-180`, `SellerOrdersPage.tsx:164-179`);
- `<main>` в `app\AppLayout.tsx:182` — на `ui\Container`; добавить skip-link к `<main>`.

### 1.3. Статусные цвета и токены

- вынести палитру статусов в `WEB\styles.css` (`--color-status-*`): заменить сырые классы в
  `orders\status.ts:12-19`, `seller\ImageUploader.tsx:102,147`, `orders\SbpPayPage.tsx:129`;
- лайм по-прежнему только у баннера «Стать брендом».

### 1.4. Изображения без CLS

- добавить `width`/`height` (или явные размеры при `aspect-*`) и `loading="lazy"`:
  `catalog\ProductTile.tsx:45`, `home\CategoryStrip.tsx:62`, `home\Hero.tsx:44`,
  `shop\ShopPage.tsx:38,49`, `shop\BrandsPage.tsx:38,49`, `cart\CartPage.tsx:132`,
  `orders\OrderPage.tsx:90`, `orders\OrderListPage.tsx:54`, `seller\ImageUploader.tsx:111`.

### 1.5. Доступность форм

- `orders\CheckoutPage.tsx:153-181`: `name`, `autocomplete`, `type="tel"`, zod-схема и
  inline-ошибки, фокус на первой ошибке (эталон — `auth\LoginPage.tsx:51-71`);
- то же для `profile\ProfilePage.tsx`, `seller\ShopSettingsForm.tsx`,
  `seller\BrandApplicationForm.tsx` (у последнего схема уже есть — добавить inline-показ);
- заполнение из профиля сохранить.

### 1.6. Состояния «Похожие товары»

- `product\ProductPage.tsx:54,285-290`: skeleton (`ProductGridLoading`), `EmptyState` и
  `ErrorBox` по образцу `home\FeaturedProducts.tsx:37-44`.

### 1.7. Приёмка

- `npm run web:check` зелёный; новые тесты на `Toaster` и на состояния «Похожих»;
- ручной прогон `DOC\DEMO.md` §4.8 (375 px, клавиатура) по затронутым страницам;
- отчёт `DOC\history\dev_stages\demo-v2-stage1.md`.

## Этап 2. Кабинет бренда: медиа, категория и заказы продавца

**Цель:** продавец проходит весь цикл товара без обходных путей; отмена заказа идёт через
контракт продавца, а не через покупательский маршрут.

**Ориентиры (аналоги):** `WEB\features\seller\ImageUploader.tsx`, `WEB\features\seller\ImageField.tsx`,
`WEB\api\admin.ts` (идиома hide/restore), `WEB\features\orders\queries.ts` (инвалидация),
`API\src\modules\catalog\application\dto\create-product.dto.ts:121-133` (схема уже поддерживает
`categoryId`, `imageMediaIds`, `imageUrls`).

### 2.1. Галерея и категория при редактировании

- `WEB\features\seller\ProductEditForm.tsx`: добавить select категории (как в `ProductForm.tsx:147-160`)
  и блок галереи (`ImageUploader` + legacy-ссылки);
- отправлять `categoryId`, `imageMediaIds`, `imageUrls`; лимит ≤ 10 (ошибка API `TOO_MANY_IMAGES`);
- стартовое состояние галереи: `product.imageUrls` + список `imageMediaIds`, если API его отдаёт;
  если `imageMediaIds` не отдаётся в `SellerProduct` — добавить поле в ответ продавца
  (`modules/catalog/application/seller-catalog.service.ts`), не меняя БД;
- обновить `WEB\api\types.ts` (`UpdateProductInput`, `SellerProduct`).

### 2.2. Удаление загруженного медиа

- `WEB\api\media.ts`: `deleteMedia(mediaId)` → `DELETE /api/media/:id` (204);
- `WEB\features\seller\ImageUploader.tsx`: при удалении фото из формы вызывать API;
  `409 MEDIA_IN_USE` — убирать фото из формы и откладывать удаление файла до сохранения
  товара (иначе привязанное фото нельзя было бы снять из UI); при ошибке сети — удалять
  из формы, файл добьёт `MediaCleanupWorker`;
- не удалять файлы при простом переупорядочивании.

### 2.3. Маршруты продавца для заказов

- `WEB\api\orders.ts`: `getSellerOrder(orderId)` и `cancelSellerOrder(orderId, reason)` →
  `GET /api/seller/orders/:id`, `POST /api/seller/orders/:id/cancel`;
- `WEB\features\orders\SellerOrdersPage.tsx`: детали заказа через `GET /seller/orders/:id`,
  отмена через seller-маршрут; покупательский `/orders/:id/cancel` из кабинета продавца убрать.

### 2.4. Тесты и приёмка

- web-тесты: `ProductEditForm` (отправка галереи/категории), `ImageUploader` (удаление и 409),
  `SellerOrdersPage` (вызов seller-маршрута);
- `npm run web:check` зелёный;
- ручной сценарий: «создал товар → поменял фото и категорию → удалил фото → отменил оплаченный
  заказ» — дополнить `DOC\DEMO.md` §4.2/§4.6;
- отчёт `DOC\history\dev_stages\demo-v2-stage2.md`.

## Этап 3. Админка: отзывы (список скрытых и возврат)

**Цель:** модератор видит скрытые отзывы и может вернуть ошибочно скрытый; скрытие
перестаёт быть необратимым из интерфейса.

**Ориентиры (аналоги):** `MOD\reviews` (`review.service.ts`, `prisma-review.repository.ts`,
`admin-reviews.controller.ts`), `MOD\catalog\presentation\admin-products.controller.ts`
(список + модерация), `WEB\features\admin\AdminProductsPage.tsx`,
`WEB\features\admin\ProductModerationItem.tsx`, `WEB\api\admin.ts`.

### 3.1. API: список отзывов для модерации

- `GET /api/admin/reviews?status=VISIBLE|HIDDEN&cursor&limit` (по умолчанию `HIDDEN`),
  роль `ADMIN`/`MODERATOR`; ответ `{ items, nextCursor }`, элемент — `id`, `productId`,
  `productTitle`, `shopId`, `shopName`, `authorName`, `rating`, `text`, `status`, `createdAt`,
  `updatedAt`, последнее событие модерации (`internalReason`, `publicMessage`, `actorUserId`, `createdAt`);
  - чтение чужой схемы запрещено: название товара и бренда берутся через публичные порты
    `catalog`/`shops` (`CatalogService.getListItemsByIds`, `ShopsService.getShopsByIds`),
    как в `community`;
  - если названия получить нельзя — отдать `productTitle: null`, `shopName: null`;
- репозиторий: выборка по `status` с keyset-курсором (`updatedAt DESC, id`), индекс
  `@@index([productId, status, createdAt])` достаточен; при необходимости отдельной миграции — по правилам выше;
- DTO zod + `ZodValidationPipe` (как `product-moderation.dto.ts`);
- e2e: гость 401, покупатель 403, модератор 200; фильтр статуса; пагинация.

### 3.2. Web: раздел «Отзывы»

- `WEB\api\reviews.ts`: `listAdminReviews({ status, cursor, limit })`, `restoreReview(id, input)`;
- новый `WEB\features\admin\ReviewsPage.tsx`: фильтр `HIDDEN`/`VISIBLE`, список, карточка
  (автор, товар, бренд, рейтинг, текст, причина, дата) и форма возврата (`internalReason`
  обязательна) — по образцу `ProductModerationItem`;
- вкладка «Отзывы» в `WEB\features\admin\AdminLayout.tsx` (роли `ADMIN`, `MODERATOR`);
- кнопка «Скрыть» на странице товара (`WEB\features\reviews\ReviewsBlock.tsx`) остаётся.

### 3.3. Документация и приёмка

- `DOC\API.md` (новый маршрут и ответ), `DOC\ARCHITECTURE.md` §3/§10, `DOC\SECURITY.md`
  (строка про отсутствие страницы отзывов уходит), `apps\web\README.md` (маршрут `/admin/reviews`);
- ручной сценарий: скрыть отзыв → он исчезает из `average` → вернуть в `/admin/reviews` →
  снова виден; дополнить `DOC\DEMO.md`;
- отчёт `DOC\history\dev_stages\demo-v2-stage3.md`.

## Этап 4. Админка: категории (CRUD и проекция поиска)

**Цель:** таксономия управляется из админки, без скриптов; поиск и витрина сразу видят
переименования и перемещения.

**Ориентиры (аналоги):** `MOD\catalog\presentation\admin-products.controller.ts` (гварды, DTO,
`ZodValidationPipe`), `MOD\catalog\domain\category.entity.ts` (`path`/`depth`/`buildCategoryTree`),
`MOD\catalog\infrastructure\prisma-category.repository.ts`, `MOD\catalog\application\catalog.service.ts`
(порт `SearchProjection.refreshSearch`), `WEB\features\admin\CollectionsPage.tsx` (список + форма +
порядок), `WEB\features\admin\StaffPage.tsx` (валидация и тосты).

### 4.1. API: CRUD категорий (`MOD\catalog`)

- `GET /api/admin/categories` (только `ADMIN`) — полное дерево с `position`, `productCount` по
  каждой категории (считается в `catalog`, чужих схем не нужно);
- `POST /api/admin/categories` — `{ name, slug?, parentId?, position? }`; без `slug` он строится
  из `name` тем же правилом, что и товар (`domain\slug.ts`, транслит, 3–120 символов);
- `PATCH /api/admin/categories/:id` — `name`, `parentId`, `position`; `slug` **не меняется**
  (внешние ссылки и путь на витрине); пересчёт `path`/`depth` для всего поддерева одной транзакцией;
- `DELETE /api/admin/categories/:id` — только пустая (нет товаров и детей);
- доменные правила и новые коды: `CATEGORY_CYCLE` (перемещение в своего потомка), `CATEGORY_NOT_EMPTY`
  (удаление непустой), `SLUG_TAKEN` (уже есть), `CATEGORY_NOT_FOUND` (уже есть), `403 ROLE_REQUIRED`;
- доменные функции — в `domain\category-tree.ts` (чистые, покрыты `*.spec.ts`), репозиторий —
  в `infrastructure`, use-case — в `application` (как `seller-catalog.service.ts`);
- e2e: права, создание/переименование/перемещение/удаление, занятый slug, запрет цикла и удаления
  непустой; `search-schema-isolation.spec.ts` не должен сломаться.

### 4.2. Проекция поиска

- после переименования/перемещения категории обновить `search.ProductSearchDoc`
  (`categoryPath`, `categoryTitle`) для товаров категории и её поддерева через существующий порт
  `SearchProjection` (как `CatalogService.refreshSearch` / `search:rebuild`, без SQL к `catalog`
  из `search`);
- интеграционный тест: переименование → поиск и карточка товара показывают новое название,
  `categoryPath` курсора/фильтра консистентен.

### 4.3. Web: раздел «Категории»

- `WEB\api\catalog.ts` (или новый `WEB\api\admin.ts`-раздел): `listAdminCategories`,
  `createCategory`, `updateCategory`, `deleteCategory`, типы в `WEB\api\types.ts`;
- новый `WEB\features\admin\CategoriesPage.tsx`: дерево с отступами, создание, переименование,
  перенос (select родителя с исключением поддерева), порядок (вверх/вниз), удаление с обработкой
  `CATEGORY_NOT_EMPTY`; тост на успех;
- вкладка «Категории» в `AdminLayout` (только `ADMIN`);
- витрина (`AppLayout`, `CatalogPage`, `CategoryStrip`) продолжает работать от `GET /api/categories`;
  `FALLBACK_NAV` не трогаем.

### 4.4. Документация и приёмка

- `DOC\API.md` (+ новые коды), `DOC\DATA-MODEL.md` (инварианты дерева и пересчёта пути),
  `DOC\ARCHITECTURE.md` §3 (ответственность `catalog`), `apps\web\README.md` (`/admin/categories`);
- `npm run api:check` и `npm run web:check` зелёные; миграция — только если понадобится индекс;
- ручной сценарий: создать подкатегорию → перенести → переименовать → проверить витрину и поиск →
  удалить пустую; дополнить `DOC\DEMO.md`;
- отчёт `DOC\history\dev_stages\demo-v2-stage4.md`.

## Этап 5. Админка: покупатели

**Цель:** команда видит аккаунты покупателей, их роли, профиль и может заблокировать/разблокировать
нарушителя без SQL.

**Ориентиры (аналоги):** `MOD\identity\presentation\admin-staff.controller.ts` (гварды `ADMIN`,
`ZodValidationPipe`), `MOD\identity\application\auth.service.ts` (`setStaffRoles`, события),
`MOD\users\index.ts` (`UsersService.getProfile`), `WEB\features\admin\StaffPage.tsx`,
`WEB\api\admin.ts`.

### 5.1. API: список и блокировка (`MOD\identity`, только `ADMIN`)

- `GET /api/admin/accounts?q=&status=&role=&cursor&limit` — поиск по email (регистронезависимая
  подстрока), фильтры `status` (`ACTIVE|BLOCKED|DELETED`) и `role`; keyset-курсор
  (`createdAt DESC, id`), ответ `{ items, nextCursor }`;
- `GET /api/admin/accounts/:id` — аккаунт, роли, профиль через `UsersService.getProfile`
  (модуль `identity` уже зависит от `users`), `lastLoginAt`, `createdAt`; без пароля и сессий;
- `PATCH /api/admin/accounts/:id/status` — `{ status: 'ACTIVE' | 'BLOCKED' }`;
  - заблокировать самого себя нельзя — новый код `CANNOT_BLOCK_SELF` (409);
  - `404 ACCOUNT_NOT_FOUND` (есть), `403 ROLE_REQUIRED` (есть);
  - блокировка не удаляет сессии, но вход и запросы уже отбиваются существующей проверкой
    `ACCOUNT_BLOCKED` (убедиться e2e-тестом: после блокировки вход `403 ACCOUNT_BLOCKED`,
    разблокировка возвращает вход);
- события: отдельную таблицу в этом цикле **не заводим**; факт смены статуса и актора пишем
  в лог (как `logger.warn` в `media`/`shops`); отдельная `AccountStatusEvent` — в следующий
  цикл, внести в `DOC\ROADMAP.md`;
- e2e: покупатель/модератор 403; список/поиск/фильтры; блокировка/разблокировка; self-block 409.

### 5.2. Web: раздел «Покупатели»

- `WEB\api\admin.ts`: `listAdminAccounts`, `getAdminAccount`, `setAccountStatus` + типы;
- новый `WEB\features\admin\BuyersPage.tsx`: поиск, фильтр статуса, список (email, роли, статус,
  дата регистрации), карточка (профиль, последний вход, ссылка «Заказы покупателя» →
  `/admin/orders?buyerUserId=<id>` после этапа 6), кнопка «Заблокировать/Разблокировать» с
  подтверждением (деструктивное действие — модалка, как требует guidelines);
- вкладка «Покупатели» в `AdminLayout` (роли `ADMIN`, `MODERATOR` — просмотр; изменение статуса
  только `ADMIN`, кнопку скрывать по роли).

### 5.3. Документация и приёмка

- `DOC\API.md` (+ `CANNOT_BLOCK_SELF`), `DOC\SECURITY.md` (PII: кто видит email/телефон, что
  попадает в лог), `DOC\ARCHITECTURE.md`, `apps\web\README.md`;
- `npm run api:check`, `npm run web:check`; ручной сценарий «заблокировал → вход запрещён →
  разблокировал»; отчёт `DOC\history\dev_stages\demo-v2-stage5.md`.

## Этап 6. Админка: заказы (read-only)

**Цель:** команда видит все заказы площадки и их состояние; никаких финансовых или статусных
мутаций из админки в этом цикле нет.

**Ориентиры (аналоги):** `MOD\orders\presentation\orders.controller.ts` (гварды, DTO),
`MOD\orders\domain\order.entity.ts` (`OrderDetails`, снимки контактов и адреса),
`WEB\features\admin\AdminProductsPage.tsx` (фильтры и список), `WEB\api\admin.ts`.

### 6.1. API: список и карточка (`MOD\orders`, только `ADMIN`)

- `GET /api/admin/orders?q=&status=&shopId=&buyerUserId=&cursor&limit` — keyset-курсор
  (`createdAt DESC, id`), ответ `{ items, nextCursor }`; элемент — `id`, `number`, `status`,
  `totalMinor`, `shopId`, `shopName`, `shopSlug`, `buyerUserId`, `buyerContacts` (снимок),
  `createdAt`, `paidAt`, `shippedAt`, `completedAt`; `q` — подстрока номера (добавлено при
  реализации, чтобы выполнялся ручной сценарий §6.3); `shopName`/`shopSlug` — пакетное
  обогащение через `ShopsService.getShopsByIds`;
- `GET /api/admin/orders/:id` — `OrderDetails` (позиции, история, доставка, трек, контакты);
- email покупателя в схеме `orders` не хранится: показываем снимок `buyerContacts` и `buyerUserId`
  со ссылкой на раздел покупателей; новых межмодульных зависимостей не добавляем;
- мутаций нет: отмена/возврат/смена статуса из админки — вне плана;
- e2e: buyer/seller/moderator → 403, ADMIN → 200; фильтры `status`, `shopId`, `buyerUserId`;
  пагинация; чужой заказ не раскрывается вне роли.

### 6.2. Web: раздел «Заказы»

- `WEB\api\admin.ts`: `listAdminOrders`, `getAdminOrder` + типы (переиспользовать `Order` из
  `WEB\api\orders-types.ts`, не дублировать поля);
- новый `WEB\features\admin\AdminOrdersPage.tsx`: фильтры (номер `q`, статус, бренд, покупатель
  из query-параметра `buyerUserId`), список, карточка заказа (позиции, суммы, история,
  доставка/трек), ссылки на бренд `/admin/brands/:shopId` и на покупателя `/admin/buyers`
  (плюс обратная ссылка «Заказы покупателя →» из карточки в `BuyersPage`); вкладка «Заказы»
  (только `ADMIN`);
- статус отображать через существующий `OrderStatusBadge` (`WEB\features\orders\`), не плодить
  второй набор подписей.

### 6.3. Документация и приёмка

- `DOC\API.md`, `DOC\ARCHITECTURE.md` §10 (админка покрывает заказы в режиме чтения),
  `DOC\SECURITY.md` (PII: read-only, доступ только `ADMIN`), `apps\web\README.md`;
- `npm run api:check`, `npm run web:check`; ручной сценарий: найти заказ по номеру/статусу,
  открыть детали, перейти в бренд и покупателя; отчёт `DOC\history\dev_stages\demo-v2-stage6.md`.

## Этап 7. Харденинг закрытого стенда и приёмка

**Цель:** стенд можно показывать партнёрам по закрытому адресу; все проверки зелёные;
документация совпадает с кодом.

**Ориентиры (аналоги):** `API\src\shared\kernel\web\setup-app.ts` (порядок middleware),
`DOC\DEPLOYMENT.md` §5 (reverse proxy), `DOC\DEMO.md` §4 (маршрут приёмки),
`DOC\history\dev_stages\demo-v1-stage10.md` (формат итогового отчёта).

### 7.1. Security headers без новых зависимостей

- новый `API\src\shared\kernel\web\security-headers.middleware.ts`: `X-Content-Type-Options: nosniff`,
  `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`,
  `Permissions-Policy: camera=(), microphone=(), geolocation=()`; подключается в `setupApp`
  рядом с `requestId`;
- CSP/HSTS — на reverse proxy (фронт и API на одном сайте); обновить `DOC\DEPLOYMENT.md`:
  пример Nginx с `auth_basic`/allowlist и заголовками; тест middleware в API;
- `DOC\SECURITY.md`: строка «нет security headers» заменяется на фактические заголовки и
  оставшиеся ограничения (CSP на прокси, распределённый rate limit).

### 7.2. Канон оплаты для стенда

- в `DOC\DEMO.md` и `DOC\DEPLOYMENT.md` зафиксировать: `PAYMENT_FAKE_MODE=manual`,
  `PAYMENT_FAKE_UI=sbp`; `auto` — только тесты/CI;
- проверить, что `.env.example` и `apps\api\.env` совпадают с каноном (файл `.env` не в git).

### 7.3. Финальный прогон

1. `npm run check:all`, `npm run api:build`, `npm run web:build`.
2. `npm run seed:categories`, `npm run seed:demo` дважды, `npm run embeddings:status`
   (`docs: 58`, `vectors: 58`, `DONE 58`).
3. `npm run smoke:stage1`, `npm run smoke:stage2` на запущенном API.
4. Ручной чек-лист `DOC\DEMO.md` §4 + §4.8 (375 px, клавиатура), включая новые админ-разделы:
   отзывы, категории, покупатели, заказы.
5. Проверка закрытого доступа: без авторизации прокси стенд не открывается; `/api/health`
   доступен только изнутри allowlist.

### 7.4. Документация и отчёт

- обновить `DOC\ROADMAP.md` (что закрыто, что уходит в следующий цикл), `DOC\ARCHITECTURE.md` §10;
- `DOC\history\dev_stages\demo-v2-stage7.md` + строки в индексе;
- статусы этапов 1–7 в таблице «Журнал статусов» → «закрыт».

## Следующий цикл (после демо)

Из `DOC\ROADMAP.md`, не входит в этот план: реальный платёж и вебхуки, письма и сброс пароля,
распределённый rate limit, Playwright, pino, `AccountStatusEvent`, Outbox/BullMQ, снятие общего
`tx` (12B), выплаты/возвраты, HNSW/RRF, ручные статусы заказов в админке.

## Шаблон отчёта этапа

Файл `DOC\history\dev_stages\demo-v2-stageN.md`:

1. **Что сделано** — по пунктам этапа.
2. **Файлы** — созданные и изменённые пути.
3. **Решения** — что пришлось уточнить и почему (если ничего — «решений сверх плана нет»).
4. **Проверки** — команды и фактический результат (зелёный/красный, что именно запускалось).
5. **Ограничения и риски** — что не вошло, что осталось проверить руками.
6. **Следующий шаг** — ссылка на следующий этап плана.

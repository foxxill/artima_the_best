# ARTIMA — план доработки «Демо v1»

**Статус:** согласованный план работ. Исполняется по этапам.
**Дата:** 2026-12-24.
**Основа:** [`docs/main_spec/ARTIMA_Product_and_Brand_Strategy_v1.0.md`](../main_spec/ARTIMA_Product_and_Brand_Strategy_v1.0.md).
**Как читать:** это задание для исполнителя: атомарные шаги с путями, именами и критериями проверки.

## 0. Контекст для исполнителя

### Решения владельца

| Вопрос | Решение |
|---|---|
| Цель ближайшего этапа | демо для брендов и партнёров (полировка витрины и сценариев) |
| Юрисдикция | Россия, есть юрлицо/ИП; оплата пока тестовая (`fake`) |
| Как бренд попадает на площадку | заявка на сайте, решение в админке |
| Уже созданные демо-магазины | считаются одобренными |
| Команда | несколько сотрудников с разными правами |
| Проверка товаров | товары одобренного бренда публикуются сразу; модератор может скрыть |
| Редакция | подборки собираются вручную |
| Название продавца в интерфейсе | «Бренд» |
| Категории | 6 категорий из стратегии |
| Оплата нескольких брендов | по очереди, с автопереходом к следующему заказу |
| ARTIMA AI | отложен (включая поиск по фото) |
| Фото покупателей во внешний сервис | не отправлять |
| Дополнительно | избранное, подписка на бренд, отзывы |
| Восстановление пароля, письма | отложено: нужен сервис отправки писем |
| Язык, валюта, дизайн | русский, рубли, текущий дизайн |

### Решения, принятые при подготовке плана

При желании владелец может их изменить до начала соответствующего этапа.

- **Роли команды:** `ADMIN` (всё + управление командой), `MODERATOR` (заявки брендов, скрытие товаров, отзывы), `EDITOR` (подборки).
- **Отзывы:** только после подтверждённого получения заказа (`COMPLETED`), один отзыв на товар от покупателя, публикуется сразу, модератор может скрыть с причиной.
- **Категории:** корень `povsednevnost` упраздняется, его подкатегории распределяются по новым шести корням.

### Обозначения путей

Полный путь = префикс + путь:

- `ROOT` = `c:\_my_projects\art_shop`
- `API` = `c:\_my_projects\art_shop\apps\api`
- `MOD` = `c:\_my_projects\art_shop\apps\api\src\modules`
- `WEB` = `c:\_my_projects\art_shop\apps\web\src`

### Обязательные правила

- Соблюдать `ROOT\CONTRIBUTING.md`: ESM-импорты с `.js`; Prisma только в `infrastructure`; чужие модули только через `index.ts`; чужие схемы не читать.
- Не включать `@typescript-eslint/consistent-type-imports`: это ломает DI Nest.
- Новых зависимостей не добавлять. Документация и комментарии — на русском.
- Идентификаторы `shop` в коде и URL `/shops/...` **не переименовывать**: меняются только надписи в интерфейсе.
- Этапы выполнять по порядку. Следующий этап начинать только после зелёных проверок предыдущего.
- Деньги — целые копейки с суффиксом `Minor`.

### Миграция (порядок действий для любого изменения схемы)

1. Изменить `API\prisma\schema\*.prisma`.
2. Создать пустую миграцию: `npm run migrate:dev -w art-shop-backend -- --create-only --name <имя>`.
3. Прочитать SQL. Удалить не относящиеся к задаче `DROP INDEX` и `DROP CONSTRAINT`: в базе есть ручные индексы.
4. Применить: `npm run migrate:deploy`, затем `npm run prisma:generate` и `npm run prisma:validate`.
5. Если Prisma предлагает reset базы — остановиться и спросить владельца.

### Проверки этапа

- `npm run api:check`
- `npm run web:check`
- `npm run api:build`
- `npm run web:build`
- База для тестов: контейнер `art_shop_pg` (порт 5433).

---

## Этап 0. Подготовка

1. Сохранить этот план в `ROOT\docs\product\demo-v1-plan.md`. Добавить строку в таблицу `ROOT\docs\product\README.md` со статусом «план (2026-12-24)».
2. Создать `ROOT\docs\decisions\0003-brand-approval-and-curation.md` (ADR): контекст (стратегия, §6 Mixed Curation и §15), решения из раздела 0, последствия и компромиссы.
3. Выполнить `npm run check:all` и зафиксировать результат до изменений.

**Проверка:** все тесты зелёные. Если нет — сообщить владельцу до начала работ.

---

## Этап 1. Покупка (без миграций)

### 1.1. Оплата нескольких заказов по очереди

1. `WEB\api\orders-types.ts`: в интерфейс `Order` добавить `checkoutId: string` (API его уже возвращает).
2. Создать `WEB\features\orders\nextUnpaid.ts`, функция `findNextUnpaidOrder(orders, current)`:
   - тот же `checkoutId`;
   - статус `PENDING_PAYMENT`;
   - другой `id`;
   - сортировка по `number`.
3. `WEB\features\orders\SbpPayPage.tsx` и `WEB\features\orders\DevPayPage.tsx`:
   - вынести содержимое во внутренний компонент и рендерить с `key={id}`, чтобы ключи идемпотентности создавались заново;
   - после успешного `approve` вызвать `listOrders()` и перейти на `/pay/sbp/:id` (соответственно `/dev/pay/:id`) следующего заказа; если его нет или запрос упал — открыть `/orders/:id`;
   - `decline`: поведение прежнее;
   - если заказов несколько, показать «Заказ N из M».
4. `WEB\features\orders\CheckoutPage.tsx`: при `groups.length > 1` показать «Будет создано N заказов, по одному на бренд. Они отправляются отдельно, сроки и стоимость доставки различаются».

**Проверка:** unit-тест `findNextUnpaidOrder`; тест страницы оплаты: после оплаты первого из двух заказов открывается второй, запросы оплаты идут с разными `Idempotency-Key`.

### 1.2. Защита от повторного заказа

1. `MOD\orders\domain\order.repository.ts`: добавить `findPendingByBuyerAndVariants(buyerUserId, variantIds): Promise<{ orderId: string; number: string } | null>`.
2. `MOD\orders\infrastructure\prisma-order.repository.ts`: реализовать через `order.findFirst` (`status: 'PENDING_PAYMENT'`, `items: { some: { variantId: { in } } }`).
3. `MOD\orders\application\checkout.service.ts`, метод `checkout()`: в первом `try`, после проверки `CART_EMPTY`, при найденном заказе бросить `DomainError.conflict('UNPAID_ORDER_EXISTS', '…', { orderId, number })`.
4. `CheckoutPage.tsx`: для `ApiError` с этим кодом показать ссылку на `/orders/{orderId}`.

Корзину до оплаты не очищать: это действующее поведение, оно покрыто тестами.

**Проверка:** e2e в `API\test\e2e\orders-manual.e2e-spec.ts`: повторный checkout с новым ключом даёт 409; после отмены заказа проходит.

### 1.3. Карточка товара

`WEB\features\product\ProductPage.tsx`:

- состояние `activeImage`; миниатюры сделать кнопками с `aria-label` и `aria-pressed`, показывать все фото;
- срок изготовления брать из выбранного варианта, при его отсутствии — из товара;
- рендерить внутреннюю часть с ключом `${shopSlug}/${productSlug}`, чтобы состояние не переносилось на другой товар.

**Проверка:** новый `WEB\features\product\ProductPage.test.tsx`: клик по миниатюре меняет главное фото.

### 1.4. Новые товары в поиске

Проблема: товар без вектора не находится умным поиском, пока его не обработал воркер.

1. `MOD\search\domain\search-result.entity.ts`: в `TextSearchInput` добавить `withoutEmbeddingModel?: string`.
2. `MOD\search\infrastructure\prisma-search.repository.ts`, `searchByText`: если поле задано — только документы без записи в `"search"."ProductEmbedding"` с этой моделью и непустым вектором.
3. `MOD\search\application\search.service.ts`, `searchProducts`: при наличии вектора объединить `[...необработанные, ...векторные].slice(0, limit)`.
4. Обновить мок в `MOD\search\application\search.service.spec.ts`.

**Проверка:** integration-тест: опубликованный товар без вектора находится по слову из названия. Существующие тесты поиска проходят.

---

## Этап 2. Роли команды

1. `API\prisma\schema\identity.prisma`:
   - в `Role` добавить `MODERATOR`, `EDITOR`;
   - модель `RoleChangeEvent { id, accountId, roles Role[], actorUserId, createdAt }` в схеме `identity`;
   - миграция `staff_roles`.
2. `MOD\identity\domain\account.entity.ts`: расширить константу `ROLES`.
3. `MOD\identity\infrastructure\identity-access-token-verifier.ts`: брать `roles: account.roles` из БД, а не из токена. Тогда отзыв прав действует сразу, без ожидания 15 минут.
4. `MOD\identity\domain\account.repository.ts` и `MOD\identity\infrastructure\prisma-account.repository.ts`: `listStaff()`, `setStaffRoles(accountId, roles, actorUserId)`. Одна транзакция; меняются только роли `ADMIN`/`MODERATOR`/`EDITOR`; пишется событие.
5. `MOD\identity\application\auth.service.ts`: `listStaff()`, `setStaffRoles(actorId, email, roles)`.
   - неизвестный email — `404 ACCOUNT_NOT_FOUND`;
   - снять `ADMIN` у себя — `409 CANNOT_REVOKE_OWN_ADMIN`.
6. Создать `MOD\identity\presentation\admin-staff.controller.ts`:
   - `GET /admin/staff`, `PUT /admin/staff` (zod: `email`, `roles`);
   - `@UseGuards(AuthGuard, RolesGuard)`, `@Roles('ADMIN')`;
   - зарегистрировать контроллер в `identity.module.ts`.
7. Создать `API\scripts\grant-role.mjs` (через `pg`, как `search-rebuild.mjs`; идемпотентный `INSERT`). В `API\package.json` добавить `"staff:grant": "node scripts/grant-role.mjs"`.
8. Web:
   - `WEB\api\types.ts`: расширить `Role`;
   - `WEB\features\profile\roles.ts`: «Модератор», «Редактор»; для `SELLER` — «Бренд»;
   - создать `WEB\app\RequireRole.tsx` (props `roles`, `children`);
   - создать `WEB\features\admin\AdminLayout.tsx` (вкладки по ролям), `WEB\features\admin\StaffPage.tsx`, `WEB\api\admin.ts`;
   - маршруты `/admin`, `/admin/staff` в `WEB\app\App.tsx`; ссылку «Админка» в `AppLayout.tsx` показывать только сотрудникам.

**Проверка:** новый `API\test\e2e\admin-staff.e2e-spec.ts`: покупатель получает 403; админ назначает модератора; после снятия роли тот же cookie сразу получает 403.

---

## Этап 3. Допуск брендов

### 3.1. Данные

1. `API\prisma\schema\shops.prisma`:
   - в `ShopStatus` добавить `PENDING_REVIEW`, `CHANGES_REQUESTED`, `REJECTED`;
   - `Shop.status @default(DRAFT)`, поле `returnPolicy String?`;
   - `BrandApplication`: `shopId @id`, `legalName`, `inn`, `contactPerson`, `contactEmail`, `portfolioUrls String[]`, `productionDescription`, `rightsConfirmedAt`, `reviewMessage String?`, `submittedAt`, `updatedAt`;
   - `ShopModerationEvent`: `id`, `shopId`, `fromStatus`, `toStatus`, `action`, `internalReason?`, `publicMessage?`, `actorUserId`, `createdAt`; `@@index([shopId, createdAt])`;
   - обе модели связаны с `Shop` с `onDelete: Cascade`, схема `shops`;
   - миграция `brand_approval`. Существующие `ACTIVE` остаются `ACTIVE`; `UPDATE` статусов не добавлять.

### 3.2. Правила переходов

Создать `MOD\shops\domain\shop-moderation.ts`, функция `nextShopStatus(current, action)`:

| Действие | Из | В |
|---|---|---|
| `SUBMIT` (бренд) | DRAFT, CHANGES_REQUESTED, REJECTED | PENDING_REVIEW |
| `APPROVE` | PENDING_REVIEW | ACTIVE |
| `REQUEST_CHANGES` | PENDING_REVIEW | CHANGES_REQUESTED |
| `REJECT` | PENDING_REVIEW | REJECTED |
| `SUSPEND` | ACTIVE | SUSPENDED |
| `REINSTATE` | SUSPENDED | ACTIVE |
| `RECHECK` | ACTIVE, SUSPENDED | PENDING_REVIEW |

- Иначе — `INVALID_STATUS_TRANSITION`.
- `internalReason` обязателен для всех решений, кроме `APPROVE`.
- `publicMessage` обязателен для `REQUEST_CHANGES`, `REJECT`, `SUSPEND`, `RECHECK`.
- Свой бренд модерировать нельзя: `403 OWN_SHOP_MODERATION`.

### 3.3. Сервисы и API (`MOD\shops`)

1. `domain\shop.entity.ts`, `domain\shop.repository.ts`, `infrastructure\prisma-shop.repository.ts` (включая `ShopRow`, `toShop`): новые статусы и поле; методы `getApplication`, `submitApplication`, `listByStatus`, `transition`, `listModerationEvents`. `transition` делает условный `updateMany` по `id` и `status` и пишет событие в той же транзакции.
2. Создать `application\dto\brand-application.dto.ts`: `inn` из 10 или 12 цифр; `portfolioUrls` до 10; `returnPolicy` 20–2000 символов; `rightsConfirmed: z.literal(true)`.
3. Создать `application\shop-moderation.service.ts`: `submit`, `getMyApplication`, `queue`, `getForReview`, `decide`.
4. `presentation\shops.controller.ts`: `GET /shops/me/application`, `POST /shops/me/application`.
5. Создать `presentation\admin-shops.controller.ts` (`ADMIN`, `MODERATOR`): `GET /admin/shops?status=`, `GET /admin/shops/:id`, `POST /admin/shops/:id/decision`.
6. **Закрыть утечку:** создать `presentation\public-shop.ts` (`PublicShop`, `toPublicShop`). `GET /shops/:slug` возвращает только `id, slug, name, description, city, logoUrl, returnPolicy, shippingPriceMinor, pickupAvailable`. Экспортировать из `index.ts`.
7. `MOD\catalog\application\seller-catalog.service.ts`, `publishProduct`: сообщение `SHOP_NOT_ACTIVE` заменить на «Бренд ещё не прошёл проверку». Сама проверка уже есть.

### 3.4. Web

1. `WEB\api\types.ts`: новые статусы, `PublicShop`, `BrandApplication`; `getShop` возвращает `PublicShop`.
2. `WEB\features\seller\labels.ts`: «заявка не отправлена», «активен», «приостановлен», «закрыт», «на проверке», «нужны уточнения», «отклонён».
3. Создать `WEB\features\seller\BrandApplicationForm.tsx` (react-hook-form + zod).
4. `SellerPage.tsx`: баннер по статусу с `reviewMessage` и объяснением процесса; форма при `DRAFT`, `CHANGES_REQUESTED`, `REJECTED`.
5. Создать `WEB\features\admin\BrandQueuePage.tsx` и `BrandReviewPage.tsx` (заявка, причина, сообщение, кнопки решений, история); маршруты `/admin/brands`, `/admin/brands/:id`.

### 3.5. Тесты и скрипты

1. `API\test\support\auth.ts`: добавить `approveShop(app, shopId)` через `app.get(PrismaService).shop.update`.
2. Вызвать после `POST /api/shops` в `test\e2e\`: `cart`, `cart-availability`, `catalog`, `media`, `orders`, `orders-manual` (`*.e2e-spec.ts`), а также в `test\integration\embeddings.integration-spec.ts`.
3. `test\e2e\auth-shop.e2e-spec.ts`: ожидать `status: 'DRAFT'`.
4. `API\scripts\smoke-stage2.mjs`: одобрить бренд SQL-запросом перед публикацией.
5. `API\scripts\seed-demo.mjs`:
   - отказываться работать при `NODE_ENV=production`;
   - создать `demo.admin@`, `demo.moderator@`, `demo.editor@example.com` и выдать роли через `pg`;
   - для неактивных брендов: заявка с демо-данными (не настоящими), затем одобрение админом через API;
   - для брендов без `returnPolicy`: заполнить демо-текст.

**Проверка:** unit-тест всех переходов. Новый `API\test\e2e\brand-approval.e2e-spec.ts`: до одобрения публикация даёт 412, после одобрения товар виден, после `SUSPEND` исчезает из каталога и поиска. В публичном ответе нет `ownerUserId`, `contactPhone`, `pickupAddress`. `npm run seed:demo` проходит дважды подряд.

---

## Этап 4. Скрытие товаров модератором

1. `API\prisma\schema\catalog.prisma`: в `Product` поля `moderationHiddenAt DateTime?`, `moderationNote String?`; модель `ProductModerationEvent` (`productId`, `action`, `internalReason`, `publicMessage`, `actorUserId`, `createdAt`). Миграция `product_moderation`.
2. Учесть `moderationHiddenAt` **во всех пяти местах**:
   - `MOD\catalog\infrastructure\prisma-product.repository.ts`, `listPublished`: условие `IS NULL`;
   - там же, `findSellableVariants`: в `isProductAvailable`;
   - `MOD\catalog\application\catalog.service.ts`, `getProduct`: 404;
   - `MOD\catalog\application\product-search-snapshot.ts`: `isHidden: product.isHidden || product.moderationHiddenAt !== null`;
   - `API\scripts\search-rebuild.mjs`: то же условие.
3. Дополнить `MOD\catalog\domain\product.entity.ts` (поле и тип события), `toProduct` и методы репозитория (изменение и событие в одной транзакции).
4. Создать `MOD\catalog\application\product-moderation.service.ts`: `listByShop`, `hide`, `restore`; после записи вызвать `CatalogService.refreshSearch`.
5. Создать `MOD\catalog\presentation\admin-products.controller.ts` (`ADMIN`, `MODERATOR`): `GET /admin/products?shopId=`, `POST /admin/products/:id/hide`, `POST /admin/products/:id/restore`. Зарегистрировать в `catalog.module.ts` и экспортировать сервис из `index.ts`.
6. Web: список товаров бренда с кнопками в `BrandReviewPage.tsx`; в `SellerProducts.tsx` метка «Скрыт модератором» и причина.

**Проверка:** e2e: скрытый товар отсутствует в каталоге, карточке (404) и поиске, его нельзя добавить в корзину; повторная публикация брендом его не возвращает; `restore` возвращает.

---

## Этап 5. Пространства брендов

1. `API\prisma\schema\shops.prisma`: `story`, `specialization`, `productionInfo`, `productionTerms`, `websiteUrl`, `coverUrl`, `logoMediaId`, `coverMediaId` (все `String?`), `socialLinks String[] @default([])`. Миграция `brand_space`.
2. Медиа:
   - `MOD\media\domain\media.entity.ts`: `MediaOwnerType = 'PRODUCT' | 'SHOP'`;
   - `MOD\media\application\media.service.ts`: добавить `syncShopMedia(ownerUserId, shopId, mediaIds)` (`assertAttachable`, затем `syncUsages`). Без этого воркер удалит файлы как осиротевшие.
3. `MOD\shops`:
   - расширить entity, repository, `shop.dto.ts`, `toPublicShop`;
   - ссылки только через `z.httpUrl()`;
   - `updateMyShop`: для `logoMediaId` и `coverMediaId` вызвать `syncShopMedia` и `getPublicUrls`;
   - `shops.module.ts`: импортировать `MediaModule`;
   - добавить `listPublicShops()` и `GET /shops`.
4. Web:
   - `ShopSettingsForm.tsx`: новые поля и загрузка логотипа и обложки через `uploadImage`;
   - `ShopPage.tsx`: обложка, история, производство, условия, ссылки (`rel="noopener noreferrer"`); пустые блоки скрывать;
   - создать `WEB\features\shop\BrandsPage.tsx`, маршрут `/brands`, ссылка «Бренды» в шапке и подвале.
5. Условия до оплаты:
   - `MOD\catalog\presentation\catalog.controller.ts`: в `shop` карточки добавить `returnPolicy`, `productionTerms`;
   - `MOD\cart\domain\cart.entity.ts`, `CartItemView`: `leadTimeDays`, `shopReturnPolicy`; заполнить в `cart.service.ts`; обновить `cart.service.spec.ts`;
   - `ProductPage.tsx` и `CheckoutPage.tsx`: показать срок и условия. Если текста нет — «Бренд не указал условия возврата».
6. Тексты: заменить «Мастерская/мастер/Автор» (когда это продавец) на «Бренд» с согласованием рода в `WEB` и в пользовательских сообщениях `DomainError` в `MOD`. Поиск: `git grep -n -E "[Мм]астер|[Аа]втор" -- apps/web/src apps/api/src`. «Авторский дизайн» и «авторизация» не менять.
7. `ShopCreateForm.tsx`: префикс `/shops/` вместо `/api/shops/`; убрать «роль SELLER».

**Проверка:** e2e: логотип получает `MediaUsage`, `DELETE /api/media/:id` даёт `409 MEDIA_IN_USE`. `git grep -n "астерск" -- apps/web/src` не находит интерфейсных текстов (кроме тестовых данных).

---

## Этап 6. Шесть категорий

`API\scripts\seed-categories.mjs`, новое дерево `TREE` (slug существующих категорий сохранить):

| Корень | Название | Дочерние |
|---|---|---|
| `odezhda` | Одежда | `futbolki-i-hudi`, `svitshoty`, `golovnye-ubory`, `nosti-i-perchatki`, `obuv` (новая) |
| `aksessuary` | Аксессуары | `sumki`, `ukrasheniya` (с `sergi`, `kolca`, `chokery-i-cepochki`), `aksessuary-dlya-gadzhetov`, `parfyumeriya` |
| `dom` | Дом и объекты | `svechi`, `keramika`, `tekstil` (с `pledy`, `podushki`), `lampy`, `rabochee-prostranstvo`, `kancelariya` (с `stikery`, `ruchki-i-zakladki`), `eko-tovary` |
| `art-print` (новая) | Искусство и печать | `postery`, `grafika` (новая), `fotografiya` (новая), `ziny` |
| `kollektsionnoe` | Коллекционное | `limited-dropy`, `figurki`, `znachki-i-nashivki`, `stikerpaki`, `vinil` |
| `personalizaciya` | Кастом и персонализация | `chehly`, `bloknoty`, `kruzhki-i-butylki`, `podarochnye-nabory` |

1. Из списка `OBSOLETE` **удалить** `aksessuary`, добавить `{ slug: 'povsednevnost', fallbackSlug: 'dom' }`.
2. При удалении категории удалять и строку из `"search"."SearchCategory"`.
3. Web: обновить `FALLBACK_NAV` (`WEB\app\AppLayout.tsx`), `SHORT_CATEGORY_NAMES` (`WEB\features\catalog\categories.ts`), убрать `povsednevnost` из `WEB\features\home\categoryCovers.ts`, поправить `WEB\features\catalog\categories.test.ts`.
4. `WEB\features\home\CategoryStrip.tsx`: `lg:grid-cols-6` заменить на `lg:grid-cols-7`, скелетон `count={7}`.
5. Выполнить `npm run seed:categories`, затем `npm run search:rebuild`. Второй скрипт ставит пересчёт векторов всех товаров: это платные запросы к AITunnel.

**Проверка:** `GET /api/categories` отдаёт ровно 6 корней; повторный сид ничего не меняет; число товаров в базе не изменилось.

---

## Этап 7. Редакционные подборки

1. `API\prisma\schema\base.prisma`: добавить схему `editorial` в `schemas`.
2. Создать `API\prisma\schema\editorial.prisma`:
   - `Collection`: `id`, `slug @unique`, `title`, `description`, `status DRAFT|PUBLISHED`, `isSponsored @default(false)`, `position`, `publishedAt?`, `createdByUserId`, даты;
   - `CollectionItem`: `@@id([collectionId, productId])`, `position`, cascade;
   - миграция `editorial_collections`.
3. В `catalog`:
   - `ProductRepository.listPublishedByIds(ids, shopIds)` с теми же условиями видимости, что `listPublished`;
   - `CatalogService.getListItemsByIds(ids)`: сохраняет порядок, только товары активных брендов;
   - маппинг из `listProducts` вынести в приватный метод `toListItems(rows)`.
4. Создать `MOD\editorial` (`domain`, `application`, `infrastructure`, `presentation`, `index.ts`, `editorial.module.ts`), импорт `CatalogModule`, регистрация в `API\src\app.module.ts`.
5. API:
   - публичные: `GET /collections`, `GET /collections/:slug` (только опубликованные);
   - `ADMIN`, `EDITOR`: `GET|POST /admin/collections`, `PATCH /admin/collections/:id`, `PUT /admin/collections/:id/items` (до 24), `POST …/publish`, `POST …/unpublish`.
6. Web:
   - `WEB\api\collections.ts`, `WEB\features\selects\SelectsPage.tsx` и `CollectionPage.tsx`, маршруты `/selects`, `/selects/:slug`;
   - `WEB\features\admin\CollectionsPage.tsx`: создание, поиск товаров через `useSearchProducts`, порядок, публикация;
   - `PromoBanners.tsx`: «ARTIMA SELECTS» ведёт на реальные подборки; без них баннер скрыт;
   - `CollectionChips.tsx`: подпись «Коллекции» заменить на «Метки»;
   - при `isSponsored` метка «Партнёрский материал».
7. `seed-demo.mjs`: 3 демо-подборки (идемпотентно по slug).

**Проверка:** e2e: редактор публикует; модератор получает 403; скрытый товар выпадает из подборки; черновик подборки даёт 404.

---

## Этап 8. Избранное и подписки

1. Добавить схему `community` в `API\prisma\schema\base.prisma`. Создать `API\prisma\schema\community.prisma`:
   - `Favorite` (`@@id([userId, productId])`, `createdAt`);
   - `BrandFollow` (`@@id([userId, shopId])`, `createdAt`);
   - миграция `community`.
2. Создать `MOD\community` (импорт `CatalogModule`, `ShopsModule`), зарегистрировать в `API\src\app.module.ts`.
3. API под `AuthGuard`, пользователь только из `principal`:
   - `GET /me/favorites`, `PUT|DELETE /me/favorites/:productId`;
   - `GET /me/follows` (`{ shops: PublicShop[], newProducts }`), `PUT|DELETE /me/follows/:shopId`;
   - `PUT` и `DELETE` идемпотентны; невидимый товар или бренд — 404.
4. В `CatalogService` добавить `listNewestByShops(shopIds, limit)`; в `shops` использовать существующий `findByIds` с фильтром видимости.
5. Web:
   - `WEB\api\community.ts`, `WEB\features\community\queries.ts`, `FavoriteButton.tsx`, `FollowButton.tsx`;
   - сердечко в `ProductTile.tsx` (вне `Link`) и на `ProductPage.tsx`; подписка на `ShopPage.tsx`;
   - страницы `/favorites` и `/following`, ссылки в `AccountNav.tsx`;
   - гостя отправлять на `/login`.
6. В тестах с плитками (например, `ProductGrid.test.tsx`) добавить мок API избранного.

**Проверка:** e2e: повторный `PUT` не создаёт дубль; пользователи не видят чужие списки; в ленте только видимые товары подписанных брендов.

---

## Этап 9. Отзывы

1. Добавить схему `reviews` в `base.prisma`. Создать `API\prisma\schema\reviews.prisma`:
   - `Review`: `id`, `productId`, `shopId`, `authorUserId`, `orderId`, `authorName`, `rating Int`, `text?`, `status VISIBLE|HIDDEN`, даты; `@@unique([authorUserId, productId])`, `@@index([productId, status, createdAt])`;
   - `ReviewModerationEvent`;
   - миграция `reviews`: вручную добавить `CHECK ("rating" BETWEEN 1 AND 5)`.
2. `MOD\orders`: `OrderRepository.findCompletedPurchase(buyerUserId, productId)` и одноимённый метод `OrderService`, результат `{ orderId, shopId } | null`.
3. Создать `MOD\reviews` (импорт `OrdersModule`, `UsersModule`), зарегистрировать в `app.module.ts`.
4. API:
   - `GET /products/:productId/reviews`: `{ items, count, average }`, без `authorUserId` и `orderId`;
   - `GET /products/:productId/reviews/eligibility`, `PUT /products/:productId/reviews` (`rating` 1–5, `text` до 2000). Без покупки — `403 PURCHASE_REQUIRED`;
   - `POST /admin/reviews/:id/hide|restore` (`ADMIN`, `MODERATOR`, с причиной);
   - правка отзыва не снимает статус `HIDDEN`.
5. `authorName`: только первая буква имени с точкой (имя по умолчанию строится из email).
6. Web: `WEB\api\reviews.ts`, `WEB\features\reviews\ReviewsBlock.tsx` на `ProductPage.tsx` с состояниями загрузки, ошибки и пустого списка; кнопка скрытия для модератора.

**Проверка:** e2e: до `COMPLETED` отзыв запрещён, после разрешён; повтор обновляет запись; скрытый не входит в среднюю оценку.

---

## Этап 10. Документация и приёмка

1. `API\test\global-setup.ts`: добавить таблицы новых схем `editorial`, `community`, `reviews` в `TRUNCATE` (на этапе их появления).
2. Обновить в `ROOT\docs`: `API.md` (маршруты и коды ошибок), `ARCHITECTURE.md` (модули и зависимости), `DATA-MODEL.md`, `SECURITY.md`, `DEMO.md`, `ROADMAP.md`; а также `ROOT\README.md` и `ROOT\apps\web\README.md`.
3. Ручной прогон (после `npm run seed:categories`, `npm run seed:demo`, `npm run dev`):
   - новый бренд: заявка → уточнения → повтор → одобрение → товар;
   - покупатель: избранное → корзина из двух брендов → две оплаты подряд;
   - бренд отправляет → покупатель подтверждает → оставляет отзыв;
   - редактор публикует подборку;
   - модератор скрывает товар.
4. Проверить на ширине 375 px и с клавиатуры: админку, формы, миниатюры, сердечки.

**Критерий готовности:** `npm run check:all` и обе сборки зелёные, ручной прогон пройден.

---

## Вне этого плана

- **ARTIMA AI.** Стратегия относит его к предзапускным функциям: к нему нужно вернуться до настоящего запуска.
- **Реальные платежи, выплаты, возвраты и споры.** Следующий этап после демо: нужны договор с провайдером и юрист.
- **Жалобы и апелляции** (правило 9 стратегии). Сейчас есть только повторная подача заявки. Нужно до настоящих продаж.
- **Персональные данные.** Перед приёмом настоящих заявок (ИНН, контакты) нужны политика обработки и согласие. Вопрос к юристу.
- Письма и восстановление пароля, Journal, фильтры по категориям, другие языки и валюты, Open Requests.

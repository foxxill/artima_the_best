# Отчёты по этапам

Отчёты **исторические**: каждый описывает состояние на дату своего этапа. Актуальное
состояние — `docs/ARCHITECTURE.md`, `docs/API.md`, `docs/DATA-MODEL.md`; что дальше —
`docs/ROADMAP.md`.

| Этап | Отчёт | Статус |
|---|---|---|
| 0 | [stage0.md](stage0.md) — каркас, Prisma/ESM, спайки | закрыт |
| 1 | [stage1.md](stage1.md) — вход-заглушка, профиль, мастерская | закрыт |
| 2 | [stage2.md](stage2.md) — каталог, варианты, остатки, резервы | закрыт |
| 2.1 | [stage2.1.md](stage2.1.md) — монорепо и первый web-срез | закрыт |
| 2.2 | [stage2.2.md](stage2.2.md) — контракт API и границы модулей | закрыт |
| 2.3 | [stage2.3.md](stage2.3.md) — медиа, presigned upload, webp | закрыт |
| 3 | [stage3.md](stage3.md) — эмбеддинги, `sourceHash`, воркер | закрыт |
| 4 | [stage4.md](stage4.md) — поиск, «похожие», FTS-деградация | закрыт |
| 4.1 | [stage4.1.md](stage4.1.md) — переход на 1024 измерения | закрыт |
| 5 | [stage5.md](stage5.md) — корзина | закрыт |
| 6 | [stage6.md](stage6.md) — checkout, заказы, fake-оплата | закрыт |
| 7 | [stage7.md](stage7.md) — рекомендации | закрыт |
| 8 | [stage8.md](stage8.md) — демо поднято и проверено | закрыт |
| 9 | [stage9.md](stage9.md) — Gate 0: парольный вход и СБП-заглушка | закрыт |
| 10 | [stage10.md](stage10.md) — витрина artima: каталог, таксономия, листинг | закрыт |
| 11 | [stage11.md](stage11.md) — границы модулей, жизненный цикл товара, медиа, maintenance | закрыт |
| 12 | [stage12.md](stage12.md) — `search` self-contained (12A/11A): проекции, сигналы, backfill | закрыт |
| 13 | [stage13.md](stage13.md) — окно оплаты 15 минут, локальное медиа, Gate 2: сессии/CSRF/rate limit | закрыт |
| 14 | [stage14.md](stage14.md) — витрина ARTIMA: редизайн этапа 1 (`1af82f0`) и демо-фото этапа 1.1 | закрыт |
| Демо v1 · 0 | [demo-v1-stage0.md](demo-v1-stage0.md) — подготовка: ADR-0003, baseline `check:all` | закрыт |
| Демо v1 · 1 | [demo-v1-stage1.md](demo-v1-stage1.md) — покупка: очередь оплаты, защита от дубля, карточка, поиск новых | закрыт |
| Демо v1 · 2 | [demo-v1-stage2.md](demo-v1-stage2.md) — роли команды: MODERATOR/EDITOR, роли из БД, админка, `staff:grant` | закрыт |
| Демо v1 · 3 | [demo-v1-stage3.md](demo-v1-stage3.md) — допуск брендов: заявка, модерация, `PublicShop`, веб-кабинет и админка, seed | закрыт |
| Демо v1 · 4 | [demo-v1-stage4.md](demo-v1-stage4.md) — скрытие товаров модератором: API, история, кабинет бренда, вкладка «Товары» | закрыт |
| Демо v1 · 5 | [demo-v1-stage5.md](demo-v1-stage5.md) — пространства брендов: медиа логотипа/обложки, `/brands`, условия до оплаты, словарь «Бренд» | закрыт |
| Демо v1 · 6 | [demo-v1-stage6.md](demo-v1-stage6.md) — шесть категорий: новое дерево `seed-categories`, навигация и подписи web, сетка 7 плиток | закрыт |
| Демо v1 · 7 | [demo-v1-stage7.md](demo-v1-stage7.md) — редакционные подборки ARTIMA SELECTS: схема `editorial`, API, `/selects`, админка, 3 демо-подборки | закрыт |
| Демо v1 · 8 | [demo-v1-stage8.md](demo-v1-stage8.md) — избранное и подписки: схема `community`, API `/me/favorites` и `/me/follows`, сердечки, `/favorites`, `/following`, seed | закрыт |
| Демо v1 · 9 | [demo-v1-stage9.md](demo-v1-stage9.md) — отзывы: схема `reviews`, `PURCHASE_REQUIRED`, скрытие модератором, `ReviewsBlock` на странице товара | закрыт |
| Демо v1 · 10 | [demo-v1-stage10.md](demo-v1-stage10.md) — документация и приёмка: актуализация docs, очистка тестового бренда, `check:all`, live smoke; ручной визуальный прогон — чек-лист `docs/DEMO.md` | закрыт по документации и автоматике |
| Демо v2 · 0 | [demo-v2-stage0.md](demo-v2-stage0.md) — база документации и план «Демо v2»: актуализация API/ARCHITECTURE/web README, `apps/web/.env.example`, ссылки на `docs/product/demo-v2-plan.md` | закрыт |
| Демо v2 · 1 | [demo-v2-stage1.md](demo-v2-stage1.md) — UI-фундамент: `ui/Toaster`, единая типографика и `Button`, статусные токены, CLS-атрибуты, a11y форм (checkout/profile/заявка), состояния «Похожих», тесты | закрыт по коду и автоматике; ручной прогон — чек-лист `docs/DEMO.md` §4.8 |
| Демо v2 · 2 | [demo-v2-stage2.md](demo-v2-stage2.md) — кабинет бренда: `imageMediaIds` в ответе продавца, правка категории и галереи, `DELETE /media/:id` с отложенным удалением, детали и отмена seller-заказа, тесты | закрыт по коду и автоматике |
| Демо v2 · 3 | [demo-v2-stage3.md](demo-v2-stage3.md) — админка отзывов: `GET /api/admin/reviews` (скрытые по умолчанию, keyset-курсор, последнее событие), раздел `/admin/reviews` с возвратом, тесты и доки | закрыт по коду и автоматике |
| Демо v2 · 4 | [demo-v2-stage4.md](demo-v2-stage4.md) — админка категорий: `GET/POST/PATCH/DELETE /api/admin/categories`, пересчёт `path`/`depth` поддерева, проекция поиска, раздел `/admin/categories` | закрыт по коду и автоматике |
| Демо v2 · 5 | [demo-v2-stage5.md](demo-v2-stage5.md) — админка покупателей: `GET /api/admin/accounts`, карточка с профилем, `PATCH .../status` (блокировка/разблокировка), раздел `/admin/buyers` с `ConfirmDialog` | закрыт по коду и автоматике |
| Демо v2 · 6 | [demo-v2-stage6.md](demo-v2-stage6.md) — админка заказов (read-only): `GET /api/admin/orders`, карточка `OrderDetails`, фильтры и поиск по номеру, раздел `/admin/orders` с `OrderStatusBadge` | закрыт по коду и автоматике |
| Демо v2 · 7 | [demo-v2-stage7.md](demo-v2-stage7.md) — харденинг закрытого стенда: security headers middleware и отключение `X-Powered-By`, канон оплаты `manual` + `sbp`, Nginx с `auth_basic`/allowlist и CSP/HSTS, финальный прогон | закрыт по коду и автоматике; ручная приёмка §4.8–§4.11 — за владельцем |
| Кабинеты v1 · 0 | [cabinets-v1-stage0.md](cabinets-v1-stage0.md) — план «Кабинеты v1» (этапы 0–8), ADR-0004 (уведомления и аналитика на портах), ADR-0005 (адреса и персональные подборки), ссылки в картах документации | закрыт |
| Кабинеты v1 · 1 | [cabinets-v1-stage1.md](cabinets-v1-stage1.md) — каркас `/account` (профиль, заказы «Текущие/Завершённые», избранное, любимые бренды, мои отзывы), `GET /api/me/reviews`, редиректы старых путей, тесты | закрыт по коду и автоматике |
| Кабинеты v1 · 2 | [cabinets-v1-stage2.md](cabinets-v1-stage2.md) — адресная книга: `users.Address` + миграция, `/api/me/addresses`, страница `/account/addresses`, выбор адреса и подстановка основного на checkout | закрыт: миграция применена, e2e зелёный |
| Кабинеты v1 · 3 | [cabinets-v1-stage3.md](cabinets-v1-stage3.md) — персональные подборки: `community.UserCollection`/`UserCollectionItem` + миграция, `/api/me/collections` (с `?product=`), страницы `/account/collections(/:id)`, кнопка «В коллекцию» на PDP | закрыт: миграция применена, e2e зелёный |
| Кабинеты v1 · 4 | [cabinets-v1-stage4.md](cabinets-v1-stage4.md) — уведомления: `notifications.NotificationSetting` + миграция и индекс `StockMovement(createdAt)`, порты `listRestockedProducts`/`listFollowedShops`/`listBuyerOrderEvents`/`listShopOrderEvents`, `/api/me/notifications` (лента, `seen`, настройки), колокольчик и `/account/notifications` | закрыт: миграция применена, e2e зелёный |
| Кабинеты v1 · 6 | [cabinets-v1-stage6.md](cabinets-v1-stage6.md) — массовые операции (`POST /api/seller/products/bulk`, панель в кабинете), копирование товара (`POST /api/seller/products/:id/duplicate`, `findImages` и `isActive` в `catalog`), срок изготовления в позициях заказа | закрыт: api/web-проверки и e2e зелёные |
| Кабинеты v1 · 7 | [cabinets-v1-stage7.md](cabinets-v1-stage7.md) — отложенная публикация: `catalog.Product.scheduledPublishAt` + индекс, `schedule`/`cancel` маршруты, `ProductPublishWorker` с флагом `PRODUCT_PUBLISH_WORKER_ENABLED`, блок «Опубликовать в» и бейдж «Запланирован» | закрыт: миграция применена, unit/e2e/web зелёные |
| Программа · 0.1–0.2 | [product-map-stage0.1-0.2.md](product-map-stage0.1-0.2.md) — план программы, ADR-0006/0007/0008/0010/0011, ADR-0009 с таблицей `D-01…D-20` в статусе «не решено», карта будущих переменных в `DEPLOYMENT.md` §3.1 | закрыт: документация без кода |
| Программа · 0.3 | [product-map-stage0.3.md](product-map-stage0.3.md) — флаги, системный баннер, `GET /api/system/status`, админские маршруты, `MaintenanceInterceptor` с `503 MAINTENANCE_ACTIVE`, `PlatformMaintenanceWorker`, `/maintenance` и `SystemFlagsProvider` на web | закрыт: миграции, api unit/e2e и web-тесты зелёные |
| Программа · 0.4 | [product-map-stage0.4.md](product-map-stage0.4.md) — транзакционные письма: схема `notifications` (`NotificationTemplate`/`NotificationOutbox`/`NotificationPreference`/`NotificationLog`), kernel-порт `NotificationQueue`, `FileMailSender` (ST-01, `.mail/*.eml`), `NotificationOutboxWorker`, `GET/PATCH /api/me/notifications/preferences`, приветственное письмо в транзакции регистрации | закрыт: миграции, api unit/e2e зелёные; web не менялся |
| Программа · 1.1 | [product-map-stage1.1.md](product-map-stage1.1.md) — словарь характеристик: `AttributeDefinition`/`AttributeOption`/`ProductAttribute` с CHECK и частичным уникальным индексом, `seed:taxonomy` (24 определения, 89 опций) и бэкфилл демо-товаров, guard удаления категории со словарём | закрыт: миграция, api unit/e2e зелёные; `D-06` открыт, web не менялся |
| Программа · 1.2 | [product-map-stage1.2.md](product-map-stage1.2.md) — API таксономии: `GET /api/taxonomy`, админ-CRUD словаря (`/api/admin/attributes`), `attributes` в seller API с `ATTRIBUTE_REQUIRED` на публикации, витринные поля категорий (`isActive`, SEO, hero) | закрыт: миграций нет, api unit/e2e зелёные; web не менялся |
| Программа · 1.3 | [product-map-stage1.3.md](product-map-stage1.3.md) — фильтры `attr[...]` в `GET /api/products` по живому словарю (AND/OR, диапазоны), `SearchCategory.isActive/position`, скрытые ветки исключены из листинга, поиска и рекомендаций | закрыт: миграция `search_category_visibility`, api unit/e2e зелёные; web не менялся |
| Программа · 1.4 | [product-map-stage1.4.md](product-map-stage1.4.md) — web-часть словаря: `/admin/taxonomy` (определения и значения, `409`), витринные поля категорий, шаг характеристик в редакторе товара (зеркало наследования, `422 ATTRIBUTE_REQUIRED` названиями), блок `PDP-09` и `attributes[]` в публичной карточке | закрыт: миграций нет, api и web проверки зелёные |
| Программа · 2.1 | [product-map-stage2.1.md](product-map-stage2.1.md) — режимы наличия `IN_STOCK/MADE_TO_ORDER/PREORDER/ONE_OF_A_KIND/LIMITED_EDITION`: миграция с CHECK и бэкфиллом, `AvailabilityPolicy`, `availability` в карточке, правила покупки, секция «Наличие и сроки» в редакторе, бейдж в плитке | закрыт: миграция `availability_modes`, api и web проверки зелёные |
| Кабинеты v1 · 8 | [cabinets-v1-stage8.md](cabinets-v1-stage8.md) — ответ бренда на отзыв: `reviews.ReviewReply` + миграция, `GET /api/seller/reviews`, `PUT /api/seller/reviews/:id/reply`, `sellerReply` в публичной выдаче, `/seller/reviews`, блок «Ответ бренда» на PDP | закрыт: миграция применена, e2e зелёный |
| Кабинеты v1 · 5 | — | Аналитика магазина — отложена решением 2026-12-27 (метрики выводимы, материализация преждевременна) | отложен |
| Программа · 2.2 | [product-map-stage2.2.md](product-map-stage2.2.md) — автопроверка карточки: миграция `listing_quality_reviews` (`Product.reviewState/qualityScore/qualityIssues/submittedAt` + CHECK, словарь `BannedWord`), `ListingQualityChecker` (7 правил, оценка 0–100), `POST /api/seller/products/:id/submit`, автопроверка после существенной правки опубликованного товара, `MediaService.getImageFacts` | закрыт: миграция применена, api unit/e2e зелёные; web не менялся |
| Программа · 2.3 | [product-map-stage2.3.md](product-map-stage2.3.md) — очередь ручной модерации: миграция `moderation_queue` (`PENDING`/`IN_REVIEW`, `reviewDeadlineAt`, поля события, словарь `ModerationReason`, шаблоны писем), `moderation-queue.ts` (риск-категории и первые 10 товаров бренда, машина состояний, мягкий гейт публикации), `GET /api/admin/moderation/products` + `take/approve/request-changes/hide/escalate`, экраны очереди, карточки решения и «Требует исправлений» | закрыт: миграция применена, api и web проверки зелёные |
| Программа · 2.4 | [product-map-stage2.4.md](product-map-stage2.4.md) — варианты до трёх осей и фото по варианту: миграция `variant_axes` (`ProductVariant.shopId/axisValues/sku/imageMediaId`, CHECK и частичный уникальный индекс комбинаций), домен `variant-axes.ts`, `422 VARIANT_CONFLICT`/`409 VARIANT_SKU_TAKEN`/`422 VARIANT_IMAGE_INVALID`, `axisValues`/`sku`/`imageUrl` в карточке, `VariantAxesEditor` и матрица комбинаций в кабинете, выбор осей и переключение галереи на PDP | закрыт: миграция применена, api и web проверки зелёные |
| Программа · 2.5 | [product-map-stage2.5.md](product-map-stage2.5.md) — архив, удаление, страница «Продано»: `DELETE /api/seller/products/:id` (только черновик, `409 PRODUCT_HAS_ORDERS` через kernel-порт `ProductOrdersPort`), автоархив проданного `ONE_OF_A_KIND` в транзакции оплаты, `410 PRODUCT_GONE` в карточке, `GET /api/archive/:id`, web-состояние `SYS-02` и `/archive/{slug}-{id}` | закрыт: миграций нет, api и web проверки зелёные |
| Программа · 3.1 | [product-map-stage3.1.md](product-map-stage3.1.md) — заявка бренда v2 и машина состояний: миграции `brand_application_v2` (`ApplicationStage`, `draftPayload`/`submittedPayload`, `reapplyAfter`, `ApplicationMessage`, частичный уникальный индекс активной заявки, шаблон `application.submitted`) и `shop_status_waitlisted`, домен `application-stage.ts`, `PUT …/draft`, `POST …/submit`, `…/withdraw`, `…/messages`, публичный `GET /api/applications/:token`, мастер из 10 шагов с автосохранением, переписка и публичная страница статуса | закрыт: миграции применены, api и web проверки зелёные |

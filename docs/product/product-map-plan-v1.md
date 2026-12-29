# ARTIMA — программа реализации продуктовой карты (план для агентской разработки)

**Статус:** план принят к исполнению; этапы A (Кабинеты 2–4, 6–8), 0.1–0.4, 1.1–1.4 и 2.1 закрыты, следующий — 2.2; продуктовые и юридические решения открыты (раздел 2).
**Дата:** 2026-12-27.
**Основа:** продуктовая карта [`ARTIMA_COMPLETE_PRODUCT_MAP.md`](../product/PRODUCT_MAP.md) v1.0 — 2143 строки, разделы 0–12, sitemap §9, реестры функций (`NAV`, `CAT`, `PDP`, `BRD`, `AI-F/B/A`, `CRT`, `ORD`, `ACCF`, `SOC`, `JF`, `STF`, `FIN`, `TS`, `ADF`, `LOC`, `NTF`, `HLPF`, `SYSF`), страницы (`PUB`, `AUTH`, `COM`, `ACC`, `STU`, `JRN`, `AI`, `HLP`, `LEG`, `ADM`, `SYS`), открытые решения `R-01…R-23`, отказы `NA-01…NA-05`. В тексте ниже: «карта §5.4», «фича `CRT-04`», «страница `PUB-06`»; ссылка на карту — в начале каждого цикла и в строке «Источник» каждого этапа.
**Как читать:** это задание для исполнителя: атомарные этапы с путями, именами, контрактами API, кодами ошибок, тестами и критериями приёмки. Статусы этапов обновляются здесь после отчёта в `docs/history/dev_stages/`.

---

## Содержание

- [0. Контекст для исполнителя](#0-контекст-для-исполнителя) — источники истины, точка старта, правила, миграции, проверки, DoD, отчёт, журнал статусов
- [1. Стратегия и порядок](#1-стратегия-и-порядок) — принципы, зависимости циклов, разрыв-анализ карты и кода, трассируемость P0
- [2. Открытые решения (НЕ РЕШЕНЫ)](#2-открытые-решения-не-решены) — юридические, владельца продукта, технические, правило «не блокируемся»
- [3. Политика и реестр заглушек](#3-политика-и-реестр-заглушек) — правила и 20 заглушек с условиями замены
- [4. Программа: циклы и этапы](#4-программа-циклы-и-этапы) — цикл A и циклы 0–15, 71 этап
- [5. Сквозные требования](#5-сквозные-требования) — деньги, статусы, уведомления, UX, тесты, производительность, безопасность
- [6. Риски](#6-риски)
- [7. Критерии выхода фаз](#7-критерии-выхода-фаз) — 10 процессов MVP и фазы 0–3, F
- [8. Что дальше](#8-что-дальше)

Циклы: 4.1 «Кабинеты v1» · 4.2 основания · 4.3 таксономия · 4.4 листинг и модерация · 4.5 бренд · 4.6 витрина · 4.7 ARTIMA AI · 4.8 корзина, checkout, платёж · 4.9 исполнение · 4.10 возвраты и споры · 4.11 финансы · 4.12 Trust & Safety · 4.13 контент · 4.14 поддержка и правовые поверхности · 4.15 аккаунт и данные · 4.16 админ-платформа · 4.17 приёмка пилота.

## 0. Контекст для исполнителя

### 0.1 Источники истины

| Тема | Документ |
|---|---|
| Продукт: что должно быть | [`product/PRODUCT_MAP.md`](../product/PRODUCT_MAP.md) |
| Как устроено сейчас | [`ARCHITECTURE.md`](../ARCHITECTURE.md) |
| HTTP-контракт и коды ошибок | [`API.md`](../API.md) |
| Схема и инварианты БД | [`DATA-MODEL.md`](../DATA-MODEL.md) + `apps/api/prisma/schema/*.prisma` |
| Правила кода, миграций, ревью | [`CONTRIBUTING.md`](../../CONTRIBUTING.md) |
| Текущий цикл-предшественник | [`product/cabinets-v1-plan.md`](cabinets-v1-plan.md) |
| Принятые решения (ADR) | [`decisions/`](../decisions/) |
| Что делать после программы | [`ROADMAP.md`](../ROADMAP.md) |

### 0.2 Точка старта (проверено 2026-12-27)

- Модули API (15): `identity`, `users`, `shops`, `catalog`, `media`, `cart`, `editorial`, `community`, `reviews`, `notifications`, `orders`, `payments`, `search`, `platform`, `health`.
- Prisma-схемы (14): `identity`, `users`, `shops`, `catalog`, `media`, `cart`, `orders`, `payments`, `editorial`, `community`, `reviews`, `search`, `platform`, `notifications`.
- Сделано в предыдущих циклах: витрина и каталог, бренды и заявки на допуск, заказы с `FakePaymentProvider`, подборки ARTIMA SELECTS, избранное и подписки, отзывы, админка `/admin` (9 разделов), кабинет бренда, парольный вход, серверные refresh-сессии, CSRF, rate limit в памяти.
- «Кабинеты v1»: этапы 0–4, 6, 7 и 8 закрыты (миграции применены, e2e зелёные); этап 5 (аналитика) отложен решением 2026-12-27.
- Чего нет вообще: реального платёжного провайдера, возвратов и выплат, леджера, версионируемых комиссий, доставки и трекинга, Journal, e-mail и пуш-уведомлений, тикетов поддержки, 2FA, T&S (жалобы, IP-претензии, санкции, аппеляции), правовых текстов, аудита решений, здоровья бренда, антифрода, гостевой корзины и гостевого checkout, фото-поиска.
- Известные ограничения репозитория: `GET /api/products` — единственная точка листинга; корзина требует вход; `POST /api/checkout` уже создаёт по заказу на бренд (`Checkout → Order[]`), оплата — одномоментная заглушка; дерево категорий — 6 корней (`D-06` формально открыт, на код не влияет).

### 0.3 Вне программы (осознанно)

P1/P2/F из карты в циклах 0–15 не реализуются и остаются в реестре карты: списки и подписки покупателя (`SOC-02…04`, `ACC-10…13`), дропы и календарь (`CAT-17`, `PUB-17/18`), gift guide (`CAT-18`), хабы материалов (`CAT-19`), сохранённые поиски (`CAT-20`), персонализация товара (`PDP-11`, `STF-16`), AI-функции бренда (`AI-B01…B08`), продвижение и реклама (`CAT-09`, `ADM-28`, `STF-61`, `R-19`), подарочные карты (`PUB-27`), события (`PUB-34`, `N-08`), Open Requests (`N-28…N-30`, `ADM-45`, `STU-39`), паспорт изделия и «Моя коллекция» (`N-01`, `N-11`), push/SMS (`NTF-03/04`), мультиязычность (`NA-02`), мультивалютность и международная доставка (`NA-04`), мультибрендовый аккаунт продавца (`NA-05`), сравнение товаров (`NA-01`).

Исключения, которые всё же входят в программу, потому что от них зависят P0-процессы: приватность AI-референсов (карта §6.4), метрики здоровья бренда (§4.12), маркировки редакции (§7.3), уведомления и поддержка (P0-строки матрицы §5.17, `NTF-01/07`, `HLPF-01…03`).

### 0.4 Обозначения путей

- `ROOT` = `c:\_my_projects\art_shop`
- `API` = `ROOT\apps\api`
- `MOD` = `API\src\modules`
- `WEB` = `ROOT\apps\web\src`
- `DOC` = `ROOT\docs`

### 0.5 Обязательные правила

- Соблюдать `ROOT\CONTRIBUTING.md`: ESM-импорты с `.js`; Prisma Client только из `src/generated/prisma` в `infrastructure/` и `shared/database/`; чужие модули — только через `index.ts`; чужие схемы БД не читать; `domain/` не зависит от Nest/Prisma; `application/` не импортирует `shared/database`; `process.env` — только в `shared/kernel/config` и `prisma.config.ts`.
- Не включать `@typescript-eslint/consistent-type-imports` — ломает `design:paramtypes` в DI Nest.
- Новые зависимости — только с согласия владельца и с обоснованием в ADR. Любой внешний сервис входит через порт + fake/dev-реализацию (раздел 3).
- Документация и комментарии — на русском; идентификаторы — на английском.
- `shop` в коде и `/shops/...` в API не переименовывать: в интерфейсе — «бренд». Публичные URL — по решению D-07 (раздел 2).
- Деньги — целые копейки с суффиксом `Minor`; `Decimal` и float для денег запрещены.
- Этапы выполняются по порядку внутри цикла; следующий цикл начинается после зелёных проверок и отчёта по предыдущему.
- Изменение поведения или контракта → нормативный документ обновляется в том же этапе.
- Никаких «пустых слоёв для симметрии» и заглушек «для галочки»: если функции нет в этапе — она в разделе 0.3. Каждая вынужденная заглушка вносится в реестр раздела 3.

### 0.6 Миграции (порядок для любого изменения схемы)

1. Изменить `API\prisma\schema\*.prisma`; для новой схемы — добавить её в `datasource db.schemas` в `API\prisma\schema\base.prisma`.
2. Создать пустую миграцию: `npm run migrate:dev -w art-shop-backend -- --create-only --name <имя>` (в PowerShell при проблемах с `--` — из `API`: `npx prisma migrate dev --create-only --name <имя>`).
3. Прочитать SQL: удалить лишние `DROP INDEX`/`DROP CONSTRAINT`; для новой схемы добавить `CREATE SCHEMA "<name>"`; вручную написать CHECK/partial/expression-индексы для денег, остатков и статусов.
4. `npm run migrate:deploy`, затем `npm run prisma:generate`, `npm run prisma:validate`.
5. Значение `ALTER TYPE ... ADD VALUE` не использовать в той же миграции, где оно применяется (см. `product/demo-v1-plan.md`). Новые значения enum — отдельной миграцией.
6. Если Prisma предлагает reset базы — остановиться и спросить владельца.

### 0.7 Как запускать проверки

1. БД: `docker start art_shop_pg` (порт 5433). Тестовая БД — только `art_shop_test`, никогда dev-база `art_shop`.
2. Точечно: `npm run test:unit -w art-shop-backend -- src/modules/<путь>`, `npm run test:e2e -w art-shop-backend -- test/e2e/<файл>`, `npm run test:integration -w art-shop-backend -- test/integration/<файл>`.
3. Этап: `npm run api:check` (eslint → depcruise → tsc → unit → e2e/integration) и `npm run web:check` (eslint → tsc → vitest). Оба зелёные — этап закрыт.
4. Перед приёмкой цикла: `npm run api:build`, `npm run web:build`, `npm run prisma:validate`, `npm run seed:demo` дважды, `npm run embeddings:status`, `npm run search:rebuild`, `npm run smoke:stage1`, `npm run smoke:stage2`.
5. Два e2e-прогона одновременно не запускать (`fileParallelism: false`). Реальные внешние запросы в тестах запрещены.

### 0.8 Definition of Done этапа

- [ ] код соответствует аналогам плана, границы модулей не нарушены (depcruise зелёный);
- [ ] новые ошибки — через `DomainError`, внесены в реестр `DOC\API.md`;
- [ ] unit + e2e/integration (API) и web-тесты на новое поведение;
- [ ] нормативные документы обновлены в том же этапе (`API.md`, `DATA-MODEL.md`, `ARCHITECTURE.md`, при необходимости `DEPLOYMENT.md`, `SECURITY.md`, `apps/web/README.md`);
- [ ] появившиеся заглушки внесены в реестр раздела 3 с условием замены;
- [ ] отчёт `DOC\history\dev_stages\product-map-c<N>-s<M>.md` + строка в `DOC\history\dev_stages\README.md`;
- [ ] статус этапа в журнале 0.10 обновлён;
- [ ] ручной сценарий из `DOC\DEMO.md` (или дополнение этапа) пройден.

### 0.9 Шаблон отчёта этапа

Файл `DOC\history\dev_stages\product-map-c<N>-s<M>.md`:

1. **Что сделано** — по пунктам этапа.
2. **Файлы** — созданные и изменённые пути.
3. **Решения** — что уточнилось и почему; какие открытые решения (раздел 2) затронуты.
4. **Заглушки** — что осталось заглушкой и по какому условию заменяется (раздел 3).
5. **Проверки** — команды и фактический результат (зелёный/красный, что именно запускалось).
6. **Ограничения и риски** — что не вошло, что проверить руками.
7. **Следующий шаг** — ссылка на следующий этап плана.

### 0.10 Журнал статусов

Статусы: `запланирован` → `в работе` → `закрыт` (или `закрыт частично` с причиной в отчёте).

| Этап | Тема | Статус |
|---|---|---|
| A | Завершение «Кабинетов v1» (этапы 2–8 по [`cabinets-v1-plan.md`](cabinets-v1-plan.md)) | закрыт, кроме этапа 5: этапы 2, 3, 4, 6, 7 и 8 с миграциями и e2e; аналитика отложена (решение 2026-12-27) |
| 0.1 | План программы и ADR | закрыт: ADR-0006/0007/0008/0010/0011, индексы `docs/README.md` и `ROADMAP.md` |
| 0.2 | Открытые решения и карта переменных окружения | закрыт: ADR-0009 (`D-01…D-20`, «не решено») и раздел 3.1 в `DEPLOYMENT.md` |
| 0.3 | Флаги, системный баннер, статус сервиса, maintenance | закрыт: миграции, api unit/e2e, web-тесты зелёные |
| 0.4 | E-mail, outbox, шаблоны, настройки уведомлений | закрыт: схема `notifications`, kernel-порт `NotificationQueue`, `FileMailSender` (ST-01), `NotificationOutboxWorker`, `GET/PATCH /api/me/notifications/preferences`; api unit/e2e зелёные |
| 1.1 | Таксономия: схема словаря характеристик (дерево уже 6 корней) | закрыт: миграция `taxonomy_attributes` с CHECK/частичным индексом, `seed:taxonomy` (24 определения, 89 опций, бэкфилл), e2e инвариантов; `D-06` открыт |
| 1.2 | API таксономии и валидация атрибутов | закрыт: `GET /api/taxonomy`, админ-CRUD словаря, `attributes` в seller API с `ATTRIBUTE_REQUIRED` на публикации, поля категории `isActive`/SEO/hero; миграций нет |
| 1.3 | Проекция поиска и фильтры из атрибутов | закрыт: `attr[<код>]` в `GET /api/products` (живой словарь, `AND`/`OR`, диапазоны), `SearchCategory.isActive/position`, скрытые ветки исключены из листинга/поиска/рекомендаций; `ProductSearchDoc.attributes`/фасеты отложены до 2.13/4.1 (ADR-0006) |
| 1.4 | Web: админка таксономии, редактор товара, характеристики PDP | закрыт: `/admin/taxonomy` (дерево, CRUD определений и опций), витринные поля категорий (`isActive`, SEO, `heroText`), шаг характеристик в `ProductForm`/`ProductEditForm` (web-зеркало наследования, `422 ATTRIBUTE_REQUIRED` названиями), блок «Характеристики» на карточке (`attributes[]` разрешает сервер); UI-фильтры листинга и фасеты — 2.13/4.1 |
| 2.1 | Режимы наличия и сроки | закрыт: `Product.availabilityMode` + CHECK-инварианты и бэкфилл, `availability.spec.ts`, seller-поля и правила покупки (`ONE_OF_A_KIND` — 1 шт.), `availability` в карточке и бейдж режима в листинге, секция «Наличие и сроки» в редакторе, e2e `product-availability` |
| 2.2 | Автопроверки и полнота карточки | закрыт: миграция `listing_quality_reviews` (`Product.reviewState/qualityScore/qualityIssues/submittedAt` + CHECK, словарь `BannedWord`), `ListingQualityChecker` (7 правил, оценка 0–100), `POST /api/seller/products/:id/submit`, автопроверка после существенной правки опубликованного товара, unit + e2e `product-quality` |
| 2.3 | Очередь ручной модерации | закрыт: миграция `moderation_queue` (`PENDING`/`IN_REVIEW`, `reviewDeadlineAt`, поля события, словарь `ModerationReason`, шаблоны писем), `moderation-queue.ts`, `GET /api/admin/moderation/products` + решения `take/approve/request-changes/hide/escalate`, мягкий гейт публикации, экраны `ModerationQueuePage`/`ModerationProductPage`/«Требует исправлений» |
| 2.4 | Варианты и фото по варианту | закрыт: миграция `variant_axes` (`ProductVariant.shopId/axisValues/sku/imageMediaId`, CHECK и частичный уникальный индекс комбинаций), домен `variant-axes.ts`, `422 VARIANT_CONFLICT`/`409 VARIANT_SKU_TAKEN`/`422 VARIANT_IMAGE_INVALID`, `imageUrl` в карточке, редактор осей и матрица комбинаций в кабинете, выбор осей и переключение галереи на PDP |
| 2.5 | Архив, удаление, страница «Продано» | закрыт: `DELETE /api/seller/products/:id` (только черновик, `409 PRODUCT_HAS_ORDERS` через kernel-порт `ProductOrdersPort`), автоархив `ONE_OF_A_KIND` в транзакции оплаты, `410 PRODUCT_GONE` в карточке, `GET /api/archive/:id`, web-состояние `SYS-02` и `/archive/{slug}-{id}`; миграций нет |
| 3.1 | Заявка бренда v2 и машина состояний | закрыт: миграции `brand_application_v2` и `shop_status_waitlisted`, домен `application-stage.ts`, `PUT …/draft`, `POST …/submit`, `…/withdraw`, `…/messages`, публичный `GET /api/applications/:token`, мастер из 10 шагов с автосохранением, переписка, публичная страница статуса; api и web проверки зелёные |
| 3.2 | Очередь заявок, чек-лист, Brand 360 | закрыт: миграция `application_queue_review` (`curatorUserId`, `reasonCode`/`checklist` события, словарь `ApplicationReason`, `BrandNote`, `OnboardingChecklist`, шаблон `application.decision`), `GET /api/admin/applications` + `reasons` + `:id` + `assign` + `decision`, `GET /api/admin/brands/:id` + `POST …/notes`, kernel-порты `BrandCatalogPort`/`CategoryLookupPort`/`BrandOrdersPort`, web `ApplicationQueuePage`/`BrandReviewPage`/`Brand360Page`; api и web проверки зелёные |
| 3.3 | Онбординг, KYC-порт, договор, go-live | закрыт: миграция `onboarding_kyc_agreement` (`AgreementDocument`, `SellerAgreement`, `VerificationCase`, `OnboardingChecklist.goLiveRequestedAt`), порт `VerificationProvider` + `FakeVerificationProvider` (`ST-03`, `VERIFICATION_FAKE_MODE`), `GET /api/studio/onboarding`, `POST /api/studio/documents/:version/accept`, `…/verification/start|refresh`, `…/go-live`, web `OnboardingPage`/`VerificationPage`/`DocumentsPage`; api и web проверки зелёные |
| 3.4 | Команда бренда и права | закрыт: миграция `team_roles_invitations` (`ShopRole`, `InvitationStatus`, `ShopMember`, `ShopInvitation`, CHECK и частичный уникальный индекс, шаблон `team.invitation`), домен `shop-permissions.ts` (матрица 6 × 9) и `shop-team.ts`, kernel-порт `ShopAccessResolver` + `ShopPermissionGuard` (`@ShopPermission` в `catalog`, `orders`, `reviews`, `shops`), `GET /api/studio/access`, `GET/POST/PATCH/DELETE /api/studio/team`, `GET/POST /api/auth/invitations/:token[/accept|decline]`, web `TeamPage`/`InvitationPage`, скрытие разделов `SellerNav` по правам; api и web проверки зелёные |
| 3.5 | 2FA и требования для брендов и staff | закрыт: миграция `mfa_totp` (`Account.totpSecretEnc/totpEnabledAt/mfaRequiredAt`, `RecoveryCode`, `MfaEvent`, CHECK), домен `totp.ts`/`recovery-code.ts` (RFC 6238, окно ±30 с, шифрование AES-256-GCM, одноразовые резервные коды), `POST /api/auth/2fa/setup\|verify\|disable\|challenge`, вход с 2FA через challenge-токен, `GET /api/auth/me` с блоком `mfa`, kernel-гард `MfaGuard` + `@RequireMfa()` (`403 MFA_REQUIRED` на `/api/admin/*`, флаг `MFA_ENFORCED_ROLES`, `D-16`), web `/2fa`, `/account/security`, второй шаг входа и баннер админки |
| 3.6 | Отпуск, приостановка, закрытие | закрыт: миграции `shop_status_vacation_restricted` (`ON_VACATION`, `RESTRICTED`) и `shop_vacation_close` (`Shop.vacationFrom/To/Mode/Message`, `closeRequestedAt`, `closedAt`, enum `VacationMode`, CHECK, частичный индекс), kernel `schedule/vacation.ts` (сдвиг дат и SLA), домен `shops/domain/vacation.ts` (витринные статусы, `409 SHOP_ON_VACATION`/`SHOP_CLOSING`), `POST /api/studio/vacation` + `POST /api/studio/close-request` (`VacationService`, порт `BrandOrdersPort.openOrdersCount`), `410 SHOP_SUSPENDED` (`SYS-10`), публичные `vacation`/`acceptingOrders` на витрине и в карточке, сдвиг сроков в availability/checkout, web `/seller/vacation`, плашки отпуска и `SYS-10`; api и web проверки зелёные |
| 4.1 | URL-каркас и системные состояния | закрыт: `GET /api/products/:id` (`410 PRODUCT_GONE`/`410 SHOP_SUSPENDED`/`404 PRODUCT_NOT_FOUND`) и `CatalogService.getProductById`; web — публичные адреса `app/paths.ts` (`/c/{category}[/{sub}]`, `/tag/{tag}`, `/search?q=`, `/p/{slug}-{id}`, `/p/{slug}-{id}/similar`, `/b/{brand}`, `/b/{brand}/terms`, `/archive/{slug}-{id}`, `/new`, `/categories`, `/status`), клиентские канонические редиректы со старых `/catalog`, `/shops/:slug`, `/shops/:shopSlug/products/:productSlug`; `ui/SystemPage` (403/404/410/429/500/503/offline) + `SystemErrorPage`, `ui/SkipLink`, `ui/CookieConsent`, `ui/Breadcrumbs`, офлайн-плашка, `403` в `RequireRole`, информационные `SectionPage` для sitemap-разделов (about, how-we-curate, ai, for-brands, help, legal, report, track, new-brands), страницы категории, метки, поиска, похожих и условий бренда; api unit/e2e и web-тесты зелёные |
| 4.2 | Листинги: фильтры, сортировки, чипы | закрыт: `GET /api/listings` (фильтры `category`/`sub`/`brand`/`city`/`availability`/`maxLeadDays`/`attr[...]`/цена/теги, сортировки `recommended\|new\|price_asc\|price_desc\|fast_shipping`, курсор `v3`, `total` и фасеты), `ListingPage` с панелью фильтров, чипами, счётчиком «N товаров», подсказками `CAT-06` и сохранением позиции, мега-меню `NAV-01`; миграций нет, api и web проверки зелёные |
| 4.3 | Карточка товара (PDP) | закрыт: порт логистики `DeliveryEstimator` (`ST-16`) и `delivery.estimate` в карточке, `returns`, `brand` (юрлицо, страна, значок проверки), `taxNote` (`PAYMENT_LEGAL_MODEL`, `D-01`), метка редакции `GET /api/collections/product/:id`; web — галерея с zoom и клавиатурой, доставка/возврат/продавец, share, жалоба, «Ещё от бренда», JSON-LD `Product/Offer/Brand/Breadcrumb`; миграций нет, api и web проверки зелёные |
| 4.4 | Brand Space и редактор блоков | закрыт: миграция `shop_space_blocks` (`ShopBlock`, `ShopBlockRevision`, CHECK и частичный уникальный индекс), `GET /api/brands/:slug[/about|/terms]`, `GET/PUT /api/studio/space`, `POST /api/studio/space/publish`, `GET /api/studio/space/preview`, правки на модерацию (`/api/admin/brands/:id/space-revisions`), контраст обложки `422 CONTRAST_TOO_LOW` и запрет внешних призывов `422 EXTERNAL_PURCHASE_CALL`; web — `BrandSpacePage`, `BrandAboutPage`, `BrandTermsPage` (юрлицо и значок проверки), `StudioSpaceEditorPage` с превью desktop/mobile; api и web проверки зелёные |
| 4.5 | Подборки, метки редакции, новинки, директория | закрыт: миграция `editorial_selections` (`EditorialSelection` с частичным уникальным индексом и CHECK, `Collection.curatorName`, `Shop.approvedAt`), `GET/POST/PATCH/DELETE /api/admin/selections`, метки в листинге (`editorialLabel`) и на PDP (`selection`), `GET /api/new` (30 дней), `GET /api/new-brands` (90 дней), `GET /api/brands` (A–Z, фильтры), воркер `EditorialMaintenanceWorker` (автоснятие по сроку `D-17`, автоскрытие из подборки `CAT-16`, письма куратору), web `/new`, `/new-brands`, `/brands`, `/selects`, `/selects/:slug`, `/admin/selections`; api и web проверки зелёные |
| 4.6 | Главная и витринные слоты | закрыт: миграция `storefront_slots` (`StorefrontSlot` с CHECK и частичными уникальными индексами позиции), `GET /api/home` (слоты + фолбэк), `GET/PUT /api/admin/storefronts/:place` (`422 SLOT_SOURCE_INVALID` — `D-14`, `422 SLOT_TARGET_UNAVAILABLE`), web — главная на слотах и фолбэке, `/admin/storefronts`, «Недавно просмотренные» (`NAV-10`, локально); api и web проверки зелёные |
| 4.7 | Доступность, SEO и OG витрины | закрыт: `GET /api/sitemap.xml` и `GET /api/robots.txt` из БД (`SitemapService`, только опубликованное и доступное), `ui/Seo` + `lib/seo.ts` (title, description, canonical, `noindex` низкоценных фильтров, OG/Twitter), `prefers-reduced-motion` целиком, AA-вариант `signal-strong`, правки доступности 6 ключевых экранов, чек-лист аудита `DEMO.md` §8.22; миграций нет, api и web проверки зелёные |
| 5.1 | Гибридный поиск и чипы атрибутов | закрыт: миграции `ai_search_queries` (схема `ai`: `SearchQuery` с TTL, `SearchSynonym` со словарём `ST-17`, `SearchFeedback`, `pg_trgm`, CHECK) и `search_doc_attributes` (`ProductSearchDoc.attributes`), домен нормализации/транслита/намерения/чипов/RRF, `GET /api/search` (`attr[...]`, `skip`, `meta`, `sections`), `GET /api/search/suggest`, `GET /api/search/meta`, kernel-порты `SearchTaxonomyPort`/`CollectionSearchPort`, web — чипы, секции, автодополнение; golden set 55 запросов; api и web проверки зелёные |
| 5.2 | Visual search и похожие | закрыт: миграция `ai_image_references` (схема `ai`: `ImageReference` с CHECK владельца и TTL, `media.MediaPurpose.SEARCH_REFERENCE`), приватная загрузка референса через `media` (`media/private/*`, гостевая сессия-cookie), порты `ImageAnalyzer` (`sharp`: цвет, тон, насыщенность, форма кадра) и `ImageModerationPort` (`ST-12`), `POST /api/search/image`, `GET/DELETE /api/search/image/:refId`, `422 IMAGE_REJECTED`, `404 IMAGE_REFERENCE_NOT_FOUND`, диверсификация «похожих» (исходный бренд вне первых 4 позиций), TTL-очистка в `SearchMaintenanceWorker`, web — панель «Поиск по фото» и выдача `/search?image=`; api и web проверки зелёные |
| 5.3 | Fair exposure, обратная связь, консоль качества | закрыт: миграция `ai_quality_privacy` (`SearchQuery.userId/resultCount/shownShopIds`, `SearchQualitySnapshot`, `SearchGoldenQuery`, CHECK), домен `fair-exposure` (≤2 подряд, ≤4 в топ-24, квота 15–20 % новым брендам), `POST /api/search/feedback`, `GET /api/admin/search-quality`, `POST …/snapshots` (`NDCG@10`), `GET/PUT …/golden`, `GET/PUT …/synonyms`, web — «Выдача полезной?» и `/admin/search-quality`; api и web проверки зелёные |
| 5.4 | Приватность AI и история | закрыт: `GET/DELETE /api/me/ai-history`, `DELETE /api/me/ai-history/:id`, `PATCH /api/me/privacy/ai-training` (opt-in по умолчанию выключен), `AI_HISTORY_TTL_DAYS` (180), удаление истории уносит файл и вектор, гостю `401`, бренд не видит референсы, web — `/account/ai-history`; api и web проверки зелёные |
| 6.1 | Гостевая корзина, mini-cart, валидация | закрыт: миграция `cart_guest_and_price_added` (`cart.GuestCart`/`GuestCartItem` с CHECK и индексом `expiresAt`, `CartItem.priceMinorAdded`/`personalization` с бэкфиллом), `CartOwner` (пользователь или гость по cookie `guest_cart`, в БД SHA-256 хеш), `GET /api/cart` с группами по брендам, подитогами, доставкой, `ordersWarning` (`CRT-07`) и списком изменений (`CRT-03`), `POST /api/cart/merge` (`CRT-05`, дубли в пределах остатка), `POST /api/cart/confirm-prices` (`E-04`), `409 QTY_EXCEEDS_STOCK`/`410 PRODUCT_GONE`/`410 SHOP_SUSPENDED`, web — `MiniCartDrawer` (`NAV-04`), `CartPage` со старой и новой ценой и «в избранное», гостевое добавление в плитке и на PDP; api и web проверки зелёные |
| 6.2 | Checkout-сессии, доставка по брендам, налоги | закрыт: миграции `checkout_sessions_logistics_reservations` (схема `logistics`: `ShippingProfile`/`ShippingMethod`/`TaxRule` с CHECK и сидом `VAT_20`; `orders.CheckoutSession` с CHECK) и `shipping_profile_min_order`, модуль `logistics` (тарифы `FIX`/`PER_ITEM`/`WEIGHT`/`FREE_FROM`, зоны РФ, `GET/PUT /api/studio/shipping`), `POST/PATCH/GET/DELETE /api/checkout/session[/contact|/shipping|/payment|/review]`, `POST /api/checkout` с `sessionId`, `422 DELIVERY_NOT_AVAILABLE`/`CONSENT_REQUIRED`/`TAX_MODEL_UNAVAILABLE`, web — шаги `COM-02…COM-05`; api и web проверки зелёные |
| 6.3 | Резервы, гонки, частичная недоступность | закрыт: `StockReservation.kind` (`SOFT`/`EXCLUSIVE`) и `checkoutSessionId`, частичный уникальный индекс активной эксклюзивной брони, `POST /api/checkout/session/reserve`, `409 ITEM_RESERVED_BY_OTHER`, статус резерва в `review`, воркер `ReservationSweeper` (истечение сессий и снятие резервов); api проверки зелёные |
| 6.4 | Платёжный провайдер: 3DS, вебхуки, split | закрыт: порт `PaymentProvider` (`createIntent`/`capture`/`cancel`/`refund`/`verifyWebhook`), статусы `AUTHORIZED`/`CAPTURED`/`PARTIALLY_REFUNDED`/`REFUNDED`, `payments.PaymentEvent` (идемпотентность по `providerEventId`), `payments.PaymentSplit` (доля заказа, `captureMode`), `payments.PayoutAccount`, `POST /api/payments/webhook` (`401 WEBHOOK_SIGNATURE_INVALID`), `GET /api/payments/:id/status`, частичное аннулирование, `PAYMENT_FAILED → COM-07`; api и web проверки зелёные |
| 6.5 | Гостевой checkout и magic-link | закрыт: `Checkout.buyerEmail`, `Order.buyerEmailSnapshot`, `orders.GuestOrderAccess` (хеш токена, срок, отзыв), `POST /api/checkout` без входа (`422 EMAIL_REQUIRED`), `POST /api/track/orders`, `GET /api/track/orders/:token`, `POST /api/orders/:id/guest-actions`, `POST /api/auth/claim-orders`, письмо `order.track_link`, web — `TrackOrderPage` (`PUB-28`), `CheckoutSuccessPage` (`COM-06`), `PaymentFailedPage` (`COM-07`), `GuestCheckout`; api и web проверки зелёные |
| 7.1 | Принятие заказа, SLA, автоотмена | запланирован |
| 7.2 | Изготовление и новая дата | запланирован |
| 7.3 | Отправки и трекинг | запланирован |
| 7.4 | Отмены, позиционные статусы, воркеры | запланирован |
| 8.1 | Возврат: запрос, автоодобрение, приёмка | запланирован |
| 8.2 | Спор и аппеляция | запланирован |
| 8.3 | Chargeback | запланирован |
| 8.4 | Исполнение refund | запланирован |
| 9.1 | Комиссии и тарифы | запланирован |
| 9.2 | Леджер | запланирован |
| 9.3 | Hold и выплаты | запланирован |
| 9.4 | Сверка и корректировки | запланирован |
| 9.5 | Документы, отчёты, налоги | запланирован |
| 9.6 | Финансовые экраны бренда и админки | запланирован |
| 10.1 | Жалобы и IP-претензии | запланирован |
| 10.2 | Санкции и аппеляции | запланирован |
| 10.3 | Здоровье бренда | запланирован |
| 10.4 | Антифрод | запланирован |
| 10.5 | Аудит решений и четыре глаза | запланирован |
| 11.1 | Journal: модель и публичные страницы | запланирован |
| 11.2 | Редакционный workflow и маркировки | запланирован |
| 11.3 | Подборки, метки, конструктор витрин | запланирован |
| 12.1 | Тикеты поддержки | запланирован |
| 12.2 | Help center | запланирован |
| 12.3 | Правовые документы и версии | запланирован |
| 13.1 | Сессии и безопасность аккаунта | запланирован |
| 13.2 | Права субъекта данных: экспорт и удаление | запланирован |
| 14.1 | Роли 8.2/8.3 и доступ | запланирован |
| 14.2 | Админ-аналитика и экспорт | запланирован |
| 14.3 | Локализация форматов и регионы | запланирован |
| 14.4 | Наблюдаемость и эксплуатация | запланирован |
| 15.1 | Доступность WCAG 2.2 AA | запланирован |
| 15.2 | Производительность | запланирован |
| 15.3 | SEO и аналитика с согласием | запланирован |
| 15.4 | Сквозной smoke 10 процессов MVP | запланирован |
| 15.5 | Критерии Фазы 0 → Фаза 1 | запланирован |

---

## 1. Стратегия и порядок

### 1.1 Принципы

1. **Порядок — по зависимостям данных, а не по разделам карты.** Карта читается сверху вниз (страницы), реализуется снизу вверх: таксономия → бренд → листинг → витрина → оплата → исполнение → деньги → T&S → контент → коммуникации → релиз.
2. **Один этап = один обозримый PR** (схема + миграция → домен/приложение → API → web → тесты → документация → отчёт).
3. **Владение данными по модулям:** новая функциональность получает свою Prisma-схему и модуль, а не поля в чужих таблицах. Чужие данные — только через публичный порт (`index.ts`).
4. **Внешние сервисы — только за портом.** Платёж, e-mail, KYC, перевозчики, AI-провайдер: порт + fake/dev-адаптер в этом цикле, реальный адаптер — отдельным этапом после решения владельца (раздел 2, D-09).
5. **Открытые решения не блокируют код:** место решения оформляется конфигом/заглушкой (раздел 3), а не выдуманным поведением.
6. **Не реализуем P1/P2/F «попутно»** — иначе цикл не закрывается. Реестр отложенного — раздел 0.3.
7. **Каждый денежный и статусный переход имеет инвариант в БД и тест.** Деньги не «исправляются вручную» без записи в журнал аудита (этап 10.5).

### 1.2 Порядок и зависимости

```
A (Кабинеты v1, этапы 2–8)
└─ 0 (основания)
   └─ 1 (таксономия)
      ├─ 2 (листинг и модерация)
      │  └─ 3 (бренд: заявка → go-live → команда)
      │     ├─ 4 (витрина и discovery) ─┐
      │     └─ 5 (ARTIMA AI) ───────────┤
      │                                 └─ 6 (корзина, checkout, платёж)
      │                                    └─ 7 (исполнение)
      │                                       ├─ 9 (финансы) → 8.4 (refund)
      │                                       └─ 8 (возвраты, споры, chargeback)
      │                                           └─ 10 (T&S)
      │                                              ├─ 11 (контент)
      │                                              ├─ 12 (поддержка, правовые)
      │                                              ├─ 13 (аккаунт и данные)
      │                                              └─ 14 (админ-платформа)
      │                                                 └─ 15 (приёмка пилота)
```

- Параллелить можно: 4 и 5 (после 1–2); 9 и 10 (после 7); 11, 12, 13, 14 (после 10).
- Жёсткие зависимости: 6.4 → 7.1 (нужны авторизация/списание) → 8/9; 9.2 (леджер) → 8.4 и 9.3; 10.5 (аудит) → 12.3 (версии документов) и 14.1 (роли).
- Каждый цикл заканчивается обновлением `DOC/ROADMAP.md` и отчётами по этапам.

### 1.3 Разрыв-анализ: карта ↔ код (состояние 2026-12-27)

| Область карты | Сейчас в коде | Этапы |
|---|---|---|
| Таксономия, атрибуты, фильтры (карта §2.2, `CAT-02`, `ADM-29`) | дерево `Category`; атрибуты — свободные `materials[]`, `tags[]`, `variant.attributes` JSON без словаря | 1.1–1.4 |
| Режимы наличия, сроки, тираж, единственный экземпляр (§2.3, `PDP-05`, `STF-13`) | `stockQty` (null = безлимит) и `leadTimeDays` | 2.1, 2.4 |
| Автопроверки и полнота карточки (`TS-02`, `AI-B03`) | нет | 2.2 |
| Ручная модерация с причинами (`TS-03`, `ADM-06/07`) | скрытие/восстановление без очереди и причин по полям | 2.3–2.4 |
| Заявка бренда (`PUB-25/26`, `STF-01/02`) | одна плоская форма `BrandApplication` | 3.1 |
| Онбординг, KYC, договор, go-live (`STF-03…06`) | нет | 3.3 |
| Команда бренда, приглашения, роли (карта §4.10, `AUTH-07`) | один владелец; staff-роли `ADMIN/MODERATOR/EDITOR` | 3.4 |
| 2FA (`ACCF-04`, `AUTH-06`) | нет | 3.5 |
| Отпуск, приостановка, закрытие (`STF-59`, `SYS-10`) | `ShopStatus` без отпуска; публичного состояния нет | 3.6 |
| URL-схема sitemap, `/c/…`, `/p/…`, `/b/…`, 410 (карта §9) | `/catalog`, `/shops/…/products/…` | 4.1 |
| Фильтры, сортировки, чипы, URL-state (`CAT-01…06`) | `category`, `tags`, цена, `inStock`, `sort` — грубо | 4.2 |
| PDP: дата доставки, условия, характеристики, SEO (`PDP-01…26`) | галерея, цена, варианты | 4.3 |
| Brand Space и редактор блоков (`PUB-08/10/11`, `STU-04/05`) | часть полей без блоков | 4.4 |
| Подборки, метка «Выбор редакции» (`CAT-08/16`, `ADM-26`) | подборки есть, меток нет | 4.5 |
| AI-поиск: NL, чипы, visual search (`AI-F01…F08`) | `/api/search` = FTS + вектор без intent/чипов/фото | 5.1–5.2 |
| Fair exposure, диверсификация, консоль качества (`CAT-07`, `AI-F20`, `ADM-33`) | нет | 5.3 |
| Гостевая корзина, mini-cart, валидация (`CRT-01…05`) | корзина только для вошедших | 6.1 |
| Мультишаговый checkout, доставка по брендам (`COM-02…05`, `CRT-08`) | один экран, общий `shippingPriceMinor` | 6.2 |
| Реальный платёж, 3DS, вебхуки, split (`FIN-01/02`) | `FakePaymentProvider` | 6.4 |
| Гостевой checkout, magic-link (`CRT-06/20`, `PUB-28`) | нет | 6.5 |
| Исполнение: SLA, изготовление, новая дата, трекинг (§5.5, §5.6) | `PAID→SHIPPED→COMPLETED`, один трек | 7.1–7.4 |
| Возвраты, споры, chargeback (§5.8–§5.11) | нет (`REFUNDED` — только значение enum) | 8.1–8.4 |
| Комиссии, hold, выплаты, леджер, сверка (§5.12–§5.13, `ADM-16/17`) | снимок комиссии в `Order`; выплат и леджера нет | 9.1–9.6 |
| Уведомления и письма (§5.17, `NTF-01`) | e-mail нет; in-app — «Кабинеты v1» этап 4 | 0.4 + привязка событий |
| T&S: жалобы, IP, санкции, аппеляции, антифрод, аудит (`TS-01…14`) | только модерация бренда и товара | 10.1–10.5 |
| Journal, редакционный workflow, маркировки (`JRN`, §7) | нет | 11.1–11.3 |
| Поддержка: тикеты, база знаний (`HLP`, `ADM-35/36`) | нет | 12.1–12.2 |
| Правовые документы и версии (`LEG-01…11`, `ADM-40`) | нет | 12.3 |
| Приватность и данные субъекта (`ACC-20/22/24`, `ACCF-08`) | удаление/экспорт только статусом аккаунта | 13.2 |
| Роли 8.2/8.3, четыре глаза, аудит (`ADM-38/39`, `ADF-04/05`) | 3 staff-роли, 9 разделов админки | 10.5, 14.1 |
| Аналитика платформы, экспорт (`ADM-37`, `ADF-14`) | нет | 14.2 |
| Локализация форматов, регионы (`LOC-03/04/05`, `ADM-31`) | нет | 14.3 |
| Доступность, SEO, производительность, аналитика (`SYSF-01…07`) | частично, без аудита | 4.7, 15.1–15.3 |

### 1.4 Трассируемость P0 → этапы

| P0-домен карты (карта §12.2) | Этапы |
|---|---|
| Таксономия, 6 категорий, фильтры (`ADM-29`, `CAT-01…06`) | 1.1–1.4, 4.2 |
| Публикация товара с автопроверкой и модерацией (`TS-02/03`) | 2.2–2.4 |
| Заявка → допуск → онбординг → go-live (`TS-01`, `STF-01…06`) | 3.1–3.3 |
| Каталог, бренды, подборки, новинки (`PUB-01…16`) | 4.1–4.6 |
| ARTIMA AI: текст и фото, fair exposure (`AI-F01…F08`, `F20`) | 5.1–5.3 |
| Мультибрендовый checkout, гость, оплата (`COM-01…07`, `FIN-01/02`) | 6.1–6.5 |
| Исполнение, задержки, отправки (§5.5, §5.6) | 7.1–7.4 |
| Возвраты, refunds, споры, chargebacks (§5.8–§5.11) | 8.1–8.4 |
| Hold, выплаты, леджер, сверка (§5.12, `FIN-03…11`) | 9.1–9.6 |
| Жалобы, IP, санкции, аппеляции, аудит (`TS-04…08`, `ADF-05`) | 10.1–10.5 |
| Journal, подборки, витрины (`JF-01…04`, `ADM-23…27`) | 11.1–11.3 |
| Уведомления и поддержка (`NTF-01/07`, `HLPF-01…03`) | 0.4, 12.1–12.2 + привязка событий в циклах 3–10 |
| Доступность, cookies, данные субъекта (`SYSF-04/07`, `ACCF-08`) | 13.2, 15.1, 15.3 |
| Админ-роли, четыре глаза, аналитика, флаги (`ADF-01…14`) | 0.3, 10.5, 14.1–14.2 |

---

## 2. Открытые решения (НЕ РЕШЕНЫ)

Эти вопросы **сознательно оставлены нерешёнными**. Исполнитель не выбирает за юристов и владельца: он делает механизм, конфиг и заглушку (раздел 3), а значение подставляет после решения. Каждое решение имеет ID `D-xx`, ссылку на `[Решение]` карты и список этапов, где оно влияет.

### 2.1 Ждут юристов и юридического подтверждения

| ID | Вопрос | Карта | Влияет на | Чем закрываем на время |
|---|---|---|---|---|
| **D-01** | Юридическая модель: кто продавец по документам (бренд или оператор), кто налоговый агент, кто выбивает чек по 54-ФЗ, кто формирует документы покупателю | `R-01`, `R-02`, §5.15, `FIN-09/12` | 6.2, 6.4, 8.4, 9.5, 12.3 | `TaxRule` + `ReceiptTemplate` в БД; чек — PDF-заглушка от оператора с водяным знаком «проект»; переключение модели — конфиг, не код |
| **D-02** | Законный минимум окна возврата, допустимость невозвратности персонализированных товаров, удержания при отмене кастомного заказа | `R-15`, `R-16`, §4.7, `STF-37` | 2.1 (схема персонализации), 8.1, 12.3 | окно возврата — конфиг (14 дней), флаг `personalizationNonReturnable` в схеме, публикация полей персонализации отключена до решения |
| **D-03** | Тексты `LEG-01…LEG-11`, согласия (условия/маркетинг/AI отдельно), cookie-политика, 152-ФЗ: согласие, экспорт, удаление, сроки хранения | §1.6, `ACCF-08/09`, §6.4 | 12.3, 13.2, 15.3 | `LegalDocument` с версией `draft-0` и пометкой «проект, требует юридического утверждения»; баннер согласий работает по флагам |
| **D-04** | Запрещённые и ограниченные категории товаров в РФ, возрастные ограничения, требования к драгметаллам, детским товарам, свечам/электрике | `LOC-05`, `ADM-31`, `TS-03` | 1.1 (словарь ограничений), 10.1 | словарь ограничений пустой + флаг `categoryRestrictions`, проверка помечает, не блокирует |
| **D-05** | Ставки налогов и правила (НДС и иные), необходимость ККТ/ОФД-интеграции, отчётность оператора | §5.15, `FIN-09`, `ADM-19` | 9.5 | ставки в `TaxRule`, ККТ-адаптер — заглушка, фискализация не выполняется |

### 2.2 Ждут решения владельца продукта

| ID | Вопрос | Карта | Влияет на | Чем закрываем на время |
|---|---|---|---|---|
| **D-06** | Таксономия: перейти на 6 категорий карты (`FASHION / ACCESSORIES / OBJECTS & HOME / ART & PRINT / COLLECTIBLES / CUSTOM & PERSONAL`) или сохранить текущие 5 с маппингом | §1.1, §2.2, `ADM-29` | 1.1 | этап 1.1 делает механизм атрибутов на текущем дереве; перенос дерева — отдельный шаг после решения (обратимый маппинг) |
| **D-07** | Публичные URL: `/c/…`, `/p/…`, `/b/…` вместо `/catalog`, `/shops/…` | §9 sitemap | 4.1 | новые URL + 301 со старых; старые маршруты живут как алиасы |
| **D-08** | Мультибрендовый checkout (`R-03`) и логика списания: при принятии брендом или сразу (`R-07`) | `R-03`, `R-07`, §5.3–§5.4 | 6.2–6.4, 7.1 | `FakePaymentProvider` сохраняется; порт с режимами `fake` / `provider` и `captureMode` = `on_accept` / `immediate` |
| **D-09** | Выбор внешних сервисов и согласие на новые зависимости: платёжный провайдер, e-mail, KYC/KYB, перевозчики | §5.4, `STF-04`, §4.6 | 0.4, 3.3, 6.4, 7.3 | file-mail, fake-KYC, ручной ввод трек-номера |
| **D-10** | Ставка комиссии и база расчёта, перекладывание комиссии провайдера | `R-04`, `R-05`, `R-06`, §5.13 | 9.1 | `CommissionRule` default 1000 bps (10 %) с пометкой «гипотеза»; база — товары после скидок бренда + доставка, без налогов |
| **D-11** | Длительность hold, график и минимальная сумма выплат | `R-08`, `R-09`, §5.12 | 9.3 | конфиг: hold 14 дней новым брендам / 7 брендам с хорошим здоровьем; выплаты еженедельно; минимум 1000 ₽ |
| **D-12** | Распределение убытка по chargeback и порог/срок погашения отрицательного баланса | `R-10`, `R-11`, §5.11, `FIN-07` | 8.3, 9.3 | правило по причине в конфиге; порог 60 дней — из карты |
| **D-13** | Авто-принятие заказов «в наличии», стартовые пороги здоровья бренда | `R-17`, `R-18`, §4.12 | 7.1, 10.3 | авто-принятие выключено флагом; пороги — конфиг из карты §4.12 |
| **D-14** | Допустимые места и частота коммерческих размещений | `R-19`, §6.3, `ADM-28` | 11.3 (только место под слоты) | слоты «продвижение» не создаются, в модели предусмотрен источник слота |
| **D-15** | Срок хранения AI-референсов гостя и правило opt-in обучения | `R-14`, §6.4, `AI-F17` | 5.4 | TTL 30 дней и opt-in выключен — из карты, значения в конфиге |
| **D-16** | Обязательность 2FA по ролям | `ACCF-04`, §8.2 | 3.5 | флаг `MFA_ENFORCED_ROLES` (по умолчанию: владелец бренда, финансы, staff); флаг реализован в этапе 3.5, состав ролей и момент включения — за владельцем продукта |
| **D-17** | Срок метки «Выбор редакции» и правила ротации | `CAT-08`, §7.1, §10.3 | 4.5, 11.3 | срок 60 дней в конфиге, автоснятие воркером |
| **D-18** | Численные правила fair exposure | `CAT-07`, §6.3 | 5.3 | конфиг: ≤2 подряд, ≤4 в топ-24, квота 15–20 % |
| **D-19** | Юридические реквизиты оператора, публичные контакты, пресс-кит | `LEG-09`, `PUB-31` | 12.3 | страница-заглушка с пометкой «данные уточняются» |
| **D-20** | Порядок запуска фаз (0 → 1) и состав стартового ядра брендов (15–25) | §12.3 | 15.4–15.5 | план приёмки и демо-стенд без финальных цифр |

### 2.3 Технические решения (принимает исполнитель, фиксирует ADR)

| ID | Решение | Когда фиксируется |
|---|---|---|
| `T-01` | Разложение новых данных по схемам: `logistics`, `finance`, `trust`, `support`, `content`, `notifications`, `ai`; расширение `catalog` и `shops` | ADR-0006/0007 при этапе 0.1, уточняется в этапах 1.1, 6.2, 9.2, 10.1, 11.1 |
| `T-02` | Модель леджера: двойная запись, счета, идемпотентные ключи, материализованные балансы | ADR-0007 (этап 0.1), реализация 9.2 |
| `T-03` | Checkout-сессия как отдельная сущность с шагами и снимком расчётов | этап 6.2 (ADR-0007 дополняется) |
| `T-04` | Уведомления: outbox + версии шаблонов + deep-link + настройки | этап 0.4 (ADR-0010) |
| `T-05` | Аудит решений: append-only журнал, `policyVersion`, четыре глаза | этап 10.5 (ADR-0011) |
| `T-06` | Идемпотентность всех денежных мутаций (`Idempotency-Key`) и повторных вебхуков | этап 6.4 |

### 2.4 Правило «не блокируемся»

1. Этап, зависящий от `D-xx`, пишет это в отчёте и реализует: порт → конфиг с дефолтом из карты → заглушку → тест на переключение.
2. Дефолт берётся **из карты** (там указана рекомендация) и помечается в коде и в документации как «гипотеза до решения `D-xx`».
3. Смена решения не должна требовать переписывания домена: значения живут в конфиге/БД, а не в коде; модель данных предусматривает версии.
4. Если решение меняет **контракт API**, добавляется новая версия поля/маршрута, старая не удаляется в том же этапе.
5. Решённые вопросы переносятся в `docs/decisions/` отдельным ADR со ссылкой на этот раздел, а строка в таблице получает статус «решено (дата, ADR)».

---

## 3. Политика и реестр заглушек

### 3.1 Правила

1. Заглушка живёт **за портом, флагом или конфигом**, а не в домене: домен и приложение всегда описывают целевое поведение.
2. Заглушка **видима**: в UI — пометка тестового режима, в БД — `provider = 'fake'` (или аналог), в отчётах — исключается из реальных метрик.
3. Заглушка **не имитирует успех там, где это меняет деньги или права**. Выплата, налог, чек, refund без провайдера получают явный статус «требует ручной обработки», а не «выполнено».
4. Каждая заглушка — строка в реестре 3.2 и в отчёте этапа. Заглушка без строки в реестре считается дефектом этапа.
5. Замена заглушки — отдельный этап или задача, а не «попутно» в чужом этапе.
6. Заглушки не попадают в публичные юридические тексты и не подаются пользователю как факт.
7. Заглушка не расширяет контракт API: если поведение зависит от режима, режим приходит явным полем/заголовком.

### 3.2 Реестр заглушек

| ID | Что заглушено | Этап | Поведение сейчас | Условие замены |
|---|---|---|---|---|
| `ST-01` | Отправка e-mail | 0.4 | `FileMailSender` пишет `.mail/*.eml` | `D-09`: реальный провайдер (SMTP/API) |
| `ST-02` | Платёжный провайдер | 6.4 | `FakePaymentProvider` + `PAYMENT_MODE=fake` (auto/manual/sbp), `provider='fake'` | `D-08`/`D-09`: `YooKassaProvider` и вебхуки |
| `ST-03` | KYC/KYB | 3.3 | `FakeVerificationProvider`: статус меняется вручную в dev, документы не проверяются | `D-09`: провайдер верификации |
| `ST-04` | Налоги и чеки | 9.5 | `TaxRule` с настраиваемой ставкой (дефолт 0 %), чек — PDF-заглушка «проект» | `D-01`/`D-05`: юрмодель, ККТ/ОФД |
| `ST-05` | Правовые тексты | 12.3 | `LegalDocument` версия `draft-0`, пометка «проект» | `D-03`: утверждённые юристами тексты |
| `ST-06` | Перевозчики и трекинг | 7.3 | ручной ввод перевозчика и трек-номера, статусы вручную | `D-09`: API перевозчика |
| `ST-07` | Комиссия | 9.1 | `CommissionRule` 1000 bps (10 %) с пометкой «гипотеза» | `D-10` |
| `ST-08` | Hold и график выплат | 9.3 | конфиг: 14/7 дней, еженедельно, минимум 1000 ₽ | `D-11` |
| `ST-09` | Исполнение выплат | 9.3 | ручной батч + отметка «выплачено», без провайдера | `D-09`/`D-11` |
| `ST-10` | Пороги здоровья бренда | 10.3 | значения из карты §4.12 в конфиге, письма-предупреждения | `D-13` |
| `ST-11` | Качество поиска | 5.3 | golden set на фикстурах и малый набор запросов | накопление реальных запросов |
| `ST-12` | Проверка изображений | 5.2 | только формат, размер, EXIF-strip; ML-детект контента отсутствует | `D-09`: сервис модерации |
| `ST-13` | Промокоды и скидки | — | отсутствуют, поля не создаются | вне программы (P1), ADR «Промо» |
| `ST-14` | Персонализация товара | 2.1 | схема полей есть, публикация и заказ выключены | `D-02` |
| `ST-15` | 2FA | 3.5 | TOTP на `node:crypto` (RFC 6238), резервные коды | при необходимости — проверенный модуль по решению владельца |
| `ST-16` | Регионы и адреса РФ | 6.2 | город + зона из профиля доставки, без ФИАС/API | `D-04`/`D-09` |
| `ST-17` | Синонимы и транслитерация поиска | 5.1 | словарь в БД, начальный набор + админка | расширение редактором |
| `ST-18` | Аналитика с согласием | 15.3 | минимальный набор событий, только после согласия | отдельный A/B-инструмент |
| `ST-19` | Push и SMS | — | отсутствуют | вне программы (P2) |
| `ST-20` | Валюта | — | только RUB (`currency` в схемах сохраняется) | вне программы (`NA-04`) |

### 3.3 Как оформлять заглушку в коде

- Порт в `domain`/`application` (`abstract class` или интерфейс) + две реализации в `infrastructure`: `fake-*.ts` и `*-provider.ts` (позже).
- Выбор реализации — через `shared/kernel/config` (никаких `process.env` в модулях) и модуль-провайдер Nest.
- В ответах API, где режим влияет на смысл, отдаётся явный признак (`mode: 'fake'`, `requiresManualProcessing: true`).
- В тестах используется только fake; реальные внешние вызовы запрещены.

---

## 4. Программа: циклы и этапы

Оценка объёма: `(S)` ≤ 1 дня агентской работы, `(M)` 2–3 дня, `(L)` 4+ дня (такой этап при выполнении дробится на подшаги внутри отчёта). В каждом этапе: ссылка на карту, данные, API, web, тесты, документация, приёмка, зависимые решения.

### 4.1 Цикл A — завершение «Кабинетов v1»

**Карта:** §1.2 `ACC-*`, §2.11 `STF-*`, §2.16 `NTF-02`, §4.9, §7.4 `SOC-07`.
**План-источник:** [`product/cabinets-v1-plan.md`](cabinets-v1-plan.md) — этапы 2–8, пере-планирование не требуется.
**Порядок:** 2 (адреса) → 3 (подборки покупателя) → 8 (ответ бренда на отзыв) → 4 (уведомления in-app) → 5 (аналитика магазина) → 6 (массовые операции, копирование, сроки) → 7 (отложенная публикация).
**Почему такой порядок:** адреса нужны этапу 6.2, ответ на отзыв — этапам 8.2/11.2, уведомления in-app — этапу 12.1, аналитика — этапу 9.6.
**Приёмка цикла:** `npm run check:all` зелёный; отчёты `DOC/history/dev_stages/cabinets-v1-stage2..8.md`; статусы в плане обновлены; перечисленные зависимости отмечены в отчётах.

### 4.2 Цикл 0 — основания

**Карта:** §0 (сквозные правила), §1.8 (`SYS-06`), §2.14 (`ADF-13`), §2.16 (`NTF-*`), §5.17 (матрица уведомлений), §12.1–§12.2.

#### 4.2.1 Этап 0.1 — План программы и ADR (S)

- **Карта:** §12.1–§12.3, §0.
- **Артефакты:** этот файл; ADR-0006 «Таксономия и атрибуты», ADR-0007 «Платёж, комиссия, леджер», ADR-0008 «Допуск бренда, роли команды, KYC-порт», ADR-0010 «Уведомления и outbox», ADR-0011 «T&S: решения и аудит» (черновики со статусом «принято, уточняется»); обновление `DOC/README.md` (план как нормативный план цикла) и `DOC/ROADMAP.md` (программа циклов после «Кабинетов v1»).
- **Тесты:** нет (документация).
- **Приёмка:** все ссылки в добавленных документах разрешаются; `docs/README.md` перечисляет план; в ADR есть «Контекст → Решение → Последствия».

#### 4.2.2 Этап 0.2 — Открытые решения и карта переменных окружения (S)

- **Карта:** раздел «Открытые [Решение]» (`R-01…R-23`), §5.15, §5.12, §6.4.
- **Артефакты:** `DOC/decisions/0009-marketplace-legal-and-money-model.md` — **статус «черновик; ждёт юристов и владельца»**; таблица `D-01…D-20` из раздела 2 этого плана с дефолтами; карта новых переменных (`PAYMENTS_*`, `MAIL_*`, `PAYOUTS_*`, `KYC_*`, `MFA_*`, `TAX_*`, `NOTIFICATION_*`, `LOGISTICS_*`, `TRUST_*`) в `DOC/DEPLOYMENT.md`.
- **Приёмка:** ни одна новая переменная не появляется в коде без строки в `DEPLOYMENT.md`; все `D-*` отмечены как НЕ РЕШЕНЫ, ни один пункт не «додуман» исполнителем.

#### 4.2.3 Этап 0.3 — Флаги, системный баннер, статус сервиса, maintenance (M)

- **Карта:** §1.0 (системный баннер), §1.8 (`SYS-06`), §2.14 (`ADF-13`), §8.4 (предпросмотр как покупатель — позже).
- **Данные** (`platform.prisma`): `FeatureFlag` (ключ, включён, область, версия, комментарий), `SystemBanner` (текст, уровень, период), `MaintenanceWindow` (начало, конец, сообщение).
- **API:** `GET /api/system/status` → `{ flags, banner, maintenance, serverTime }`; админ `GET/PATCH /api/admin/system/flags`, `PUT/DELETE /api/admin/system/banner`, `POST /api/admin/system/maintenance`. Ошибки: `FLAG_NOT_FOUND`, `VALIDATION_ERROR`; в режиме обслуживания изменяющие запросы → `503 MAINTENANCE_ACTIVE` (кроме staff и health).
- **Web:** `WEB/app/SystemFlagsProvider.tsx`, `ui/SystemBanner.tsx`, страница `/maintenance` (`SYS-06`); флаги скрывают неготовые блоки витрины.
- **Jobs:** воркер включения/выключения maintenance по расписанию (`PLATFORM_WORKER_ENABLED`).
- **Тесты:** unit на резолвер флагов; e2e на `503` и на скрытие витринного блока флагом.
- **Доки:** `DOC/API.md`, `DOC/ARCHITECTURE.md` (раздел «Флаги и системные поверхности»).
- **Приёмка:** администратор может включить баннер и обслуживание без деплоя; состояние видно в `/api/system/status`.

#### 4.2.4 Этап 0.4 — Транзакционные коммуникации: порт e-mail, outbox, шаблоны (L)

- **Карта:** §5.17 (матрица уведомлений, правила), `NTF-01`, `NTF-07`, §5.17 «каждое уведомление ведёт на страницу действия».
- **Данные** (новая схема `notifications`, добавить в `base.prisma`): `NotificationTemplate` (код, канал, версия, тема, тело, переменные, активна), `NotificationOutbox` (идемпотентный ключ, шаблон, получатель, данные, статус `PENDING|SENT|FAILED`, попытки, `nextAttemptAt`), `NotificationPreference` (пользователь, тип, канал, включено), `NotificationLog` (факт отправки).
- **Порты:** `MailSender` (реализация `FileMailSender` — `ST-01`), `NotificationSender` в `application`.
- **API:** `GET/PATCH /api/me/notifications/preferences`; шаблоны — админ-раздел позже (12.3/`ADM-32`).
- **Jobs:** `NotificationOutboxWorker` (ретраи, экспоненциальная задержка, лимит), флаг `NOTIFICATION_WORKER_ENABLED`; в тестах выключен.
- **Тесты:** unit на рендер переменных и идемпотентность (повторная постановка не дублирует письмо); e2e: регистрация → письмо в outbox → файл `.mail/*.eml`; проверка deep-link в шаблоне.
- **Доки:** `DOC/ARCHITECTURE.md`, `DOC/DEPLOYMENT.md` (`MAIL_*`, `NOTIFICATION_*`), ADR-0010.
- **Приёмка:** ни один модуль не отправляет письма напрямую; транзакционные типы нельзя отключить в настройках; маркетинговые типы без согласия не ставятся в outbox.
- **Решения/заглушки:** `D-09` → `ST-01`.

### 4.3 Цикл 1 — таксономия и атрибуты

**Карта:** §2.2 (`CAT-02`, `CAT-03`), §1.1 (`PUB-02/03/04`), §8.1 (`ADM-29`), §4.4 (атрибуты товара), §10.4 (`S-M01`).
**Решения:** `D-06` (6 категорий) — не блокирует механизм; `D-04` (ограничения категорий) — словарь пуст.

#### 4.3.1 Этап 1.1 — Схема таксономии и миграция категорий (L)

- **Карта:** §2.2, §8.1, §9 (URL категорий).
- **Данные** (`catalog.prisma`): `AttributeDefinition` (код, название, тип `SELECT|MULTISELECT|NUMBER|TEXT|BOOL|DIMENSIONS`, `isRequired`, `isFilterable`, `unit`, область действия: категория или поддерево, порядок), `AttributeOption` (значение, синонимы, порядок), `ProductAttribute` (productId, definitionId, `valueText`, `valueNumber`, `optionId`, уникальность на пару); `Category` + `isActive`, `seoTitle`, `seoDescription`, `heroText`.
- **Инварианты:** CHECK на согласованность типа значения и заполненного поля; `uniq(productId, definitionId)`; индекс `(definitionId, optionId)` для фасетов.
- **Миграция:** `--create-only` плюс CHECK-ограничения и частичный уникальный индекс вручную; сид определений — скрипт `seed:taxonomy` (id категорий создаёт `seed:categories`, миграция выполнилась бы раньше сида); дерево уже шесть корней карты, перенос по `D-06` — отдельный обратимый шаг (черновик — [`catalog-taxonomy.md`](catalog-taxonomy.md)).
- **Приёмка:** `migrate:deploy`, `prisma:validate`, `seed:categories`, `search:rebuild` — зелёные; демо-товары получают категорию и обязательные атрибуты.
- **Доки:** `DOC/DATA-MODEL.md` (модели и инварианты).

#### 4.3.2 Этап 1.2 — API таксономии и валидация атрибутов (M)

- **Карта:** §2.2 (`CAT-02`), §8.1 (`ADM-29`), §2.11 (`STF-11`).
- **API:** `GET /api/taxonomy` (дерево, определения, значения, счётчики); админ `GET/POST/PATCH/DELETE /api/admin/attributes`, `…/attributes/:id/options`; валидация в `POST/PATCH /api/seller/products`.
- **Ошибки:** `ATTRIBUTE_REQUIRED`, `ATTRIBUTE_VALUE_INVALID`, `ATTRIBUTE_DEFINITION_NOT_FOUND`, `ATTRIBUTE_IN_USE` (удаление используемого определения), `CATEGORY_CYCLE` (перенос поддерева — уже есть).
- **Слои:** `catalog/domain` — value object `ProductAttributes` (валидация по схеме, без Nest/Prisma); `catalog/application` — порт `TaxonomyRepository`.
- **Тесты:** unit на все типы атрибутов и на обязательность; e2e на создание товара без обязательного атрибута и на админ-CRUD (включая запрет удаления используемого).
- **Приёмка:** нельзя опубликовать товар без обязательных атрибутов категории; админ меняет словарь без деплоя.

#### 4.3.3 Этап 1.3 — Проекция поиска и фильтры из атрибутов (M)

- **Карта:** §2.2 (`CAT-03`), §5.2 (поиск), §12.2 (discovery).
- **Данные** (`search.prisma`): `ProductSearchDoc` + `attributes Json`, `attributeFacets` (нормализованные пары для фильтров); `SearchCategory` + активность/позиция.
- **Механика:** `SearchProjection.apply` пишет атрибуты; `npm run search:rebuild` пересобирает; при недоступной проекции — фолбэк чтения из `catalog` (уже существует).
- **API:** `GET /api/products?attr[<код>]=<значение>` (мультизначения через запятую), валидация по определениям, неизвестный код — `422 VALIDATION_ERROR`.
- **Тесты:** integration на фильтр по `SELECT`, `MULTISELECT`, числовому диапазону; регресс keyset-курсора и сортировок.
- **Приёмка:** фильтр из админки появляется на витрине без изменений кода.

#### 4.3.4 Этап 1.4 — Web: админка таксономии, редактор товара, характеристики PDP (M)

- **Карта:** §1.1 (`PUB-06`), §2.3 (`PDP-09`), `ADM-29`, `STU-08`.
- **Web:** `WEB/features/admin/TaxonomyPage.tsx` (дерево, определения, словари, порядок), шаг «категория → обязательные атрибуты» в `features/seller/ProductEditor`, блок `PDP-09` на карточке товара (габариты, вес, размерная сетка — по наличию определения).
- **Тесты:** vitest + Testing Library: обязательность полей, блокировка публикации, рендер характеристик и единиц измерения (`см`, `кг`, `см/мм`).
- **Доки:** `DOC/API.md`, `apps/web/README.md`.
- **Приёмка:** бренд видит, чего не хватает до публикации; покупатель видит структурированные характеристики, а не абзац текста.
- **Реализовано (2026-12-27):** `features/admin/TaxonomyPage.tsx` (+ вкладка «Характеристики»), `features/taxonomy/{applicable,draft,queries}.ts`, `features/seller/ProductAttributesFields.tsx`, секция `PDP-09` в `features/product/ProductPage.tsx`, `attributes[]` в `GET /api/shops/:shopSlug/products/:slug`, витринные поля в `/admin/categories`. Отчёт — [`product-map-stage1.4.md`](../history/dev_stages/product-map-stage1.4.md).

### 4.4 Цикл 2 — листинг: наличие, автопроверки, модерация

**Карта:** §4.4 (товары, варианты, остатки, сроки), §5.2 (жизненный цикл листинга), §2.3 (`PDP-05`), §2.11 (`STF-11…STF-24`), §2.13 (`TS-02/03`), §8.1 (`ADM-06/07`).
**Решения:** `D-02` (персонализация — схема без публикации), `D-04` (ограничения категорий — пустой словарь).

#### 4.4.1 Этап 2.1 — Режимы наличия и сроки (L)

- **Карта:** §4.4, §5.2, `PDP-05`, `STF-13`, `STU-10`.
- **Данные** (`catalog.prisma`): `Product.availabilityMode` (`IN_STOCK|MADE_TO_ORDER|PREORDER|ONE_OF_A_KIND|LIMITED_EDITION`), `productionDaysMin/Max`, `preorderShipDate`, `editionSize`, `editionNumber`, `personalizationFields Json` (схема, без публикации — `ST-14`).
- **Инварианты (CHECK):** `MADE_TO_ORDER` требует `productionDaysMin/Max`; `PREORDER` требует `preorderShipDate` в будущем; `editionNumber` не больше `editionSize`; `ONE_OF_A_KIND` — суммарный остаток ≤ 1; `IN_STOCK` без `productionDays*`.
- **Домен:** `AvailabilityPolicy` — «можно ли купить сейчас», «дата отправки», «остаток», «ёмкость» (P1-поле), учёт отпуска бренда.
- **API:** seller `POST/PATCH` принимают новые поля; публичные `GET /api/products*` и карточка отдают режим, сроки, тираж, статус «временно не принимает».
- **Тесты:** unit на политику для всех 5 режимов; e2e: `ONE_OF_A_KIND` с `qty > 1` → `422 INVALID_QTY`; `PREORDER` до даты — покупка разрешена; `MADE_TO_ORDER` без сроков → `422 AVAILABILITY_INCOMPLETE`.
- **Приёмка:** витрина объясняет срок до покупки; данные готовы к расчёту даты доставки (этап 4.3).
- **Реализовано (2026-12-27):** миграция `availability_modes` (enum + CHECK + бэкфилл), `catalog/domain/availability.ts` (+ spec), поля режима в seller-API и сводка `availability` в публичной карточке (подпись, бейдж, дата отправки, остаток, тираж), правила покупки (`ONE_OF_A_KIND` — 1 шт. в корзине и checkout), секция «Наличие и сроки» в `ProductForm`/`ProductEditForm`, бейдж режима в плитке, e2e `product-availability.e2e-spec.ts`. `personalizationFields` не добавлялись: потребителя нет до решения `D-02` (этап персонализации). Отчёт — [`product-map-stage2.1.md`](../history/dev_stages/product-map-stage2.1.md).

#### 4.4.2 Этап 2.2 — Автопроверки и полнота карточки (M)

- **Карта:** `TS-02`, `AI-B03`, `STF-17`, §5.2.
- **Домен:** `ListingQualityChecker` — правила: обязательные атрибуты категории, ≥3 фото и минимальное разрешение, длина описания, запрещённые слова (словарь в БД), подозрительная цена (ниже/выше медианы категории), дубликаты фото по хешу. Результат: `qualityScore` 0–100 + список замечаний с полями.
- **API:** `POST /api/seller/products/:id/submit` → `AUTO_REVIEW`; ответ `{ reviewState, qualityScore, issues[] }`; повторная подача.
- **Правило:** существенная правка опубликованного товара (категория, материалы, фото, название) запускает автопроверку, но текущая версия остаётся опубликованной до решения (карта §5.2).
- **Тесты:** unit на каждое правило; e2e «опубликован → правка → повторная проверка» и «score < порога → `CHANGES_REQUESTED`».
- **Заглушки:** ML-проверка фото отсутствует (`ST-12`).
- **Реализовано (2026-12-28):** миграция `listing_quality_reviews` (enum `ProductReviewState`, поля проверки с CHECK, словарь `catalog.BannedWord` с базовым набором), `catalog/domain/listing-quality.ts` (`checkListingQuality`: обязательные характеристики, ≥ 3 фото, сторона файла `media` от 800 px, описание от 80 символов, запрещённые слова, подозрительная цена по медиане категории, дубликаты по хешу/ссылке; штрафы 0–100, порог 60), `ProductReviewService` и `POST /api/seller/products/:id/submit` (`{ reviewState, qualityScore, issues[] }`), автопроверка после существенной правки опубликованного товара (статус не меняется), `MediaService.getImageFacts` для размеров и sha256 файла, unit `listing-quality.spec.ts` (16 тестов) и e2e `product-quality.e2e-spec.ts` (6 тестов). Web-экрана «Требует исправлений» и админки словаря нет — они в этапе 2.3. Отчёт — [`product-map-stage2.2.md`](../history/dev_stages/product-map-stage2.2.md).

#### 4.4.3 Этап 2.3 — Очередь ручной модерации и причины по полям (L)

- **Карта:** `TS-03`, `ADM-06/07`, `STF-36` (аппеляции — этап 10.2), §5.2.
- **Данные:** `Product.reviewState` (`NONE|PENDING|IN_REVIEW|CHANGES_REQUESTED`), `submittedAt`, `reviewDeadlineAt`; `ProductModerationEvent` + `decisionCode`, `fieldReasons Json`, `scope`, `policyVersion`.
- **API:** `GET /api/admin/moderation/products?risk=&age=&shopId=&state=`; `POST …/:id/take|approve|request-changes|hide|escalate`; причины — из словаря (`422 MODERATION_REASON_REQUIRED`), недопустимый переход — `412 INVALID_STATUS_TRANSITION`.
- **Правило очереди:** первые 10 товаров нового бренда — обязательная ручная проверка; далее риск-категории (украшения с драгметаллами, детские товары, свечи и электрика, коллекционное с заявленной редкостью).
- **Web:** `WEB/features/admin/ModerationQueuePage.tsx`, карточка с фото, атрибутами и причинами по полям; `features/seller` — экран «Требует исправлений» со ссылками на поля.
- **Тесты:** e2e очереди (порядок по возрасту/риску, лимит 10 первых товаров), повторная подача после исправлений, скрытие модерацией с уведомлением.
- **Заглушки:** предскоринг риска (`AI-A02`) — простая эвристика в конфиге.
- **Реализовано (2026-12-28):** миграция `moderation_queue` (`PENDING`/`IN_REVIEW` в enum, `Product.reviewDeadlineAt` с CHECK и индексом очереди, `decisionCode`/`fieldReasons`/`scope`/`policyVersion` в `ProductModerationEvent`, словарь `catalog.ModerationReason`, шаблоны писем `moderation.changes_requested`/`moderation.hidden`), домен `moderation-queue.ts` (правило очереди: риск-категории из `MODERATION_RISK_CATEGORY_SLUGS` + `MODERATION_NEW_SHOP_LIMIT`, машина состояний, причины по словарю, мягкий гейт публикации), `GET /api/admin/moderation/products` (+ `reasons`) и `POST …/:id/take|approve|request-changes|hide|escalate`, письма бренду через outbox, `ProductReviewService` ставит `PENDING` по риску, экраны `/admin/moderation/products[/:id]` и `/seller/changes`, unit `moderation-queue.spec.ts` и e2e `product-moderation-queue.e2e-spec.ts`. Админки словаря причин нет, эскалация — только событие (аудит T&S — этап 10.5). Отчёт — [`product-map-stage2.3.md`](../history/dev_stages/product-map-stage2.3.md).

#### 4.4.4 Этап 2.4 — Варианты до трёх осей и фото по варианту (M)

- **Карта:** §4.4, `STF-12`, `PDP-03`, `STU-08`.
- **Данные:** `ProductVariant.axisValues Json` (до 3 осей), `sku` уникален в бренде, `imageMediaId`; `ProductImage.variantId?`
- **API:** полная замена `variants` (уже есть) + валидация комбинаций: конфликт → `422 VARIANT_CONFLICT`; цена/остаток/срок — по варианту.
- **Web:** редактор вариантов (матрица осей, генерация комбинаций, SKU), PDP переключает галерею/цену/срок при выборе.
- **Тесты:** unit на генератор комбинаций и валидацию; web-тест «недоступная комбинация неактивна с причиной».
- **Приёмка:** недоступные комбинации не продаются и объяснены.
- **Реализовано (2026-12-28):** миграция `variant_axes` (`ProductVariant.shopId` с бэкфиллом, `axisValues Json` с CHECK `ProductVariant_axis_values_chk`, `sku` с `@@unique([shopId, sku])`, `imageMediaId`, частичный уникальный индекс `ProductVariant_axes_active_uq`), домен `variant-axes.ts` (≤ 3 осей, один набор осей, уникальные комбинации, SKU, фото из галереи), `422 VARIANT_CONFLICT`/`409 VARIANT_SKU_TAKEN`/`422 VARIANT_IMAGE_INVALID`, `axisValues`/`sku`/`imageMediaId` в seller-API и `axisValues`/`sku`/`imageUrl` в публичной карточке, `VariantAxesEditor` + матрица комбинаций в `ProductForm`/`ProductEditForm`, выбор осей и переключение галереи/цены/срока на PDP; unit `variant-axes.spec.ts`, e2e `product-variants.e2e-spec.ts`, web-тесты `variantSelection`/`variantAxes`/PDP/форм. Отчёт — [`product-map-stage2.4.md`](../history/dev_stages/product-map-stage2.4.md).

#### 4.4.5 Этап 2.5 — Архив, удаление, страница «Продано» (S)

- **Карта:** §5.2, `PDP-26`, `SYS-02`, `PUB-30` (P1-упрощение).
- **Правило:** удаление только для черновиков; товар с заказами архивируется (`409 PRODUCT_HAS_ORDERS`); единственный экземпляр после продажи → архив + публичная страница «Продано» с похожими.
- **API:** `POST /api/seller/products/:id/archive|restore` (есть) + запрет delete для товаров с заказами.
- **Web:** состояние `SYS-02` (410) и `/archive/{slug}-{id}`.
- **Тесты:** e2e на запрет удаления и на 410 для скрытого товара; регресс ссылок из корзины и избранного.
- **Реализовано (2026-12-28):** миграций нет (схема не менялась); `DomainError.gone` (410) и домен `product-lifecycle.ts` (`isArchiveVisible`, `archivePath`, `describeProductGone`, `isProductSold`, `isSoldOutOneOfAKind`); kernel-порт `ProductOrdersPort` + `OrdersPortsModule` (`@Global()`), `OrderRepository.hasOrdersForProduct`; `DELETE /api/seller/products/:id` (только `DRAFT`, `412 INVALID_STATUS_TRANSITION` для опубликованного и архивного, `409 PRODUCT_HAS_ORDERS` для черновика с заказами, после коммита — `SearchProjection.remove` и `MediaService.detachProductMedia`); автоархив проданного `ONE_OF_A_KIND` в `CatalogService.commit` (та же транзакция, что и списание остатка); `410 PRODUCT_GONE` в `GET /api/shops/:shopSlug/products/:slug` (`details`: `productId`, `reason`, `archiveUrl?`, `shop`), `GET /api/archive/:id` (`sold`, `archivePath`, бренд только активный и не скрытый); web — `ProductUnavailable` (`SYS-02`), `ArchivePage` на `/archive/:slugAndId` (`parseArchiveId`), кнопка «Удалить» с подтверждением у черновика в кабинете; unit `product-lifecycle.spec.ts`/`product-orders.service.spec.ts` (+ тесты сервисов), e2e `product-archive.e2e-spec.ts` (7 тестов), обновлены ожидания 410 в `catalog`/`media`/`product-moderation`; web-тесты `ArchivePage`, `archiveId`, PDP (410), `SellerProducts` (удаление). Отчёт — [`product-map-stage2.5.md`](../history/dev_stages/product-map-stage2.5.md).

### 4.5 Цикл 3 — бренд: заявка → go-live → команда → отпуск

**Карта:** §4.1 (заявка и критерии), §4.2 (онбординг), §5.1 (жизненный цикл бренда), §2.11 (`STF-01…STF-10`, `STF-53`, `STF-59`), §8.1 (`ADM-02/03/05`), §4.10 (роли команды), `AUTH-07`.
**Решения:** `D-09` (KYC-провайдер), `D-16` (обязательность 2FA), `D-19` (реквизиты).

#### 4.5.1 Этап 3.1 — Заявка бренда v2 и машина состояний (L)

- **Карта:** §4.1 (полный состав заявки и критерии), §5.1, `PUB-25/26`, `STF-01/02`.
- **Данные** (`shops.prisma`): `BrandApplication` + блоки (контакт, бренд, юрданные, категории и ценовой диапазон, портфолио 5–15 работ с медиа, авторство и права, производство и ёмкость, логистика, политики, согласия), `draftPayload Json` (автосохранение), `stage`, `submittedAt`, `decisionAt`, `reapplyAfter`, `waitlistReason`; `ApplicationMessage[]` (переписка и запросы уточнений).
- **Машина:** `DRAFT → SUBMITTED → IN_REVIEW ↔ CHANGES_REQUESTED → APPROVED|REJECTED|WAITLISTED|WITHDRAWN`; повторная подача после отказа — по `reapplyAfter` (по умолчанию 90 дней).
- **API:** `GET/PUT /api/shops/me/application/draft`, `POST …/submit`, `POST …/withdraw`, `POST …/messages`; публичный статус по токену письма `GET /api/applications/:token` (`PUB-26` без входа).
- **Ошибки:** `APPLICATION_INCOMPLETE`, `APPLICATION_ALREADY_SUBMITTED`, `REAPPLY_TOO_EARLY`, `APPLICATION_TOKEN_INVALID`.
- **Тесты:** unit на все переходы и на расчёт `reapplyAfter`; e2e на автосохранение черновика, на запрос уточнений и на раннюю повторную подачу.
- **Приёмка:** заявитель без аккаунта видит статус и переписку по ссылке из письма.
- **Реализовано (2026-12-28):** миграции `brand_application_v2` (`ApplicationStage`, `draftPayload`/`submittedPayload`, `brandName`/`contactEmail`/`categoryIds`/`priceFromMinor`/`priceToMinor`, `publicTokenHash`, `submittedAt`/`decisionAt`/`reapplyAfter`/`waitlistReason`, `ApplicationMessage`, частичный уникальный индекс активной заявки, CHECK стадий/денег/JSON, шаблон `application.submitted`) и `shop_status_waitlisted` (`ShopStatus.WAITLISTED`); домен `application-stage.ts` (машина, `computeReapplyAfter`, `assertCanReapply`, `shopStatusForStage`); `BrandApplicationService` + `PUT /api/shops/me/application/draft`, `POST …/submit`, `…/withdraw`, `…/messages`, публичный `GET /api/applications/:token`; решения куратора (`APPROVE/REQUEST_CHANGES/REJECT/WAITLIST`, `reapplyAfterDays`) двигают стадию заявки и пишут сообщение в переписку; письмо со ссылкой `/for-brands/application/{token}` через outbox, портфолио — `MediaUsage` с `ownerType = 'APPLICATION'`; web — мастер из 10 шагов с автосохранением, статус с перепиской и отзывом, публичная страница статуса, блоки заявки v2 в админке; unit `application-stage.spec.ts`/`brand-application.service.spec.ts`, e2e `brand-application.e2e-spec.ts` (8 тестов), обновлён `brand-approval.e2e-spec.ts`; web-тесты `BrandApplicationForm`, `ApplicationStatus`, `PublicApplicationPage`. Отчёт — [`product-map-stage3.1.md`](../history/dev_stages/product-map-stage3.1.md).

#### 4.5.2 Этап 3.2 — Очередь заявок, чек-лист, Brand 360 (M)

- **Карта:** `ADM-02/03`, `ADM-05`, §4.1 (критерии), `ADF-02` (шаблоны решений).
- **API:** `GET /api/admin/applications?stage=&risk=&curator=`, `POST …/:id/assign|decision` с чек-листом (идентичность, авторство, права на изображения, качество, целостность ассортимента, способность исполнять); `GET /api/admin/brands/:id` (Brand 360: профиль, заявка, товары, заказы, финансы, здоровье, решения, команда — агрегат через порты).
- **Web:** `features/admin/ApplicationQueuePage.tsx`, `Brand360Page.tsx` с внутренними заметками (видимы только staff).
- **Тесты:** e2e «отказ → публичное сообщение по шаблону → письмо в outbox», «одобрение → создаётся онбординг-чеклист».
- **Приёмка:** решение всегда имеет внутреннюю причину; публичное сообщение обязательно для отказа и запроса уточнений.
- **Реализовано (2026-12-28):** миграция `application_queue_review` (`BrandApplication.curatorUserId`, `ShopModerationEvent.reasonCode/checklist`, словарь `ApplicationReason` с сидом, `BrandNote`, `OnboardingChecklist`, шаблон `application.decision`, CHECK-инварианты); домен `application-checklist.ts` (8 критериев, `CHECKLIST_INCOMPLETE`/`CHECKLIST_BLOCKED`), `application-risk.ts` (`RISK_CATEGORY`/`REAPPLY`), `onboarding-checklist.ts` (9 шагов §4.2); kernel-порты `BrandCatalogPort`, `CategoryLookupPort` (глобальный `CatalogPortsModule`) и `BrandOrdersPort` (`OrdersPortsModule`); `ApplicationReviewService` (`GET /api/admin/applications?stage=&risk=&curator=`, `GET …/reasons`, `GET …/:id`, `POST …/:id/assign`, `POST …/:id/decision`), `Brand360Service` (`GET /api/admin/brands/:id`, `POST …/notes`); `ShopModerationService.decide` пишет причину и чек-лист в событие, создаёт онбординг-чек-лист на `APPROVE` и ставит письмо `application.decision` в outbox; web — `ApplicationQueuePage` (`/admin/applications`), `BrandReviewPage` (`/admin/applications/:id`), `Brand360Page` (`/admin/brands/:id`), заметки staff, шаблоны сообщений; unit `application-checklist.spec.ts`/`application-risk.spec.ts`/`onboarding-checklist.spec.ts`, e2e `brand-application-queue.e2e-spec.ts` (7 тестов), web-тесты `ApplicationQueuePage`/`BrandReviewPage`/`Brand360Page`. Отчёт — [`product-map-stage3.2.md`](../history/dev_stages/product-map-stage3.2.md).

#### 4.5.3 Этап 3.3 — Онбординг, KYC-порт, договор, go-live (L)

- **Карта:** §4.2 (чек-лист из 9 шагов), `STF-03…06`, `STU-02/03`, `STU-33`.
- **Данные** (новая схема `onboarding` или `shops`): `OnboardingChecklist` (шаги, прогресс, блокеры), `SellerAgreement` (версия, дата, принявший), `VerificationCase` (статус, документы, провайдер-ссылка).
- **Порты:** `VerificationProvider` (+ `FakeVerificationProvider` — `ST-03`), `AgreementRepository`.
- **API:** `GET /api/studio/onboarding`, `POST /api/studio/documents/:version/accept`, `POST /api/studio/verification/start|refresh`, `POST /api/studio/go-live`.
- **Правило:** без принятого договора и пройденной верификации `go-live` → `409 ONBOARDING_INCOMPLETE` с перечнем незакрытых шагов; без реквизитов выплат — выплаты недоступны (этап 9.3).
- **Web:** `STU-02` чек-лист с прогрессом и кнопкой «Отправить на запуск»; `STU-03` экран верификации; `STU-33` документы.
- **Тесты:** e2e «go-live без KYC → 409», «принятие новой версии договора снимает требование», «fake-KYC → статус VERIFIED».
- **Заглушки:** `ST-03` (KYC), `D-09`.
- **Реализовано (2026-12-28):** миграция `onboarding_kyc_agreement` (`shops.AgreementDocument` с сидом версии `v1` — проект до юридического утверждения, `shops.SellerAgreement`, `shops.VerificationCase`, `OnboardingChecklist.goLiveRequestedAt`, CHECK-инварианты); домен `onboarding-progress.ts` (9 шагов из фактов бренда, прогресс, блокеры, `409 ONBOARDING_INCOMPLETE`), `agreement.entity/repository`, `verification.entity/repository`, порт `VerificationProvider` + `FakeVerificationProvider` (`ST-03`, `VERIFICATION_PROVIDER=fake`, `VERIFICATION_FAKE_MODE=auto|manual`, в проде fake не стартует); `OnboardingService` + `StudioController` (`GET /api/studio/onboarding`, `POST /api/studio/documents/:version/accept`, `POST /api/studio/verification/start|refresh`, `POST /api/studio/go-live`); web — `OnboardingPage` (`/seller/onboarding`, `STU-02`), `VerificationPage` (`/seller/verification`, `STU-03`), `DocumentsPage` (`/seller/documents`, `STU-33`), сводка прогресса на `/seller`; unit `onboarding-progress.spec.ts`, e2e `studio-onboarding.e2e-spec.ts` (8 тестов) и `studio-verification-manual.e2e-spec.ts` (4 теста), web-тесты `OnboardingPage`/`VerificationPage`/`DocumentsPage`. Отчёт — [`product-map-stage3.3.md`](../history/dev_stages/product-map-stage3.3.md).

#### 4.5.4 Этап 3.4 — Команда бренда и права (L)

- **Карта:** §4.10 (матрица прав), `STF-53`, `STU-29`, `AUTH-07`, §8.3 (аналогично для staff).
- **Данные** (`identity.prisma`): `AccountRole` со `scope shopId` и ролями `SHOP_OWNER|SHOP_ADMIN|SHOP_CATALOG|SHOP_ORDERS|SHOP_FINANCE|SHOP_VIEWER`; `ShopInvitation` (токен-хеш, роль, срок, статус, пригласивший).
- **API:** `GET/POST/PATCH/DELETE /api/studio/team`, `POST /api/auth/invitations/:token/accept`, `POST /api/auth/invitations/:token/decline`.
- **Правила:** владелец один и не удаляется; реквизиты меняет только владелец (этап 9.6); приглашение живёт 7 дней; повторное приглашение обновляет срок.
- **Ошибки:** `INVITATION_INVALID`, `INVITATION_EXPIRED`, `CANNOT_REMOVE_OWNER`, `ROLE_REQUIRED` (нет права на действие), `TEAM_LIMIT_REACHED`.
- **Тесты:** unit на permission-matrix (все пары роль × действие); e2e приглашение существующим аккаунтом и регистрация по приглашению.
- **Приёмка:** P0-объём — владелец + до 2 менеджеров; полная матрица 6 ролей работает на API, UI скрывает недоступное.
- **Реализовано (2026-12-28):** миграция `team_roles_invitations` (`shops.ShopRole`, `shops.InvitationStatus`, `shops.ShopMember` с `@@id([shopId, accountId])`, `shops.ShopInvitation` с `tokenHash @unique`, CHECK `role <> 'SHOP_OWNER'`, `expiresAt > createdAt`, частичный уникальный индекс `ShopInvitation_pending_uq`, шаблон письма `team.invitation`); домен `shop-permissions.ts` (матрица «роль × действие» PRODUCT_MAP §4.10, `assertShopAccess` → `403 ROLE_REQUIRED`), `shop-team.ts` (срок 7 дней, лимит P0 = 2 участника, `CANNOT_REMOVE_OWNER`); kernel-порт `ShopAccessResolver` + `ShopPermissionGuard` (`@ShopPermission`) с глобальным `ShopsPortsModule`, `ShopsService.getMyShop` находит бренд и участнику; `TeamService` + `StudioTeamController` (`GET/POST/PATCH/DELETE /api/studio/team`, `GET /api/studio/access`), `InvitationsController` (`GET /api/auth/invitations/:token`, `POST …/accept|decline`), `AuthService.registerAccount`/`findAccountByEmail`; web — `TeamPage` (`/seller/team`), `InvitationPage` (`/invite/:token`), скрытие разделов `SellerNav` по правам; unit `shop-permissions.spec.ts` (59 тестов) и `shop-team.spec.ts`, e2e `studio-team.e2e-spec.ts` (11 тестов), web-тесты `TeamPage`/`InvitationPage`. Отчёт — [`product-map-stage3.4.md`](../history/dev_stages/product-map-stage3.4.md).

#### 4.5.5 Этап 3.5 — 2FA и требования для брендов и staff (M)

- **Карта:** `ACCF-04`, `AUTH-06`, `ACC-19`, §8.2 (требование для владельцев/финансов/staff).
- **Данные:** `identity.Account.totpSecretEnc`, `totpEnabledAt`, `RecoveryCode[]` (хеши), `mfaRequiredAt`; события `MFA_ENABLED|MFA_DISABLED|MFA_FAILED`.
- **Реализация:** TOTP по RFC 6238 на `node:crypto` (`ST-15`), окно ±30 с, резервные коды одноразовые.
- **API:** `POST /api/auth/2fa/setup|verify|disable`, `POST /api/auth/2fa/challenge`; при включённом требовании и отсутствии 2FA критичные маршруты (`/api/studio/payouts`, `/api/admin/*`) → `403 MFA_REQUIRED`.
- **Web:** `ACC-19` и `/2fa` (`AUTH-06`), экран включения с QR-строкой `otpauth://`.
- **Тесты:** unit на векторах RFC 6238 и на одноразовость резервного кода; e2e на вход с 2FA и на `403 MFA_REQUIRED`.
- **Решения:** `D-16` → флаг `MFA_ENFORCED_ROLES` (дефолт из карты).
- **Реализовано (2026-12-28):** миграция `mfa_totp` (`identity.MfaEventType`, `Account.totpSecretEnc/totpEnabledAt/mfaRequiredAt`, `RecoveryCode` с уникальностью `(accountId, codeHash)`, `MfaEvent`, CHECK `Account_mfa_secret_chk` и `RecoveryCode_codeHash_chk`); домен `identity/domain/totp.ts` (RFC 6238 на `node:crypto`, 6 цифр, шаг 30 с, окно ±1, `otpauth://`-ссылка, заглушка `ST-15`), `recovery-code.ts` (10 кодов `XXXXX-XXXXX`, нормализация, sha256-хеш), `mfa-policy.ts` (роли из `MFA_ENFORCED_ROLES`, `MFA_CHALLENGE_TTL`); порты `MfaSecretCipher` + `AesGcmMfaSecretCipher` (AES-256-GCM, `MFA_SECRET_KEY` или вывод из `JWT_ACCESS_SECRET`), `MfaChallengeTokens` + `JoseMfaChallengeTokens` (`purpose = mfa_challenge`; `TokenIssuer.verify` такие токены отклоняет); `MfaService` (`POST /api/auth/2fa/setup|verify|disable`), `MfaChallengeUseCase` (`POST /api/auth/2fa/challenge`), `MfaCodeVerifier` (TOTP → резервный код с атомарным списанием); `login` при включённой 2FA отвечает `{ mfaRequired: true, challengeToken }` без cookie и не двигает `lastLoginAt`; `GET /api/auth/me` отдаёт `mfa: { enabled, required, recoveryCodesLeft, requiredAt }`, `setStaffRoles` ставит `mfaRequiredAt`; kernel-гард `MfaGuard` + `@RequireMfa()` (`403 MFA_REQUIRED`, `details.roles`, роли principal + `request.shopAccess`) помечен на всех 13 `/api/admin/*`-контроллерах, `MFA_ENFORCED_ROLES` в конфиге (дефолт `ADMIN,MODERATOR,EDITOR,SHOP_OWNER,SHOP_FINANCE`, в тестах выключен); `IdentityAccessTokenVerifier` кладёт `mfaEnabled` в principal; `/api/auth/2fa/challenge` делит лимит входа; шаг `TWO_FACTOR` онбординга бренда закрывается 2FA владельца; web — `MfaPage` (`/2fa`, `AUTH-06`), `AccountSecurityPage` (`/account/security`, `ACC-19`), второй шаг `LoginPage`, баннер `AdminLayout` при `403`-требовании; unit `totp.spec.ts`/`recovery-code.spec.ts`/`mfa.service.spec.ts`/`mfa.guard.spec.ts` (+4 файла, 35 тестов), e2e `auth-mfa.e2e-spec.ts` (7 тестов), web-тесты `MfaPage`/`LoginPage`/`AccountSecurityPage`. Отчёт — [`product-map-stage3.5.md`](../history/dev_stages/product-map-stage3.5.md).

#### 4.5.6 Этап 3.6 — Отпуск, приостановка, закрытие (M)

- **Карта:** §5.1, `STF-59`, `BRD-13`, `SYS-10`, `STF-66`, `E-01`, `E-08`.
- **Данные:** `Shop.vacationFrom/To`, `vacationMode` (`HIDE_BUY|EXTEND_LEAD_TIME`), `vacationMessage`, `closedAt`, `closeRequestedAt`; расширение `ShopStatus` значениями `ON_VACATION|RESTRICTED` (отдельной миграцией, карта §5.1).
- **Логика:** открытые заказы не отменяются; SLA принятия сдвигается на конец отпуска; расчётные даты учитывают отпуск; при `SUSPENDED` витрина → `SYS-10`, покупка блокируется.
- **API:** `POST /api/studio/vacation`, `POST /api/studio/close-request`; публичный флаг в `GET /api/shops/:slug` и в карточке товара.
- **Тесты:** unit на сдвиг сроков и SLA; e2e на попытку купить при `HIDE_BUY` (`409 SHOP_ON_VACATION`), на публичное состояние `SYS-10`.
- **Приёмка:** отпуск не ломает открытые заказы и корректно отображается на витрине.
- **Реализовано (2026-12-28):** миграции `shop_status_vacation_restricted` (`ShopStatus.ON_VACATION/RESTRICTED`) и `shop_vacation_close` (`Shop.vacationFrom/To/Mode/Message`, `closeRequestedAt`, `closedAt`, enum `VacationMode`, CHECK `Shop_vacation_range_chk`/`_vacation_mode_chk`/`_vacation_message_chk`/`_on_vacation_chk`/`_closed_at_chk`/`_closed_status_chk`, частичный индекс `Shop_vacation_end_idx`); kernel `shared/kernel/schedule/vacation.ts` (фазы окна, `shiftDateOverVacation`, `vacationExtraDays`, `shiftAcceptanceDeadline`, `ORDER_ACCEPT_SLA_DAYS = 2`); домен `shops/domain/vacation.ts` (`STOREFRONT_STATUSES = ACTIVE|ON_VACATION|RESTRICTED`, `isShopStorefrontVisible`, `describeShopVacation`, `assertVacationPlan` → `422 VACATION_INVALID`, `assertLifecycleAllowed` → `412`, `assertShopAcceptsOrders` → `409 SHOP_ON_VACATION`/`SHOP_CLOSING`, `shopShiftShipDate`/`shopExtraLeadDays`); `VacationService` + `POST /api/studio/vacation` (`BRAND_SPACE` FULL: `set`/`cancel`) и `POST /api/studio/close-request` (`AGREEMENT` FULL, идемпотентно, `openOrders` через `BrandOrdersPort.openOrdersCount`), аудит-события `VACATION_SET`/`VACATION_CANCEL`/`CLOSE_REQUEST`, ленивое завершение истёкшего отпуска в `ShopsService.getMyShop`; `410 SHOP_SUSPENDED` (`SYS-10`) на `GET /api/shops/:slug` и в карточке; `vacation` + `acceptingOrders` в `PublicShop` и карточке товара, `availability.canBuyNow = false` и сдвиг `shipDate` в `HIDE_BUY`, сдвиг `leadTimeDays` позиции заказа, блокировка покупки в корзине и checkout, витрина/каталог/поиск/подписки для `ON_VACATION`; модерация: `SUSPEND`/`RECHECK` из `ON_VACATION`/`RESTRICTED`; web — `VacationPage` (`/seller/vacation`), ссылка «Отпуск» в `SellerNav`, плашки отпуска и `SYS-10` на витрине бренда и в карточке; unit `vacation.spec.ts` (kernel и shops), `vacation.service.spec.ts`, дополнения `availability.spec.ts`/`shops.service.spec.ts`/`shop-moderation.spec.ts`, e2e `shop-vacation.e2e-spec.ts` (5 тестов), обновлён `brand-approval.e2e-spec.ts`; web-тесты `VacationPage`/`ShopPage`/`ProductPage`. Отчёт — [`product-map-stage3.6.md`](../history/dev_stages/product-map-stage3.6.md).

### 4.6 Цикл 4 — витрина и discovery

**Карта:** §1.0 (глобальные элементы), §1.1 (`PUB-01…PUB-16`), §2.1–§2.4, §9 (sitemap и URL), §3.2–§3.3 (путь покупателя и UX-правила), §1.8 (системные страницы).
**Решения:** `D-07` (URL), `D-17` (срок метки редакции), `D-04` (ограничения категорий).

#### 4.6.1 Этап 4.1 — URL-каркас и системные состояния (M)

- **Карта:** §9 (sitemap), §1.8 (`SYS-01…SYS-12`), §1.5 (`AI-01`).
- **Web:** маршруты `/c/:category`, `/c/:category/:sub`, `/p/:slug-:id`, `/p/:slug-:id/similar`, `/b/:brand`, `/b/:brand/terms`, `/tag/:tag`, `/search`, `/new`, `/new-brands`, `/selects`, `/selects/:slug`, `/archive/:slug-:id`, `/about`, `/how-we-curate`, `/ai`, `/for-brands`, `/for-brands/terms`, `/for-brands/apply`, `/for-brands/application/:token`, `/help/*`, `/legal/*`, `/report`, `/report/ip`, `/track`, `/status`, `/maintenance`; 301 со старых (`/catalog`, `/shops/…/products/…`, `/shops/:slug`).
- **Компоненты:** `ui/SystemPage` (403/404/410/429/500/503/offline), `ui/SkipLink`, `ui/CookieConsent` (`NAV-06`, `NAV-09`), `ui/Breadcrumbs` (`NAV-07`).
- **API:** `GET /api/products/:id` для скрытого/архивного отвечает `410 PRODUCT_GONE` (вместо 404 там, где нужна страница «Продано»); `404 CATEGORY_NOT_FOUND` для неизвестной категории.
- **Тесты:** web на редиректы, на состояния загрузки/пусто/ошибки; API e2e на 410.
- **Приёмка:** ни одна ссылка из sitemap не ведёт в 404 без осмысленной страницы; клавиатурная навигация работает на всех системных экранах.
- **Реализовано (2026-12-28):** миграций нет; `CatalogService.getProductById` + `GET /api/products/:id` (ответ и витринные правила те же, что у `/api/shops/:shopSlug/products/:slug`: `410 PRODUCT_GONE`, `410 SHOP_SUSPENDED`, `404 PRODUCT_NOT_FOUND`, `VIEW` пишется не-владельцу; общая сборка карточки вынесена в `buildCard`, ответ контроллера — в `respond`); `404 CATEGORY_NOT_FOUND` в листинге уже был (этап 1.3, e2e `catalog.e2e-spec.ts`); web — `app/paths.ts` (строители адресов, `legacyCatalogTarget`, `categoryPathFromMaterialized`) и `lib/slugId.ts` (`{slug}-{id}`), `app/LegacyRedirects.tsx` (клиентские канонические редиректы `/catalog` и `/shops/:slug`; серверный `301` невозможен — старый адрес товара не содержит id), `CatalogPage` стал листингом раздела (`category`/`tag`/`title`), новые `CategoryPage` (канонический `/c/{root}[/{slug}]`, 404 неизвестной категории), `CategoriesIndexPage`, `TagPage`, `SearchPage`, `SimilarPage`, `BrandTermsPage`, `features/static/SectionPage` + `sections.ts` + `StaticPages` (`/about`, `/how-we-curate`, `/ai`, `/for-brands`, `/for-brands/terms`, `/for-brands/apply`, `/help/*`, `/legal/*`, `/report`, `/report/ip`, `/track`, `/new-brands`), `StatusPage` (`/status`), `ProductPage` на `/p/{slug}-{id}` (карточка по id + канонический редирект slug), `ShopPage` на `/b/{brand}`; компоненты `ui/SystemPage` (коды `403/404/410/429/500/503/offline`, `systemCodeFor`), `features/system/SystemErrorPage`, `ui/SkipLink`, `ui/CookieConsent` (`NAV-06`, `localStorage`), `ui/Breadcrumbs` (`NAV-07`), `ui/OfflineNotice` (`SYS-07`), `ForbiddenPage` (`SYS-03` в `RequireRole`), `NotFoundPage` и `MaintenancePage` переведены на `SystemPage`; все ссылки витрины переведены на helpers (`ProductTile`, витрина бренда, архив, корзина, кабинет, кабинет бренда, админка); unit `catalog.service.spec.ts` (+4 теста), e2e `catalog-card-by-id.e2e-spec.ts` (4 теста), web-тесты `paths`, `slugId`, `LegacyRedirects`, `SystemPage`, `CookieConsent`, `Breadcrumbs`/`SkipLink`, `CategoryPage`, `SearchPage`, `BrandTermsPage`, обновлены `CatalogPage`/`ProductPage`/`ShopPage`/`HomePage` и ожидания ссылок. Отчёт — [`product-map-stage4.1.md`](../history/dev_stages/product-map-stage4.1.md).

#### 4.6.2 Этап 4.2 — Листинги: фильтры, сортировки, чипы, счётчик (L)

- **Карта:** `CAT-01…CAT-07`, `CAT-10…CAT-15`, §3.2 (discovery), `NAV-01` (мега-меню).
- **Данные/проекции:** фасеты в `search` (атрибуты, бренд, город, наличие/режим, срок отправки), `categoryPath`/`categoryTitle` (есть), счётчики по категориям и брендам.
- **API:** `GET /api/listings?category=&sub=&tags=&attr[...]=&brand=&city=&availability=&maxLeadDays=&minPriceMinor=&maxPriceMinor=&sort=&cursor=`; сортировки `recommended|new|price_asc|price_desc|fast_shipping`; `422 INVALID_CURSOR`, `422 VALIDATION_ERROR`.
- **Web:** `ListingPage` — панель фильтров (клавиатура, ARIA, `aria-live` для счётчика), чипы активных фильтров, «N товаров», сохранение позиции при возврате, подгрузка без смены URL; мега-меню (`NAV-01`) из таксономии, пустые подкатегории скрыты.
- **Правила карты:** URL отражает фильтры (`CAT-01`); при нуле результатов — ослабление фильтра и подсказки (`CAT-06`); `noindex` для низкоценных комбинаций (этап 4.7).
- **Тесты:** integration на комбинации фильтров и все сортировки; web-тест синхронизации URL и фильтров.
- **Приёмка:** любая комбинация фильтров воспроизводится по ссылке; «Рекомендуем» объяснимо (ссылка «как формируется»).
- **Реализовано (2026-12-28):** миграций нет; `GET /api/listings` (`CatalogController.listings`, `CatalogService.listListings`) — фильтры `category`/`sub`/`brand`/`city`/`availability`/`maxLeadDays`/`attr[...]`/цена/теги, сортировки `recommended` (продажи, затем свежесть), `new`, `price_asc`, `price_desc`, `fast_shipping` (срок отправки `COALESCE(leadTimeDays, productionDaysMax, 0)`), курсор `v3` для составных ключей, `total` и фасеты (категории, бренды, города, режимы наличия, корзины срока, опции характеристик; каждый фасет — без собственного фильтра); общий набор условий `listingWhere` в `PrismaProductRepository` (`countPublished`, `facetPublished`, `facetBrands`); фасеты считает `catalog` по своим таблицам (проекция `search` — для поиска, этап 5.1); web — `ListingPage` (фильтры и сортировка в query, панель `ListingFilters` на нативных полях формы, чипы активных фильтров, счётчик «N товаров» с `aria-live`, пояснение «Как формируется «Рекомендуем»», подсказки ослабления фильтров при нуле результатов `CAT-06`, подгрузка курсором без смены адреса, сохранение позиции прокрутки в `sessionStorage`), `CatalogPage` — тонкая обёртка, `CategoryPage` передаёт `category`/`sub`, `MegaMenu` (`NAV-01`) из таксономии с скрытием пустых подкатегорий по счётчикам; unit `listing-facets.spec.ts`/`listing-cursor.spec.ts`/`catalog.service.spec.ts`, e2e `listings.e2e-spec.ts` (7 тестов), web-тесты `CatalogPage`/`CategoryPage`/`MegaMenu`/`listing-filters`/`api/catalog`.

#### 4.6.3 Этап 4.3 — Карточка товара (PDP) (L)

- **Карта:** `PDP-01…PDP-10`, `PDP-12`, `PDP-14`, `PDP-16`, `PDP-20`, `PDP-22`, `PDP-25`, `PDP-26`, §3.2 (точки доверия).
- **Состав:** галерея (zoom, видео, alt, ≥3 фото, клавиатура), бренд и продавец (юрлицо), значок «Бренд проверен ARTIMA» с пояснением, цена и пометка налогов (`D-01`), варианты, режим наличия и сроки, **расчётная дата доставки**, стоимость доставки из профиля, условия возврата, характеристики (`PDP-09`), происхождение и производство, метка редакции, «похожие» (до 12), «ещё от бренда», share/OG, жалоба (`PDP-20` → этап 10.1), SEO-разметка `Product/Offer/Brand/Breadcrumb`.
- **API:** расширение `GET /api/products/:id` полями доставки и возврата; `deliveryEstimate` считается портом `logistics` (до этапа 6.2 — константа `ST-16`), учитывает отпуск бренда и режим наличия.
- **Тесты:** unit на расчёт диапазона дат (включая отпуск и `PREORDER`), web на доступность галереи и на отсутствие «ложной срочности», e2e на 410 и на скрытый бренд.
- **Приёмка:** до оплаты видны цена, доставка, сроки, наличие, продавец и условия возврата (сквозное правило 1 карты).
- **Реализовано (2026-12-28):** миграций нет; kernel-порт `shared/kernel/logistics` (`DeliveryEstimator`, `StubDeliveryEstimator` — `ST-16`: обработка 1 день + транзит 3–7 дней, отпуск сдвигает даты), `shipDateRange` в `catalog/domain/availability.ts`, `CatalogService.buildCard` считает `delivery` и берёт `brand` через `shops.BrandPublicService` (`ApplicationRepository.findApproved` + `VerificationCase`: `verified`, `country`, `seller`); `GET /api/products/:id` и алиас отдают `delivery { shippingPriceMinor, pickupAvailable, estimate }`, `returns { policy }`, `brand`, `taxNote` (`catalog/domain/tax-note.ts`, конфиг `PAYMENT_LEGAL_MODEL=brand|operator`, гипотеза `D-01`), `shop.productionInfo`; метка редакции — `GET /api/collections/product/:productId` (`CollectionRepository.findPublishedByProduct`, `EditorialService.getProductLabel`, скрытый товар метку не получает); web — `ProductGallery` (alt «товар — фото N из M», миниатюры, стрелки ←/→, zoom в диалоге с Esc), `ShareButton` (нативное меню или копирование ссылки), `ProductJsonLd` + `seo.ts` (`Product/Offer/Brand/BreadcrumbList`), `product-format.ts`, `queries.ts` («Ещё от бренда» `listProducts({ shop, limit: 5 })`, метка редакции), `ProductPage` — цена с `taxNote`, предупреждение `ONE_OF_A_KIND`, блоки «Доставка» и «Бренд» (юрлицо, страна, значок «Бренд проверен ARTIMA» с пояснением, возврат, производство), «Сообщить о проблеме» → `/report?product=`, «Похожие» до 12; unit `delivery-estimate.spec.ts`/`brand-public.service.spec.ts`/`tax-note.spec.ts`/`catalog.service.spec.ts`/`editorial.service.spec.ts`, e2e `catalog-card-by-id.e2e-spec.ts` (7 тестов) и `collections.e2e-spec.ts` (7 тестов), web-тесты `ProductPage.test.tsx` (26 тестов), `seo.test.ts`, `product-format.test.ts`. Отчёт — [`product-map-stage4.3.md`](../history/dev_stages/product-map-stage4.3.md).

#### 4.6.4 Этап 4.4 — Brand Space и редактор блоков (L)

- **Карта:** `PUB-08…PUB-12`, `BRD-01…BRD-03`, `BRD-06`, `BRD-12`, `BRD-13`, `STU-04/05`, `STF-07/08/10`, §4.3 (правила Brand Space).
- **Данные** (`shops.prisma`): `ShopBlock` (тип `COVER|LOGO|STORY|PROCESS|TEAM|WORKSHOP|MATERIALS|LINKS|LOOKBOOK`, порядок, контент, медиа, `isPublished`), `ShopBlockRevision` (существенные изменения на модерацию), агрегаты отзывов (P1).
- **API:** публичные `GET /api/brands/:slug`, `…/about`, `…/terms`; studio `GET/PUT /api/studio/space`, `POST /api/studio/space/publish`, `GET /api/studio/space/preview`.
- **Правила:** название, лого и юрлицо — на модерацию; остальное публикуется сразу с пост-модерацией; навигация и блок покупки не меняются; контраст текста на обложке проверяется автоматически (`422 CONTRAST_TOO_LOW` — предупреждение, не блокер публикации контента).
- **Web:** `BrandSpacePage` (`PUB-08`), `StudioSpaceEditorPage` (блоки, порядок, preview desktop/mobile).
- **Тесты:** e2e «название/лого → модерация, остальное сразу», публичный `SYS-10` для приостановленного бренда, запрет внешних призывов покупать вне платформы (`BRD-07`).
- **Приёмка:** бренд собирает витрину без разработчика; покупатель видит условия и проверку.
- **Реализовано (2026-12-28):** миграция `shop_space_blocks` (`ShopBlock` — один блок типа на бренд, `position`, `title`/`body`, `mediaIds`, `content`, `isPublished`; `ShopBlockRevision` — правки `NAME|LOGO|LEGAL` со статусом `PENDING|APPROVED|REJECTED`, CHECK и частичный уникальный индекс `ShopBlockRevision_pending_uq`); домен `shops/domain/space.ts` (контраст WCAG 2.x `contrastRatio`, `422 CONTRAST_TOO_LOW` без `acceptContrastWarning`, предупреждения `MISSING_ALT`, запрет внешних призывов `422 EXTERNAL_PURCHASE_CALL`, нормализация блоков); `SpaceService` + `PrismaShopSpaceRepository`; публичные `GET /api/brands/:slug`, `…/about`, `…/terms` (правила видимости как у `/api/shops/:slug`: `410 SHOP_SUSPENDED`, `404 SHOP_NOT_FOUND`); studio `GET/PUT /api/studio/space`, `POST /api/studio/space/publish`, `GET /api/studio/space/preview` (право `BRAND_SPACE`); админ `GET /api/admin/brands/:id/space-revisions` + `POST …/:revisionId/decision` (`APPROVE` применяет название/лого, `REJECT` требует причину); `MediaUsage` бренда включает медиа блоков и логотип из активной правки; web — `BrandSpacePage` (`PUB-08`: обложка с цветами, лого, значок «Бренд проверен ARTIMA», отпуск, блоки, товары), `BrandAboutPage` (`PUB-10`: блоки процесса, команды, мастерской, материалов, лукбука и внешние ссылки с пометкой `BRD-07`), `BrandTermsPage` (`PUB-11`: условия и юрлицо продавца), `BrandBlocks` (общий рендер блоков), `StudioSpaceEditorPage` (`STU-04`: блоки, порядок, название и лого на модерацию, черновик/публикация, предупреждение контраста с «Сохранить всё равно»), `SpacePreview` (`STU-05`: desktop/mobile и предупреждения доступности), `SellerNav` → «Витрина»; unit `space.spec.ts`/`space.service.spec.ts`, e2e `brand-space-editor.e2e-spec.ts` (6 тестов), web-тесты `BrandSpacePage`/`BrandAboutPage`/`BrandTermsPage`/`StudioSpaceEditorPage`/`spaceEditor`. Отчёт — [`product-map-stage4.4.md`](../history/dev_stages/product-map-stage4.4.md).

#### 4.6.5 Этап 4.5 — Подборки, метки редакции, новинки, новые бренды, директория (M)

- **Карта:** `CAT-08`, `CAT-13…CAT-16`, `PUB-13…PUB-16`, `PUB-07`, `ADM-26`, §7.3 (типы маркировки).
- **Данные** (`editorial.prisma`): `EditorialSelection` (объект `PRODUCT|BRAND`, срок, автор, подборка, статус), `Collection` уже есть; `CollectionItem` с порядком.
- **API:** админ `POST/PATCH/DELETE /api/admin/selections`; публичные метки в листинге и на PDP; `GET /api/new` (30 дней), `GET /api/new-brands` (90 дней), `GET /api/brands` (A–Z, фильтры по категории и городу).
- **Логика:** метка не продаётся и не влияет на органическое ранжирование; автоснятие по сроку воркером (`D-17`); недоступный товар автоматически скрывается из подборки с уведомлением куратору (`CAT-16`).
- **Тесты:** e2e на истечение срока метки, на отсутствие метки у скрытого товара, на автоскрытие из подборки.
- **Приёмка:** метка «Выбор редакции» объяснима и ведёт на подборку; «Продвижение» не появляется (вне программы).
- **Реализовано (2026-12-29):** миграция `editorial_selections` (enum `EditorialSelectionTarget`/`EditorialSelectionStatus`, `EditorialSelection` с частичным уникальным индексом `EditorialSelection_active_uq` и CHECK `_target_chk`/`_revoked_chk`, `Collection.curatorName` + CHECK, `Shop.approvedAt` с бэкфиллом по журналу модерации, шаблоны писем `editorial.selection_expired` и `editorial.collection_item_hidden`); домен `editorial/domain/selection.entity.ts` (`resolveSelectionExpiry`, `isSelectionActive`, `isSelectionDue`, `assertSelectionRevocable`), `SelectionService` (админ-CRUD, `runMaintenance`: автоснятие по сроку `D-17` и автоскрытие недоступных товаров из подборок `CAT-16` с письмом куратору), `EditorialMaintenanceWorker` (`EDITORIAL_WORKER_ENABLED`, `EDITORIAL_SELECTION_TTL_DAYS` = 60 — гипотеза `D-17`); `GET/POST/PATCH/DELETE /api/admin/selections` (`ADMIN`/`EDITOR` + 2FA), `409 SELECTION_ALREADY_ACTIVE`, `404 SELECTION_NOT_FOUND`, `422 SELECTION_TARGET_UNAVAILABLE`; `GET /api/collections/product/:id` отдаёт `selection { expiresAt, collection }`, `GET /api/collections?category=` и `coverUrl`/`curatorName`; kernel-порт `EditorialLabelPort` + глобальный `EditorialPortsModule` — `editorialLabel` в плитке листинга (`CAT-08`), сортировки метку не читают; `GET /api/new` (окно 30 дней, сортировка по умолчанию `new`), `GET /api/new-brands` (90 дней, мини-витрины), `GET /api/brands` (A–Z, фильтры `category`/`city`/`new`/`q`, фасеты) через расширенный `BrandCatalogPort` (`brandShowcase`, `brandCategories`) и `VerificationCaseRepository.listVerifiedShopIds`; web — `/new` (листинг с окном 30 дней), `NewBrandsPage`, `BrandsPage` (директория A–Z с фильтрами и мини-витринами), `SelectsPage` (обложки, фильтр по категории), `CollectionPage` (куратор, дата, бренды подборки), бейдж «Выбор редакции» в `ProductTile`, метка со сроком на PDP, `SelectionsPage` (`/admin/selections`) и поле куратора в `CollectionsPage`; unit `selection.entity.spec.ts`/`selection.service.spec.ts`/`editorial-label.service.spec.ts`/`brand-directory.service.spec.ts`, e2e `editorial-selections.e2e-spec.ts` (9 тестов), web-тесты `BrandsPage`/`NewBrandsPage`/`SelectionsPage`/`SelectsPage`/`CollectionPage`/`ProductGrid`/`ProductPage`. Отчёт — [`product-map-stage4.5.md`](../history/dev_stages/product-map-stage4.5.md).

#### 4.6.6 Этап 4.6 — Главная и витринные слоты (M)

- **Карта:** `PUB-01`, `ADM-27` (базово), `NAV-10` (недавно просмотренные — P1, только локально), §1.0 (mini-cart — этап 6.1).
- **Данные** (`platform` или `editorial`): `StorefrontSlot` (место, `source: EDITORIAL|PROMO|AUTO`, объект, период, порядок), `StorefrontPlace` (главная, категория).
- **API:** `GET /api/home` (слоты + фолбэк: новинки, новые бренды, редакционные подборки), админ `PUT /api/admin/storefronts/:place`; ошибка `SLOT_SOURCE_INVALID`.
- **Правила:** пустой слот не ломает страницу; скрытый товар выпадает; слоты «продвижение» не создаются (`D-14`).
- **Тесты:** e2e пустого слота и скрытого объекта; web-тест на порядок блоков.
- **Приёмка:** главная наполняется из админки без деплоя.
- **Реализовано (2026-12-29):** миграция `storefront_slots` (enum `StorefrontPlace`/`StorefrontSlotSource`/`StorefrontSlotTarget`, `StorefrontSlot` с CHECK `_place_chk`/`_target_chk`/`_position_chk`/`_period_chk`/`_title_chk` и частичными уникальными индексами `StorefrontSlot_home_position_uq`/`StorefrontSlot_category_position_uq`); домен `editorial/domain/storefront.entity.ts` (`assertSlotSourceAllowed` — `422 SLOT_SOURCE_INVALID` для `PROMO`/`AUTO`, `isSlotActive`, `assertSlotPeriod`, `normalizeSlotInputs`), `StorefrontService` + `PrismaStorefrontRepository`; публичный `GET /api/home` (активные слоты по порядку с размеченным `target`, скрытый товар/бренд и черновик подборки выпадают; фолбэк `newProducts`/`newBrands`/`collections`, когда слотов не осталось); админ `GET/PUT /api/admin/storefronts/:place` (`home` | `category?category=<slug>`, `ADMIN`/`EDITOR` + 2FA, `422 SLOT_TARGET_UNAVAILABLE`, `404 STOREFRONT_PLACE_NOT_FOUND`, `404 CATEGORY_NOT_FOUND`); `ShopsModule` экспортирует `BrandDirectoryService` для фолбэка; web — `HomePage` на `GET /api/home` (`HomeSlots` — блоки подборки/товара/бренда/раздела в заданном порядке, `FeaturedProducts`/`NewBrandsBlock`/`PromoBanners` из фолбэка), `StorefrontsPage` (`/admin/storefronts`: место, объект, заголовок, период, порядок ↑/↓, сохранение), «Недавно просмотренные» (`NAV-10`: `lib/recentlyViewed.ts` в `localStorage`, запись на PDP, блок `RecentlyViewed` с очисткой); unit `storefront.entity.spec.ts`/`storefront.service.spec.ts`, e2e `storefront-slots.e2e-spec.ts` (6 тестов), web-тесты `HomePage`/`StorefrontsPage`/`recentlyViewed`. Отчёт — [`product-map-stage4.6.md`](../history/dev_stages/product-map-stage4.6.md).

#### 4.6.7 Этап 4.7 — Доступность, SEO и OG витрины (M)

- **Карта:** `SYSF-04`, `SYSF-06`, §0 правило 5 (WCAG 2.2 AA), §9 (canonical, sitemap), `SOC-11` (шеринг).
- **Работа:** аудит 6 ключевых экранов (главная, листинг, PDP, бренд, подборка, поиск) по WCAG 2.2 AA; `sitemap.xml` и `robots.txt` из БД; canonical; `noindex` для низкоценных фильтров; OG-превью для PDP/подборок/статей; `prefers-reduced-motion`.
- **Тесты:** web-тесты на aria-атрибуты и порядок фокуса; integration на sitemap (только опубликованное и доступное); проверка canonical на дублях.
- **Приёмка:** чек-лист аудита в `DOC/DEMO.md`, отклонений уровня A/AA нет на ключевых экранах.
- **Реализовано (2026-12-29):** домен `editorial/domain/sitemap.ts` (адреса витрины `D-07`, `STATIC_SITEMAP_PATHS`, `ROBOTS_DISALLOW`, `buildSitemapXml`, `buildRobotsTxt`, `SITEMAP_MAX_PRODUCTS = 5000`), `SitemapService` + `SitemapController` — публичные `GET /api/sitemap.xml` (`application/xml`, `Cache-Control: public, max-age=900`) и `GET /api/robots.txt` (`text/plain`): статика, видимые категории двух уровней, бренды витрины, опубликованные подборки и опубликованные видимые товары видимых брендов; скрытые, снятые модератором, черновики и приостановленные бренды выпадают; `catalog` — `ProductRepository.listSitemapEntries` (те же условия видимости, что у `listPublished`), `CatalogService.listSitemapProducts`/`listVisibleCategories`; web — `lib/seo.ts` (`pageTitle`, `truncateDescription`, `buildSeoHead`: title, description, canonical, `robots`, OG, Twitter Card) и `ui/Seo.tsx` (обновляет теги `<head>`, возвращает прежние при размонтировании) на главной, листинге, PDP, бренде, подборке, поиске, `/selects`, `/brands`, `/new-brands`, `/categories`, «похожих», архиве, `SectionPage` и `SystemPage`; canonical раздела без фильтров, `noindex, follow` у листинга с фильтром/сортировкой/меткой, `/brands` и `/selects` с фильтрами, `/search`, `/tag/{tag}`, `/similar`, архива и системных экранов; SEO-поля категории (`seoTitle`/`seoDescription`/`heroText`) в `title`/`description`; `prefers-reduced-motion` отключает анимации, переходы и плавную прокрутку целиком; AA-вариант `--color-signal-strong #c22a08` (5.1:1 на бумаге, 5.8:1 с белым текстом) вместо `signal` для текста и плашек с текстом, `signal` — только декоративные заливки (ADR-0002 дополнен); доступность: `aria-current="page"` у активного раздела и подкатегории, `aria-label` корзины со счётчиком, `role="status"` у «Товар в корзине», скрытый `h2` перед плитками листинга/поиска/подборки, ловушка `Tab` и возврат фокуса в zoom галереи, контраст подписей «без фото»/«лого»; чек-лист аудита — `DEMO.md` §8.22; unit `sitemap.spec.ts`/`sitemap.service.spec.ts`, e2e `sitemap.e2e-spec.ts` (3 теста), web-тесты `seo.test.ts`/`Seo.test.tsx`/`ProductGallery.test.tsx`/`AppLayout.a11y.test.tsx` и canonical/`noindex` в `CategoryPage.test.tsx`/`ProductPage.test.tsx`. Отчёт — [`product-map-stage4.7.md`](../history/dev_stages/product-map-stage4.7.md).

### 4.7 Цикл 5 — ARTIMA AI

**Карта:** §2.5 (`AI-F01…AI-F08`, `AI-F10`, `AI-F20`, `AI-F21`), §6.1–§6.6 (принципы, логика, ранжирование, приватность, метрики), `ADM-33`, `CAT-07`.
**Решения:** `D-15` (TTL и opt-in), `D-18` (правила fair exposure), `D-09` (провайдер эмбеддингов — существующий).

#### 4.7.1 Этап 5.1 — Гибридный поиск и чипы атрибутов (L)

- **Карта:** `AI-F01…AI-F04`, `AI-F08`, `AI-F21`, §6.2 (текстовый запрос), §6.1 (принципы 1–3, 6).
- **Данные** (новая схема `ai`): `SearchQuery` (нормализованный запрос, intent, извлечённые атрибуты, уверенность, TTL), `SearchSynonym` (термин → канонический, транслитерация), `SearchFeedback` (`AI-F10`: полезно/не то + причина).
- **Логика:** нормализация (опечатки через `pg_trgm`, транслит-словарь) → intent (`PRODUCT|BRAND|MATERIAL|GIFT|INFO`) → извлечение атрибутов через таксономию (1.2) → гибрид FTS + вектор (RRF) → catalog-grounding фильтр (только опубликованные, не скрытые, доставляемые) → диверсификация (5.3) → секции «Товары / Бренды / Подборки и материалы».
- **API:** `GET /api/search?q=&img=&attr[...]=` (расширение существующего), `GET /api/search/suggest` (запросы, категории, бренды, материалы), `GET /api/search/meta` (чипы с уверенностью); `degraded: true` и фолбэк на FTS при отказе векторов.
- **Тесты:** unit на нормализацию, транслит и извлечение атрибутов; integration на фикстурах golden set (≥50 запросов, включая «ceramika» → «керамика»); e2e на fallback при выключенном провайдере.
- **Заглушки:** словарь синонимов минимальный (`ST-17`).

#### 4.7.2 Этап 5.2 — Visual search и похожие (L)

- **Карта:** `AI-F05`, `AI-F06`, `AI-03`, `AI-04`, `PDP-15`, §6.2 (поиск по фото, похожие), §6.4 (приватность референсов).
- **Данные** (`ai` + `media`): `ImageReference` (владелец или сессия гостя, файл, вектор, статус, `expiresAt`), приватная загрузка через существующий двухфазный медиа-механизм; EXIF и геоданные удаляются при загрузке.
- **Логика:** валидация файла → кадрирование (предзаполнено при нескольких объектах) → эмбеддинг → выдача; признаки показываются чипами с пометкой «предположительно»; лица не распознаются; недопустимый контент → нейтральный отказ (`422 IMAGE_REJECTED`).
- **API:** `POST /api/search/image`, `GET /api/search/image/:refId`, `GET /api/products/:id/similar` (расширение существующего), удаление `DELETE /api/search/image/:refId`.
- **Jobs:** очистка референсов по TTL (30 дней для гостя, `D-15`).
- **Тесты:** unit на TTL и на удаление вектора вместе с файлом; e2e на недопустимый файл и на выдачу похожих с исключением бренда из первых 4 позиций.
- **Заглушки:** ML-модерация контента отсутствует (`ST-12`).

#### 4.7.3 Этап 5.3 — Fair exposure, обратная связь, консоль качества (M)

- **Карта:** `CAT-07`, `AI-F20`, `AI-F10`, `AI-A04`, `ADM-33`, §6.3, §6.5 (метрики).
- **Логика:** ≤2 товаров одного бренда подряд и ≤4 в топ-24; квота 15–20 % позиций новым брендам при прохождении порога релевантности; не понижать за режим наличия; единственные экземпляры и «под заказ» не штрафуются; продвижение не влияет на органику.
- **API:** `POST /api/search/feedback`; админ `GET /api/admin/search-quality` (zero-result rate, «не то», распределение показов, топ-запросы), `PUT /api/admin/search-quality/synonyms`.
- **Данные:** `SearchQualitySnapshot` (период, метрики), golden set в БД с разметкой и порогом NDCG.
- **Тесты:** unit на диверсификацию (фикстуры: 6 товаров одного бренда), integration на расчёт метрик, e2e на обратную связь.
- **Заглушки:** golden set ограничен фикстурами (`ST-11`).

#### 4.7.4 Этап 5.4 — Приватность AI и история (M)

- **Карта:** `AI-F17`, `ACC-22`, §6.4, §6.1 (принцип 5), `LEG-03` (текст — этап 12.3).
- **API:** `GET/DELETE /api/me/ai-history`, `PATCH /api/me/privacy/ai-training` (opt-in, по умолчанию выключен), `DELETE /api/me/ai-history/:id`.
- **Правила:** бренды не видят референсы; удаление истории удаляет файл и производные векторы; гостю история недоступна (только текущая сессия).
- **Тесты:** e2e удаления истории (нет файлов и векторов), запрет доступа бренда к референсам, opt-in по умолчанию `false`.
- **Решения:** `D-15` — сроки и согласие в конфиге.

### 4.8 Цикл 6 — корзина, checkout, платёж

**Карта:** §2.6 (`CRT-01…CRT-20`), §5.3 (корзина и checkout), §5.4 (машина состояний платежа), §1.1 (`COM-01…COM-07`), §3.1 (гость и зарегистрированный), `FIN-01/02`, `ORD-05`.
**Решения:** `D-08` (мультибрендовый checkout и логика списания), `D-09` (провайдер), `D-01` (налоги), `T-03`/`T-06` (сессия и идемпотентность).

#### 4.8.1 Этап 6.1 — Гостевая корзина, mini-cart, валидация (L)

- **Карта:** `CRT-01…CRT-05`, `CRT-07`, `NAV-04`, `CRT-03`, §3.3 (правила UX), `E-04`.
- **Данные** (`cart.prisma`): `GuestCart` (токен-хеш, `expiresAt`), `CartItem.priceMinorAdded` (для показа изменения цены), `CartItem.personalization Json?` (схема, выключено — `ST-14`).
- **API:** корзина доступна по cookie гостя и по сессии; `POST /api/cart/merge` после входа (дубли суммируются в пределах остатка); `GET /api/cart` отдаёт группы по брендам, подитоги, доставку, предупреждение «будет создано N заказов», список изменений (цена/наличие/отпуск/приостановка).
- **Ошибки:** `CART_ITEM_NOT_FOUND`, `CART_ITEM_UNAVAILABLE`, `CART_EMPTY`, `QTY_EXCEEDS_STOCK`, `SHOP_ON_VACATION`, `PRODUCT_GONE`.
- **Web:** `MiniCartDrawer` (`NAV-04`), `CartPage` с группами и предупреждением `CRT-07`, явный показ старой и новой цены (`E-04`), кнопка «в избранное».
- **Тесты:** unit на слияние корзин и лимиты остатка; e2e на изменение цены в корзине и на скрытый товар (`isAvailable: false`, `hasUnavailable: true`).
- **Приёмка:** гость собирает корзину без входа; после входа ничего не теряется и не дублируется сверх остатка.
- **Реализовано (2026-12-29):** миграция `cart_guest_and_price_added` (`cart.GuestCart` с `tokenHash @unique`/`expiresAt` и CHECK, `cart.GuestCartItem`, `CartItem.priceMinorAdded` с бэкфиллом и `personalization Json?` — `ST-14`), kernel `web/guest-cart.ts` (cookie `guest_cart`, `GUEST_SESSION_TTL_DAYS`), домен `cart-merge.ts` (`mergedQty`, `planCartMerge`, `cartItemLimit`) и `guest-cart-token.ts` (SHA-256), `CartOwner` в `CartService`/`CartRepository` (пользователь или гость), `GET /api/cart` отдаёт `groups[]`, `ordersCount`/`ordersWarning` (`CRT-07`), `changes[]` и `requiresPriceConfirmation` (`E-04`), `POST /api/cart/merge` (`CRT-05`), `POST /api/cart/confirm-prices`, ошибки `409 QTY_EXCEEDS_STOCK`, `410 PRODUCT_GONE`, `410 SHOP_SUSPENDED`, `409 CART_ITEM_UNAVAILABLE`; checkout отклоняет неподтверждённое изменение цены (`409 PRICE_CHANGED`); web — `MiniCartDrawer` (`NAV-04`) из кнопки корзины в шапке, `CartPage` на серверных группах с блоком «Что изменилось», старой/новой ценой, подтверждением и «в избранное», гостевое добавление в `QuickAddButton`/`ProductPage`, слияние после входа в `useAuthMutation`; unit `cart-merge.spec.ts`/`cart.service.spec.ts` (28 тестов), e2e `cart.e2e-spec.ts` (10 тестов: гость, слияние, изменение цены, скрытый товар), web-тесты `CartPage.test.tsx`/`MiniCartDrawer.test.tsx`. Отчёт — [`product-map-c6-s1.md`](../history/dev_stages/product-map-c6-s1.md).

#### 4.8.2 Этап 6.2 — Checkout-сессии, доставка по брендам, налоги (L)

- **Карта:** `COM-02…COM-05`, `CRT-08…CRT-10`, `CRT-15/16`, §5.3, `PDP-06/07`, `BRD-06`, `E-03`.
- **Данные** (новая схема `logistics`): `ShippingProfile` (бренд, зоны РФ, методы, тарифы `FIX|PER_ITEM|WEIGHT|FREE_FROM`, время обработки, `freeFromMinor`), `ShippingMethod`; `orders.CheckoutSession` (шаг, контакт, адрес, выбранные методы, расчёт налогов и доставки, согласия, срок жизни).
- **API:** `POST /api/checkout/session`, `PATCH …/contact`, `PATCH …/shipping`, `PATCH …/payment`, `GET …/review`, `POST /api/checkout` (существующий контракт сохраняется), `DELETE /api/checkout/session`.
- **Правила:** одна оплата → группа заказов и N заказов брендов (уже реализовано); недоставляемый бренд помечается ошибкой, остальные можно оформить после удаления группы (`E-03`); налоги — по `TaxRule` (`D-01`); обязательные согласия (`CRT-15`); идемпотентность (`T-06`).
- **Ошибки:** `DELIVERY_NOT_AVAILABLE`, `DELIVERY_REQUIRED`, `DELIVERY_ADDRESS_REQUIRED`, `MIN_ORDER_NOT_REACHED` (P2-поле, проверка мягкая), `TAX_MODEL_UNAVAILABLE`, `CONSENT_REQUIRED`.
- **Web:** шаги `COM-02…COM-05` с адресной книгой (из цикла A), выбор метода по каждому бренду, итоговая сводка с продавцом, налогами и датой.
- **Тесты:** e2e полный мультибрендовый checkout (2 бренда, разные методы); integration на все 4 типа тарифов; e2e на смену адреса на недоставляемый.
- **Заглушки:** справочник регионов и адресов — упрощённый (`ST-16`); налоговые ставки — конфиг (`ST-04`).
- **Реализовано (2026-12-29):** миграции `checkout_sessions_logistics_reservations` (схема `logistics`: `ShippingProfile`, `ShippingMethod`, `TaxRule` с CHECK и сидом `VAT_20`; `orders.CheckoutSession` с CHECK) и `shipping_profile_min_order` (`minOrderMinor`), модуль `logistics` (`shipping-calculator.ts`: `FIX`/`PER_ITEM`/`WEIGHT`/`FREE_FROM`, зоны РФ, порог бесплатной доставки, `calculateTax`; `GET/PUT /api/studio/shipping`), `CheckoutSessionService` (`POST /api/checkout/session`, `PATCH …/contact|/shipping|/payment`, `GET …/review`, `DELETE`), `POST /api/checkout` с `sessionId` (старый контракт сохранён), ошибки `422 DELIVERY_NOT_AVAILABLE`/`DELIVERY_ADDRESS_REQUIRED`/`CONSENT_REQUIRED`/`TAX_MODEL_UNAVAILABLE`, `409 CHECKOUT_SESSION_CLOSED|EXPIRED`, web — `CheckoutPage` на шагах `COM-02…COM-05`; unit `shipping-calculator.spec.ts` (12), e2e `checkout-session.e2e-spec.ts` (5), web `CheckoutPage.test.tsx` (6). Отчёт — [`product-map-c6-s2.md`](../history/dev_stages/product-map-c6-s2.md).

#### 4.8.3 Этап 6.3 — Резервы, гонки, частичная недоступность (L)

- **Карта:** `CRT-04`, `CRT-18`, `E-02`, `E-05`, §5.3, §5.4 (логика списания).
- **Данные:** `StockReservation.kind` (`SOFT|EXCLUSIVE`), `StockReservation.checkoutSessionId`, инвариант «не более одной активной эксклюзивной брони на вариант» (partial unique index); `ProductVariant.version` уже есть.
- **Логика:** мягкий резерв 15 минут с начала оплаты; для единственного экземпляра — эксклюзивный; второй покупатель получает «экземпляр сейчас оформляет другой» и похожие; при неуспехе/таймауте резерв снимается; гонка двух авторизаций → второй платёж аннулируется автоматически (`CRT-18`).
- **API:** `POST /api/checkout/session/reserve`, статус резерва в `GET …/review`; ошибки `ITEM_RESERVED_BY_OTHER`, `RESERVATION_EXPIRED`, `RESERVATION_CONFLICT`.
- **Jobs:** `ReservationSweeper` (истечение, возврат остатка), `PAYMENT_EXPIRY_WORKER_ENABLED` (существующий — расширить на сессии).
- **Тесты:** integration-конкурентность (два checkout одного варианта одновременно), e2e на истечение и на снятие резерва.
- **Приёмка:** единственный экземпляр не продаётся дважды; данные не теряются при гонке.
- **Реализовано (2026-12-29):** `StockReservation.kind` (`SOFT`/`EXCLUSIVE`) и `checkoutSessionId`, `orderId`/`orderItemId` nullable (миграция `reservation_session_order_nullable`), частичный уникальный индекс `StockReservation_exclusive_active_key`, `POST /api/checkout/session/reserve` (мягкий резерв на `PAYMENT_TTL_MINUTES`, эксклюзивный для `ONE_OF_A_KIND`), `409 ITEM_RESERVED_BY_OTHER`, статус резерва в `groups[].reservation` и блокер `RESERVATION_EXPIRED`, передача резерва заказам в одной транзакции, воркер `ReservationSweeper` (`PAYMENT_EXPIRY_WORKER_ENABLED`); e2e `checkout-reservations.e2e-spec.ts` (3). Отчёт — [`product-map-c6-s3.md`](../history/dev_stages/product-map-c6-s3.md).

#### 4.8.4 Этап 6.4 — Платёжный провайдер: порт, 3DS, вебхуки, split, аннулирование (L)

- **Карта:** `FIN-01/02`, §5.4 (машина состояний платежа), `CRT-13/14`, §5.14 (антифрод — этап 10.4), §5.12 (база выплат).
- **Порт:** `PaymentProvider` (`createIntent`, `capture`, `cancel`, `refund`, `verifyWebhook`); реализации `FakePaymentProvider` (`ST-02`) и адаптер реального провайдера — после `D-08`/`D-09`.
- **Данные** (`payments.prisma`): расширение `PaymentStatus` (`AUTHORIZED|CAPTURED|PARTIALLY_REFUNDED|REFUNDED`, отдельной миграцией), `PaymentEvent` (вебхуки: идемпотентность по `providerEventId`), `PaymentSplit` (суммы по заказам брендов), `PayoutAccount` (реквизиты, `verifiedAt`).
- **API:** `POST /api/payments/webhook` (проверка подписи, `401 WEBHOOK_SIGNATURE_INVALID`), `GET /api/payments/:id/status`, `POST /api/orders/:id/pay` (сохраняется для fake-режима).
- **Логика (дефолт из карты, `D-08`):** авторизация на всю сумму; списание по заказу при принятии брендом; для `MADE_TO_ORDER` и `PREORDER` — списание сразу + hold; при отказе/молчании бренда — аннулирование части без refund.
- **Тесты:** unit на маппинг статусов и на идемпотентность вебхука (повтор), e2e на частичное аннулирование и на `PAYMENT_FAILED` → `COM-07`.
- **Заглушки:** провайдер fake (`ST-02`); реальные вебхуки только после решения.
- **Доки:** `DOC/API.md` (новые статусы и коды), ADR-0007.
- **Реализовано (2026-12-29):** миграция `payments_provider_guest_checkout` (`PaymentStatus` + `AUTHORIZED`/`CAPTURED`/`PARTIALLY_REFUNDED`/`REFUNDED`, `payments.PaymentEvent` с `providerEventId @unique`, `payments.PaymentSplit` с CHECK и `captureMode`, `payments.PayoutAccount`, бэкфилл долей), порт `PaymentProvider` (`createIntent`/`confirmPayment`/`capture`/`cancel`/`refund`/`verifyWebhook`), `FakePaymentProvider` (3DS-заглушка `REQUIRES_ACTION`, доли, подпись вебхука HMAC-SHA256 по сырому телу), `POST /api/payments/webhook` (`401 WEBHOOK_SIGNATURE_INVALID`, идемпотентность по `providerEventId`), `GET /api/payments/:id/status`, `OrderService.confirmPaidByPayment`/`failByPayment`, частичное аннулирование, `captureMode = IMMEDIATE` для `MADE_TO_ORDER`/`PREORDER`, web — `PaymentFailedPage` (`COM-07`); unit `payment-status.spec.ts` (5), e2e `payments-webhook.e2e-spec.ts` (6). Отчёт — [`product-map-c6-s4.md`](../history/dev_stages/product-map-c6-s4.md).

#### 4.8.5 Этап 6.5 — Гостевой checkout, magic-link, привязка заказов (M)

- **Карта:** `CRT-06`, `CRT-19/20`, `PUB-28`, `ORD-05`, `S-F`/`S-B07` (§10.1), `ACCF-02`.
- **Данные:** `Checkout.buyerEmail`, `Order.buyerEmailSnapshot`; `orders.GuestOrderAccess` (токен-хеш, срок, отзыв); привязка заказов при подтверждении e-mail.
- **API:** `POST /api/track/orders` (email + номер → magic-link), `GET /api/track/orders/:token`, `POST /api/auth/claim-orders` (после входа и подтверждения e-mail), `POST /api/orders/:id/guest-actions` (отмена до принятия, проблема).
- **Web:** `TrackOrderPage` (`PUB-28`), `CheckoutSuccessPage` (`COM-06`) с предложением установить пароль, `PaymentFailedPage` (`COM-07`).
- **Тесты:** e2e «гость → заказ → письмо со ссылкой → трекинг → регистрация → заказы в аккаунте»; проверка срока жизни токена (`410 LINK_EXPIRED`).
- **Приёмка:** покупатель без аккаунта проходит путь до получения и возврата без потери данных.
- **Реализовано (2026-12-29):** миграция `payments_provider_guest_checkout` (`Checkout.buyerEmail`, `Order.buyerEmailSnapshot` с бэкфиллом, `orders.GuestOrderAccess` с CHECK, шаблон письма `order.track_link`), `POST /api/checkout` без входа (`OptionalAuthGuard`, корзина по cookie `guest_cart`, `422 EMAIL_REQUIRED`), `GuestOrderService` (`POST /api/track/orders`, `GET /api/track/orders/:token`, `POST /api/orders/:id/guest-actions`, `POST /api/auth/claim-orders` через kernel-порт `GuestOrdersPort`), `OrderService.cancelByGuest`, `GUEST_ORDER_LINK_TTL_DAYS` (14), web — `TrackOrderPage` (`PUB-28`, `/track` и `/track/:token`), `CheckoutSuccessPage` (`COM-06`, `/checkout/success/:groupId`), `PaymentFailedPage` (`COM-07`), `GuestCheckout` на `/checkout`; e2e `guest-checkout.e2e-spec.ts` (7), web-тесты `TrackOrderPage`/`CheckoutSuccessPage`/`PaymentFailedPage`/`GuestCheckout`. Отчёт — [`product-map-c6-s5.md`](../history/dev_stages/product-map-c6-s5.md).

### 4.9 Цикл 7 — исполнение заказа

**Карта:** §5.5 (машина состояний заказа), §5.6 (отправка), §5.7 (отмены), §4.5 (заказы), §2.7 (`ORD-01…ORD-12`), `STF-26…STF-33`, `ADM-11/12`, §5.17 (уведомления).
**Решения:** `D-08` (момент списания), `D-13` (авто-принятие), `D-09` (перевозчики).

#### 4.9.1 Этап 7.1 — Принятие заказа, SLA, автоотмена (M)

- **Карта:** §5.5, §4.5, `STF-26/27`, `ORD-12`, `E-01`.
- **Данные:** расширение `OrderStatus` (`AWAITING_ACCEPTANCE|ACCEPTED|IN_PRODUCTION|READY_TO_SHIP|PARTIALLY_SHIPPED|DELIVERED`), `acceptDeadlineAt`, `rejectionReason`, `autoAccepted` (флаг бренда), `Order.slaTimezone` (из бренда).
- **Логика:** SLA 48 рабочих часов; напоминание через 24 ч; автоотмена с аннулированием авторизации и уведомлением; причины отказа — из словаря; отказ влияет на здоровье (этап 10.3), кроме согласованного форс-мажора.
- **API:** `POST /api/studio/orders/:id/accept|reject`, `PATCH /api/studio/orders/:id/expected-date`; покупательские `GET /api/orders/:id` отдают таймлайн и доступные действия.
- **Jobs:** `OrderSlaWorker` (напоминание, автоотмена), флаг `ORDER_SLA_WORKER_ENABLED`.
- **Тесты:** unit на расчёт SLA в часовом поясе бренда и на рабочие дни; e2e на автоотмену и на аннулирование части.

#### 4.9.2 Этап 7.2 — Изготовление и новая дата (M)

- **Карта:** §5.5 (правило задержки), `ORD-12`, `STF-28`, `S-B04`, `N-02` (P1).
- **Данные:** `Order.expectedShipDate`, `Order.dateChangeRequestedAt`, `Order.dateChangeAcceptedAt`, `Order.delayFlag`; `OrderDateChange` (предложенная дата, причина, решение, дедлайн 72 ч).
- **Логика:** бренд предлагает дату → покупатель уведомлён; молчание 72 ч → дата принята автоматически, право отмены сохраняется до отправки; задержка > 3 дней после согласованной даты → покупатель может отменить без согласия бренда.
- **API:** `POST /api/studio/orders/:id/date-change`, `POST /api/orders/:id/date-change/accept|reject`, `POST /api/orders/:id/cancel` (расширение причин).
- **Jobs:** `DateChangeWorker` (авто-принятие), `DelayMonitorWorker` (флаги и уведомления).
- **Тесты:** e2e «предложена дата → молчание → автопринятие», «просрочка 3 дня → отмена без согласия».

#### 4.9.3 Этап 7.3 — Отправки и трекинг (L)

- **Карта:** §5.6, `STF-29`, `STU-14`, `ORD-08`, `E-11`, `BRD-06`.
- **Данные** (`logistics`): `Shipment` (заказ, перевозчик, трек, позиции и количества, статус, даты), `ShipmentEvent` (история статусов), `OrderItem.shipmentId?`; позиционные статусы `OrderItem.status` (`ACTIVE|CANCELLED|SHIPPED|RETURNED`).
- **Логика:** частичная отправка разрешена; «Доставлен» по треку или подтверждению покупателя; без трекинга — авто-подтверждение по таймауту (срок + 14 дней); «нет движения 10 дней» → покупатель открывает «Не получен».
- **API:** `POST /api/seller/orders/:id/shipments`, `PATCH /api/studio/shipments/:id`, `POST /api/orders/:id/confirm-delivery`, публичный трекинг в `GET /api/orders/:id` и `/track`.
- **Jobs:** `DeliveryTimeoutWorker`, `AutoCompleteWorker` (завершение по окну).
- **Тесты:** e2e частичной отправки и статусов позиций; unit на расчёт таймаута доставки.
- **Заглушки:** перевозчик вводится вручную (`ST-06`).

#### 4.9.4 Этап 7.4 — Отмены, позиционные отмены, воркеры (M)

- **Карта:** §5.7 (таблица отмен), `E-05`, `ORD-03`, `ORD-07`, `STF-32`, §5.17.
- **Логика:** отмена покупателем до принятия — мгновенно (аннулирование авторизации); после принятия — по согласию бренда; отмена брендом — полный refund и запись в здоровье; отмена ARTIMA — по фроду/приостановке (этап 10.2); отмена одной позиции пересчитывает доставку в пользу покупателя.
- **API:** `POST /api/orders/:id/cancel`, `POST /api/studio/orders/:id/cancel`, `POST /api/studio/orders/:id/items/:itemId/cancel`.
- **Данные:** `OrderCancellation` (кто, почему, сумма к возврату, статус), `OrderItem.status`.
- **Тесты:** e2e по каждой строке таблицы отмен; unit на пересчёт доставки при частичной отмене.
- **Приёмка:** каждая отмена имеет актора, причину и финансовое последствие, отражённое в платеже.

### 4.10 Цикл 8 — возвраты, споры, chargeback

**Карта:** §5.8 (возврат), §5.9 (refund), §5.10 (спор), §5.11 (chargeback), §2.7 (`ORD-06/07`), §2.11 (`STF-38…STF-41`), §8.1 (`ADM-13/14/15`), `FIN-06`, `FIN-07`.
**Решения:** `D-02` (законный минимум и невозвратность), `D-12` (распределение убытка), `D-01` (документы при возврате).

#### 4.10.1 Этап 8.1 — Возврат: запрос, автоодобрение, приёмка (L)

- **Карта:** §5.8, `ORD-06`, `ACC-04/05`, `STU-15`, `STF-38/39`, §4.7.
- **Данные** (в `orders`): `ReturnRequest` (заказ, позиции и количества, причина из словаря, фото, предпочтение покупателя, расчёт суммы, статус), `ReturnItem`, `ReturnShipment` (трекинг возврата), `ReturnEvent`; статусы: `REQUESTED|AUTO_APPROVED|APPROVED|PARTIALLY_APPROVED|REJECTED|AWAITING_SHIPMENT|IN_TRANSIT|RECEIVED|INSPECTED|REFUND_INITIATED|CLOSED`.
- **Логика сумм (§5.8):** refund = цена позиций − скидки, распределённые на позиции, + налоги этих позиций + доставка по политике; комиссия пересчитывается пропорционально; платформенные промокоды — вне программы.
- **Правила:** авто-одобрение при соответствии политике и молчании бренда 72 ч; окно отправки покупателем 14 дней; авто-получение через N дней после доставки возврата; «без возврата товара» — по решению бренда/ARTIMA.
- **API:** `POST /api/orders/:id/returns`, `GET /api/orders/:id/returns`, `POST /api/me/returns/:id/ship`, `POST /api/studio/returns/:id/approve|partial|reject|receive`, `GET /api/admin/returns`.
- **Ошибки:** `RETURN_WINDOW_CLOSED`, `RETURN_ITEM_NOT_ELIGIBLE`, `RETURN_QTY_EXCEEDS`, `RETURN_NOT_FOUND`, `RETURN_INVALID_TRANSITION`.
- **Тесты:** unit на расчёт частичного refund (включая доставку и комиссию); e2e на автоодобрение по таймеру и на отказ с эскалацией в спор.
- **Заглушки:** окно возврата — конфиг (`D-02`).

#### 4.10.2 Этап 8.2 — Спор и аппеляция (L)

- **Карта:** §5.10, `ORD-07`, `ACC-06/07`, `STU-16`, `ADM-14`, `TS-07`, `S-B06`.
- **Данные:** `Dispute` (тип `NOT_RECEIVED|NOT_AS_DESCRIBED|DAMAGED|RETURN_REFUSED`, окна, SLA, статус, решение, суммы), `DisputeMessage`, `DisputeEvidence` (фото, трек, переписка), `DisputeAppeal`.
- **Логика:** окно открытия — доставка + 30 дней (или ожидаемая дата + 30); ответ бренда 72 ч; эскалация в ARTIMA; решение — 5 рабочих дней; одна аппеляция каждой стороне, рассматривает другой сотрудник (10 рабочих дней).
- **API:** `POST /api/orders/:id/disputes`, `POST /api/me/disputes/:id/messages|accept|escalate|appeal`, `POST /api/studio/disputes/:id/respond|propose|accept`, админ `POST /api/admin/disputes/:id/decide|request-evidence`.
- **Ошибки:** `DISPUTE_WINDOW_CLOSED`, `DISPUTE_NOT_FOUND`, `DISPUTE_ALREADY_OPEN`, `APPEAL_ALREADY_USED`, `REVIEWER_CONFLICT` (тот же сотрудник).
- **Тесты:** e2e полный спор до решения и аппеляции; unit на окна и SLA; проверка, что автор исходного решения не может рассматривать аппеляцию.

#### 4.10.3 Этап 8.3 — Chargeback (M)

- **Карта:** §5.11, `ADM-15`, `STU-16`, `STF-41`, `S-S05`, `E-10`.
- **Данные** (в `payments`/`finance`): `Chargeback` (платёж, провайдер-кейс, дедлайн, статус, исход, распределение убытка), `ChargebackEvidence` (авто-пакет: трек, доставка, переписка, политики + загрузка бренда).
- **Логика:** средства удерживаются с баланса/резерва; бренд добавляет доказательства за 5 дней; финансы отправляют пакет; исход влияет на леджер; дублирующий refund оспаривается (`E-10`).
- **API:** `POST /api/payments/webhook` (событие chargeback), `GET /api/studio/disputes/:id/chargeback`, `POST /api/studio/chargebacks/:id/evidence`, админ `POST /api/admin/chargebacks/:id/submit|resolve`.
- **Тесты:** unit на распределение убытка по причине (`D-12`); e2e на удержание и снятие удержания после победы.

#### 4.10.4 Этап 8.4 — Исполнение refund (M)

- **Карта:** §5.9, `FIN-06`, `ADM-13`, `STU-15`, §5.12 (источник средств).
- **Данные:** `Refund` (платёж, заказ, позиции, сумма, причина, статус `INITIATED|PROCESSING|SUCCEEDED|FAILED`, провайдер-ссылка, попытки), связь с `ReturnRequest`/`Dispute`/`Chargeback`.
- **Логика:** источники — hold → доступный баланс → отрицательный баланс (`FIN-07`); неуспех → ручная обработка в `ADM-13` с уведомлением; ARTIMA не задерживает refund из-за отсутствия средств бренда (правило оператора, требует подтверждения — `D-01`).
- **API:** `POST /api/admin/refunds/:id/retry`, `GET /api/orders/:id/refunds`.
- **Тесты:** e2e refund по возврату и по спору; unit на выбор источника средств и на идемпотентность.
- **Зависимость:** леджер (9.2) должен быть готов до включения списаний — иначе refund пишет только платёж и «долг» бренда.

### 4.11 Цикл 9 — финансы: комиссии, леджер, hold, выплаты

**Карта:** §5.12 (выплаты), §5.13 (комиссия), §5.15 (налоги), `FIN-03…FIN-13`, `STU-22/23`, `ADM-16…ADM-19`, §8.4 (четыре глаза), `ADF-04`.
**Решения:** `D-10` (ставка и база), `D-11` (hold и график), `D-12` (отрицательный баланс), `D-01`/`D-05` (налоги и чеки), `T-02` (модель леджера).

#### 4.11.1 Этап 9.1 — Комиссии и тарифы (M)

- **Карта:** `FIN-03`, §5.13, `ADM-18`, `R-04/R-05/R-06`.
- **Данные** (новая схема `finance`): `CommissionRule` (версия, `rateBps`, база `ITEMS_AFTER_DISCOUNTS_PLUS_SHIPPING_EX_TAX`, область `DEFAULT|CATEGORY|SHOP`, даты действия, автор, утвердивший), `CommissionRuleHistory`.
- **Логика:** ставка фиксируется в `Order` на момент оплаты (уже частично есть); новая ставка действует с даты, не ретроактивно (`E-07`); изменение ставки — четыре глаза (`ADF-04`).
- **API:** админ `GET/POST /api/admin/commissions`, `POST …/:id/approve`; бренд `GET /api/studio/commission` (текущая ставка и база).
- **Тесты:** unit на выбор правила (бренд важнее категории, категория важнее default) и на дату действия; e2e на неизменность снимка в заказе.
- **Заглушки:** ставка 1000 bps по умолчанию (`ST-07`, `D-10`).

#### 4.11.2 Этап 9.2 — Леджер (L)

- **Карта:** `ADM-17`, `FIN-07`, §5.9 (источник средств), §5.12, `ADF-04`.
- **Данные** (`finance`): `LedgerAccount` (тип `BUYER|SHOP|PLATFORM|PROVIDER`, владелец, валюта), `LedgerTransaction` (идемпотентный ключ, тип, ссылки на объекты, время), `LedgerEntry` (счёт, дебет/кредит в копейках), CHECK «сумма дебета = сумма кредита в транзакции» (триггер или проверка в сервисе + тест), `AccountBalance` (материализованный агрегат).
- **Типы транзакций:** `PAYMENT_CAPTURED`, `COMMISSION_CHARGED`, `SHOP_PAYABLE`, `REFUND_ISSUED`, `CHARGEBACK_HOLD`, `PAYOUT_SENT`, `ADJUSTMENT`, `GOODWILL`.
- **API:** внутренний порт `LedgerService.post(transaction)`; админ `GET /api/admin/ledger?account=&from=&to=`, `GET /api/admin/ledger/balances`, `POST /api/admin/ledger/adjustments` (четыре глаза, `ADJUSTMENT_REQUIRES_APPROVAL`).
- **Тесты:** unit на каждый тип транзакции и на баланс; integration на идемпотентность (повторное событие не дублирует); property-тест «баланс = сумма проводок».
- **Приёмка:** ни одна денежная операция не меняет баланс в обход леджера; ручные корректировки только через заявку и вторую подпись.

#### 4.11.3 Этап 9.3 — Hold и выплаты (L)

- **Карта:** §5.12, `STF-42/43/44`, `STU-22`, `ADM-16`, `FIN-04/05/07`, `S-F01`, `S-F02`.
- **Данные:** `PayoutProfile` (реквизиты, статус, проверка), `PayoutBatch` (период, статус, сумма), `PayoutItem` (бренд, заказы, комиссия, корректировки, сумма, статус), `PayoutHold` (причина, срок), `NegativeBalancePlan`.
- **Логика:** `Начислено → В удержании (доставка + 14/7 дней) → Доступно → В выплате → Выплачено|Неуспешно`; заморозка и резерв; отрицательный баланс гасится из будущих выплат; при превышении порога — эскалация (`D-12`).
- **API:** бренд `GET /api/studio/payouts`, `GET /api/studio/payouts/:id`, `PUT /api/studio/payout-profile` (2FA обязательна); админ `GET /api/admin/payouts`, `POST …/:id/run|freeze|unfreeze|retry`.
- **Jobs:** `PayoutSchedulerWorker` (еженедельный батч), `HoldReleaseWorker` (перевод в «Доступно»).
- **Тесты:** unit на расчёт суммы выплаты по заказу (товары + доставка − комиссия ± корректировки); e2e на цикл «доставлен → hold → доступно → выплата»; на заморозку и на неуспешную выплату.
- **Заглушки:** hold/график — конфиг (`ST-08`), исполнение — ручной батч (`ST-09`).

#### 4.11.4 Этап 9.4 — Сверка и корректировки (M)

- **Карта:** `FIN-08`, `ADM-17`, `ADF-04`, §10.6 `S-F01`.
- **Данные:** `ReconciliationRun` (период, источник, расхождения, статус), `ReconciliationItem` (платёж/выплата, ожидание, факт, разница), `LedgerAdjustment` (причина, автор, утвердивший).
- **Логика:** ежедневное сравнение леджера с провайдером (в fake-режиме — сравнение с локальными событиями); расхождение → ручная корректировка с четырьмя глазами; незакрытые расхождения блокируют запуск выплат.
- **API:** админ `POST /api/admin/reconciliation/run`, `GET /api/admin/reconciliation`, `POST /api/admin/reconciliation/:id/items/:itemId/resolve`.
- **Тесты:** integration на расхождение и на корректировку; unit на запрет выплаты при открытых расхождениях.

#### 4.11.5 Этап 9.5 — Документы, отчёты, налоги (M)

- **Карта:** `FIN-09/11/12`, `ADM-19`, `ADM-37` (базово), `STU-23`, `STF-45`, `ORD-10`, §5.15, `R-01`/`R-02`.
- **Данные:** `TaxRule` (ставка, включена в цену/сверху, область, версия), `BuyerDocument` (тип `RECEIPT|INVOICE`, версия, ссылка на PDF), `CommissionInvoice` (P1, `STF-46`), `ReportExport` (период, тип, ссылка).
- **API:** `GET /api/orders/:id/documents`, `GET /api/studio/reports?from=&to=&format=csv`, админ `GET/POST /api/admin/tax-rules`, `GET /api/admin/reports/:type`.
- **Логика:** порядок налога в цене — по `D-01`; суммы в отчётах — только из леджера; GMV ≠ выручка (`FIN-11`).
- **Тесты:** unit на расчёт налога по модели; integration на отчёт (суммы совпадают с леджером).
- **Заглушки:** чек — PDF-заглушка «проект» (`ST-04`), ставка 0 % до `D-01`/`D-05`.

#### 4.11.6 Этап 9.6 — Финансовые экраны бренда и админки (M)

- **Карта:** `STU-22`, `STU-23`, `STF-42…STF-45`, `ADM-13…ADM-19`, §5.17 (финансовые уведомления только владельцу и финансам).
- **Web:** `StudioPayoutsPage` (балансы: ожидает, в удержании, доступно, резерв, отрицательный; график; история с раскладкой до заказа), `StudioReportsPage`, админ-раздел `Финансы`: возвраты, споры-финансы, chargebacks, выплаты, леджер, комиссии, налоги.
- **Правила:** финансовые уведомления — только роли «Владелец» и «Финансы» (3.4); смена реквизитов — 2FA (3.5) и письмо всем владельцам.
- **Тесты:** web-тесты на видимость разделов по ролям; e2e на скрытие финансовых данных от «Каталог»/«Наблюдатель».
- **Приёмка:** бренд видит, из чего состоит каждая выплата; админ видит очередь выплат и расхождения без SQL.

### 4.12 Цикл 10 — Trust & Safety

**Карта:** §2.13 (`TS-01…TS-14`), §5.14 (антифрод), §8.1–§8.5 (жалобы, IP, аппеляции, аудит), §4.12 (здоровье бренда), `ADM-08/09/10/34/38/42`, `STU-36`, `HLP-06/07`.
**Решения:** `D-04` (ограниченные категории), `D-12` (заморозка и убытки), `D-13` (пороги), `T-05` (аудит).

#### 4.12.1 Этап 10.1 — Жалобы и IP-претензии (L)

- **Карта:** `TS-04/05`, `HLP-06/07`, `ADM-08/09`, `S-M02`, §5.17 (уведомления заявителю).
- **Данные** (новая схема `trust`): `Report` (объект `PRODUCT|BRAND|REVIEW|ARTICLE|MESSAGE`, причина из словаря, доказательства, статус, SLA, решение, ответ заявителю), `IpClaim` (правообладатель, объект, доказательства прав, встречное уведомление, статус, дедлайн 72 ч).
- **API:** публичные `POST /api/reports`, `POST /api/reports/ip` (с e-mail заявителя и подтверждением), админ `GET /api/admin/reports`, `POST …/:id/assign|resolve`, `GET /api/admin/ip-claims`, `POST …/:id/hide|restore`.
- **Логика:** первичная реакция 48 ч (контрафакт 24 ч); IP — решение о скрытии 72 ч; встречное уведомление → восстановление или сохранение скрытия; повторное обоснованное нарушение — санкция (10.2).
- **Ошибки:** `REPORT_DUPLICATE`, `REPORT_NOT_FOUND`, `IP_CLAIM_INVALID`, `IP_COUNTER_NOTICE_NOT_ALLOWED`.
- **Тесты:** e2e жалоба → уведомление «получено» → решение; IP-претензия → скрытие → встречное уведомление.
- **Заглушки:** ограничения категорий — пустой словарь (`D-04`).

#### 4.12.2 Этап 10.2 — Санкции и аппеляции (M)

- **Карта:** `TS-06/07`, `ADM-05/10`, `STU-36`, `STF-57`, `LEG-10` (текст — 12.3), §5.1.
- **Данные:** `Sanction` (объект, уровень `WARNING|RESTRICT|SUSPEND|CLOSE`, причина из словаря, срок, автор, утвердивший), `Appeal` (исходное решение, доказательства, ревьюер, решение, срок 10 р.д.).
- **Логика:** лестница санкций; тяжёлые нарушения (контрафакт, мошенничество) — сразу приостановка; аппеляцию рассматривает сотрудник, не принимавший исходное решение; отмена санкции восстанавливает статус и снимает запись со здоровья.
- **API:** админ `POST /api/admin/brands/:id/sanctions`, `POST /api/admin/appeals/:id/decide`; бренд `GET /api/studio/decisions`, `POST /api/studio/decisions/:id/appeal`.
- **Ошибки:** `SANCTION_REASON_REQUIRED`, `APPEAL_DEADLINE_PASSED`, `REVIEWER_CONFLICT`.
- **Тесты:** e2e по каждому уровню санкции и на запрет само-ревью; проверка публичного `SYS-10` при `SUSPEND`.

#### 4.12.3 Этап 10.3 — Здоровье бренда (M)

- **Карта:** §4.12 (таблица метрик и порогов), `TS-11`, `STU-26`, `ADM-42`, `STF-56`, `N-22` (P1).
- **Данные** (`trust` или `analytics`): `BrandMetric` (метрика, окно 30/60/90, значение, статус `OK|WARNING|RESTRICTED`, дата), `BrandMetricSnapshot` (история), `MetricDispute` (оспаривание случая).
- **Метрики:** отправка в срок, отмены по вине бренда, время первого ответа, возвраты из-за несоответствия, обоснованные жалобы на 100 заказов, нарушения IP, качество карточек; до ≥10 заказов метрики не действуют.
- **API:** бренд `GET /api/studio/health`, `POST /api/studio/health/:metric/dispute`; админ `GET /api/admin/brand-health`.
- **Jobs:** `BrandHealthWorker` (ежедневный пересчёт, уведомления о пересечении порогов).
- **Тесты:** unit на расчёт каждой метрики на фикстурах заказов; e2e на предупреждение и на ограничение.
- **Заглушки:** пороги — конфиг (`ST-10`, `D-13`).

#### 4.12.4 Этап 10.4 — Антифрод (M)

- **Карта:** §5.14, `ADM-34`, `TS-08`, `TS-14`, §5.17 (заказ на проверке — без раскрытия).
- **Данные:** `RiskRule` (условие, вес, действие), `RiskSignal` (заказ/аккаунт/бренд, сигнал, балл), `RiskDecision` (решение, автор или правило).
- **Логика:** сигналы из карты (скорость попыток, несовпадение стран, новый аккаунт + дорогой единственный экземпляр, несколько карт, аномальные адреса, самопокупки бренда); действия — принудительный 3DS, статус «Ожидает проверки» до 2 ч, отмена с refund, блокировка, заморозка выплат бренду.
- **API:** внутренний `POST /api/payments/webhook` → risk; админ `GET /api/admin/risk/orders`, `POST …/:id/approve|cancel`, `GET/POST /api/admin/risk/rules`.
- **Тесты:** unit на правила и балл; e2e на задержку заказа при флаге и на ручное одобрение.
- **Приёмка:** ни одно правило не блокирует заказ молча — всегда есть решение и запись в аудит.

#### 4.12.5 Этап 10.5 — Аудит решений и четыре глаза (L)

- **Карта:** §8.5 (журнал решений), `ADM-38`, `ADF-02/03/04/05`, `ADM-44` (decision log продукта — P1).
- **Данные** (`trust`): `Decision` (append-only: ID, объект, тип действия, код причины, свободный комментарий, `policyVersion`, внешнее сообщение, автор и роль, утвердивший, время с TZ, связанные кейсы, статус `ACTIVE|APPEALED|REVOKED`, ссылка на отменяющее решение), `InternalNote` (объект, автор, текст, упоминания).
- **Правило:** записи не удаляются и не редактируются; отмена — новая запись; бренд видит решения по своим объектам (`STU-36`), покупатель — в уведомлениях.
- **API:** `GET /api/admin/decisions?object=&actor=&from=&to=`, `GET /api/admin/decisions/:id`, `POST /api/admin/decisions/:id/revoke`; порт `DecisionLogger` для всех модулей (модерация, финансы, T&S).
- **Четыре глаза:** `ApprovalRequest` (тип, объект, сумма/параметр, инициатор, статус, утвердивший); применяется к корректировкам выше порога, закрытию бренда, изменению комиссии.
- **Тесты:** unit на невозможность UPDATE/DELETE (репозиторий только `create`); e2e на цепочку «запрос → утверждение → исполнение» и на запрет самоутверждения.
- **Приёмка:** любое модерационное, финансовое и сервисное решение восстанавливается по журналу.

### 4.13 Цикл 11 — контент: Journal, подборки, витрины

**Карта:** §1.4 (`JRN-01…JRN-07`), §7.1 (форматы), §7.2 (workflow), §7.3 (маркировки), `JF-01…JF-09`, `ADM-23…ADM-27`, `STU-27`, `S-E01/S-E02`.
**Решения:** `D-17` (сроки метки), `D-14` (слоты продвижения — не создаются).

#### 4.13.1 Этап 11.1 — Journal: модель и публичные страницы (L)

- **Карта:** `JRN-01…JRN-05`, `JF-01…JF-04`, `ADM-23/24`, `S-E01`.
- **Данные** (новая схема `content`): `Article` (рубрика, автор, статус, `publishedAt`, `updatedAt`, маркировки, SEO, версия), `ArticleBlock` (тип `TEXT|MEDIA|SHOPPABLE_PRODUCT|SHOPPABLE_COLLECTION|QUOTE`, порядок, контент), `Rubric` (`NEW_NAMES|ARTIMA_SELECTS|OBJECT_OF_THE_WEEK` — P0), `Author`, `Topic`.
- **Правила:** shoppable-блок тянет актуальную цену и наличие; недоступный товар → «Продано» + похожие (`JF-02`); метки партнёрства (`JF-04`) — из 11.2; Факт-чек — P1.
- **API:** публичные `GET /api/journal`, `GET /api/journal/:rubric`, `GET /api/journal/:rubric/:slug`, `GET /api/journal/authors/:author`; админ CRUD материалов и блоков.
- **Web:** `JournalIndexPage`, `JournalRubricPage`, `ArticlePage` (оглавление, время чтения, связанные бренды, кнопка «сообщить об ошибке» — P1), `AuthorPage`.
- **Тесты:** e2e на публикацию/расписание и на автоскрытие недоступного товара в блоке; integration на SEO-поля.

#### 4.13.2 Этап 11.2 — Редакционный workflow и маркировки (M)

- **Карта:** §7.2 (workflow), §7.3 (типы маркировки), `ADM-25` (P1), `STU-27`, `JF-05`, `JF-07/08`.
- **Данные:** `Article.stage` (`IDEA|BRIEF|IN_PROGRESS|FACT_CHECK|REVIEW|READY|SCHEDULED|PUBLISHED|UPDATED|ARCHIVED`), `ArticleReview` (автор, утвердивший, дата), `FactCheckRequest` (перечень утверждений для бренда), `EditorialPitch` (бренд, тема, статус) — из `STU-27`.
- **Логика:** партнёрский материал проходит тот же workflow и обязательно маркируется; оплаченный материал не может получить «Выбор редакции»; конфликт интересов фиксируется; каждая публикация — запись в журнал решений (10.5).
- **API:** админ `POST /api/admin/journal/:id/transition|schedule`, `GET/POST /api/admin/journal/:id/fact-check`; бренд `POST /api/studio/editorial-pitch`.
- **Тесты:** e2e на запрет публикации без ревью и на обязательную метку у партнёрского материала; unit на права переходов.

#### 4.13.3 Этап 11.3 — Подборки, метки, конструктор витрин (M)

- **Карта:** `ADM-26/27`, `CAT-08/16`, §7.1 (правило ротации), §6.3 (fair exposure — не влияет), `D-14`.
- **Работа:** метки `EditorialSelection` со сроком и автоснятием (уже 4.5), ротация «не чаще 1 раза в 6 недель» как предупреждение редактору, слоты витрин (4.6) с источником, доля новых брендов в упоминаниях (карта §7.1 — цель ≥40 %).
- **API:** админ `GET /api/admin/editorial/rotation`, `GET /api/admin/editorial/stats` (доля новых брендов, истекающие метки).
- **Тесты:** unit на расчёт ротации и доли новичков; e2e на предупреждение при частом упоминании.
- **Приёмка:** редакция работает без разработчика; маркировка продвижения не появляется (вне программы).

### 4.14 Цикл 12 — поддержка и правовые поверхности

**Карта:** §1.6 (`HLP-01…HLP-11`, `LEG-01…LEG-11`), §2.17 (`HLPF-01…HLPF-06`), `ADM-35/36/40`, §5.17 (тикеты, SLA), §8.4 (SLA поддержки).
**Решения:** `D-03` (тексты), `D-19` (реквизиты), `D-05` (чеки).

#### 4.14.1 Этап 12.1 — Тикеты поддержки (L)

- **Карта:** `HLP-04/05`, `HLPF-01…03`, `ADM-35/36`, `STU-31`, `S-C01`, §8.4 (первый ответ ≤ 24 ч).
- **Данные** (новая схема `support`): `Ticket` (категория, приоритет, SLA, статус, связка с заказом/брендом/пользователем, канал, язык), `TicketMessage` (автор, вложение), `TicketMacro` (шаблон с переменными), `TicketRating` (CSAT — P1), `KbArticle` (12.2).
- **API:** `POST /api/support/tickets` (гость по e-mail/токену, покупатель, бренд), `GET /api/support/tickets/:token` (гостевая ссылка), `GET/POST /api/me/tickets`, `POST /api/studio/support/tickets`, админ `GET /api/admin/tickets`, `POST …/:id/assign|reply|close|macro`.
- **Логика:** первый ответ ≤ 24 ч в рабочие дни; эскалация; предзаполненный контекст заказа (`HLPF-02`); макросы с переменными заказа; связка с `Dispute`.
- **Тесты:** e2e создание тикета гостем и брендом, SLA-таймер и просрочка; unit на подстановку переменных макроса.

#### 4.14.2 Этап 12.2 — Help center (M)

- **Карта:** `HLP-01/02/03/08/09/10`, `HLPF-01`, `ADM-36`, §7.4 (правила отзывов — текст).
- **Данные:** `KbSection`, `KbArticle` (версия, даты, «помогло/не помогло»), `KbSearch` (индекс).
- **API:** `GET /api/help/sections`, `GET /api/help/articles/:slug`, `POST /api/help/articles/:slug/feedback`; админ CRUD.
- **Web:** `/help`, `/help/:section`, `/help/:section/:article`, поиск, оценки; ссылки из ошибок и писем (deep-link).
- **Тесты:** web на поиск и состояния; e2e на публикацию и снятие статьи.
- **Заглушки:** тексты статей — контент редакции, не код; юридические — `ST-05`.

#### 4.14.3 Этап 12.3 — Правовые документы и версии (M)

- **Карта:** `LEG-01…LEG-11`, `ADM-40`, §7.3 (маркировки), `ACC-20` (согласия), §5.17 (изменение правил за 30 дней).
- **Данные:** `LegalDocument` (тип, версия, даты, статус `DRAFT|ACTIVE|ARCHIVED`, требование повторного согласия), `LegalAcceptance` (пользователь/бренд, версия, дата, IP/UA — только для доказательства).
- **API:** публичные `GET /api/legal/:document`, `GET /api/legal/:document/versions`; `POST /api/legal/:document/versions` (админ); принятие — при регистрации, при обновлении договора продавца, при изменении условий.
- **Web:** страницы `/legal/*`, просмотр версий, уведомление о необходимости принять новую версию (3.3, 3.4).
- **Тесты:** e2e на обязательное согласие при регистрации; на отказ доступа к payout без принятой версии; на 30-дневное уведомление (outbox).
- **Заглушки:** тексты `draft-0` (`ST-05`), реквизиты — заглушка (`D-19`).

### 4.15 Цикл 13 — аккаунт: безопасность и данные субъекта

**Карта:** `ACCF-02/03/05/08/09`, `ACC-19/20/24`, §2.8, `ACCF-13` (P1), §5.17 (уведомления безопасности).
**Решения:** `D-03` (152-ФЗ, сроки хранения, согласия), `D-16` (2FA).

#### 4.15.1 Этап 13.1 — Сессии и безопасность аккаунта (M)

- **Карта:** `ACC-19`, `ACCF-03/05`, `TS-14`, остаток Gate 2 из `DOC/ROADMAP.md` (сброс пароля, подтверждение e-mail).
- **Данные:** `Session` (уже есть) + `SessionDevice` (UA/IP-хеш, город — грубо), `PasswordResetToken` (хеш, срок, одноразовость), `EmailVerificationToken`.
- **API:** `GET /api/me/sessions`, `DELETE /api/me/sessions/:id`, `DELETE /api/me/sessions` (все, кроме текущей), `POST /api/auth/password/reset-request|reset`, `POST /api/auth/email/verify-request|verify`.
- **Правила:** подтверждение e-mail обязательно до первого отзыва/сообщения (`ACCF-02`); уведомления о новых входах, смене пароля и e-mail не отключаются; при подозрительном входе — принудительный сброс сессий.
- **Тесты:** e2e сброса пароля (старые сессии отзываются), подтверждения e-mail, завершения сессий; unit на одноразовость токенов.

#### 4.15.2 Этап 13.2 — Права субъекта данных: экспорт и удаление (L)

- **Карта:** `ACC-20/24`, `ACCF-08/09`, `ADM-21`, `E-06`, §5.17 (экспорт готов, аккаунт удалён).
- **Данные:** `DataExportRequest` (статус, ссылка, срок), `AccountDeletionRequest` (причина, блокеры, `scheduledAt`), `ConsentRecord` (тип, версия, дата, источник).
- **Логика:** удаление откладывается до закрытия активных заказов, споров и возвратов; финансовые записи хранятся по закону (какие именно — `D-03`); удаление персональных данных ≠ удаление денежных записей; экспорт собирается асинхронно и отдаётся ссылкой с ограниченным сроком.
- **API:** `POST /api/me/data-export`, `GET /api/me/data-export/:id`, `POST /api/me/deletion`, `DELETE /api/me/deletion` (отмена), `GET/PATCH /api/me/consents`.
- **Jobs:** `DataExportWorker`, `AccountDeletionWorker` (исполнение по расписанию, повторная проверка блокеров).
- **Тесты:** e2e на блокеры удаления (`409 DELETION_BLOCKED` с перечнем), на исполнение после закрытия заказов, на удаление AI-истории и референсов вместе с аккаунтом.

### 4.16 Цикл 14 — админ-платформа и эксплуатация

**Карта:** §8.2 (роли), §8.3 (матрица прав), §8.4 (инструменты, SLA), `ADM-37/39`, `ADF-01/06/14/15/16`, §2.15 (`LOC-03/04/05/07`), `ADM-31`.
**Решения:** `D-04` (регионы/ограничения), `D-14` (реклама — нет).

#### 4.16.1 Этап 14.1 — Роли 8.2/8.3 и доступ (L)

- **Карта:** §8.2, §8.3 (матрица), `ADM-39`, `ADF-06` (имперсонация — P1), §5.17 (получатели финансовых событий).
- **Данные:** роли `SUPERADMIN|BRAND_CURATOR|PRODUCT_MODERATOR|TRUST_SAFETY|EDITOR|EDITOR_IN_CHIEF|SUPPORT|FINANCE|ANALYST|LOCALIZATION|MARKETING`; `StaffRoleAssignment` (роль, области: категории/регионы, срок); декларативная матрица прав в коде + тест на каждую ячейку.
- **API:** админ `GET/POST /api/admin/access/roles`, `GET /api/admin/access/matrix`; enforcement guard на API по разделу и области; UI скрывает недоступные разделы.
- **Правила:** «четыре глаза» (10.5) для финансовых корректировок, закрытия бренда и изменения комиссии; имперсонация — только чтение, с причиной и записью в аудит (P1).
- **Тесты:** unit на матрицу (роль × раздел × область); e2e на `403 ROLE_REQUIRED` во всех запрещённых комбинациях (выборка автоматически из матрицы).
- **Приёмка:** ни один сотрудник не может получить доступ вне своей области; старшие уровни — расширение лимитов, а не новая роль.

#### 4.16.2 Этап 14.2 — Админ-аналитика и экспорт (M)

- **Карта:** `ADM-37`, `FIN-11`, `ADF-14/15/16`, §8.4 (экспорт с журналированием), §12.3 (метрики фаз).
- **Данные:** `MetricSnapshot` (GMV, net revenue, take rate, contribution margin, заказы, споры, chargeback rate, zero-result rate, доля новых брендов), `ReportExport` (тип, период, автор, ссылка, журнал).
- **API:** `GET /api/admin/analytics?from=&to=&groupBy=`, `POST /api/admin/exports`, `GET /api/admin/exports/:id`.
- **Правила:** персональные данные в экспорт — только ролям с правом; каждый экспорт пишется в аудит; GMV не равен выручке.
- **Тесты:** integration на совпадение сумм с леджером; unit на расчёт take rate.

#### 4.16.3 Этап 14.3 — Локализация форматов и регионы (M)

- **Карта:** `LOC-03/04/05/07`, `ADM-31`, `SYS-09`, `N-35` (P1), §5.17 (SLA в TZ бренда).
- **Работа:** единые форматтеры (даты `ДД.ММ.ГГГГ`, числа с пробелом, рубли), МСК для покупателя, TZ бренда для SLA; справочник населённых пунктов и зон доставки; ограничения категорий по регионам/товарам; экран `SYS-09` «вне зоны доставки»; лист ожидания региона (P1, только сбор).
- **API:** `GET /api/geo/regions`, `GET /api/geo/shipping-availability?shopId=&region=`, админ CRUD регионов и ограничений.
- **Тесты:** unit на форматтеры и на расчёт доступности; e2e на `SYS-09` и на блокировку покупки в недоставляемый город.
- **Заглушки:** без ФИАС/внешних API (`ST-16`).

#### 4.16.4 Этап 14.4 — Наблюдаемость и эксплуатация (M)

- **Карта:** §8.4 (внутренние SLA), `SYSF-02`, `ROADMAP` P2 (логи, распределённый rate limit, Outbox).
- **Работа:** структурированные логи с `requestId`, `userId` (хеш), `durationMs`; метрики очередей и воркеров; health/ready; алерты по латентности и доле fallback поиска; распределённый rate limit (порт `RateLimiter` + реализация в памяти для dev); runbook в `DOC/TROUBLESHOOTING.md`.
- **Тесты:** unit на редактирование персональных данных в логах; integration на метрики.
- **Приёмка:** инцидент восстанавливается по логам и метрикам без доступа к БД вручную.

### 4.17 Цикл 15 — приёмка пилота

**Карта:** §12.2 (10 процессов MVP), §12.3 (критерии фаз), `SYSF-01…07`, §3.3 (UX-правила), §6.5 (метрики AI).
**Решения:** `D-20` (порядок запуска, состав ядра брендов).

#### 4.17.1 Этап 15.1 — Доступность WCAG 2.2 AA (M)

- **Карта:** `SYSF-04`, §0 правило 5, §3.3 (клавиатура, галерея без мыши), `LEG-08`.
- **Работа:** аудит всех ключевых экранов (витрина, checkout, кабинеты, админка, Journal), исправления, отчёт с перечнем отклонений и сроками; проверка `prefers-reduced-motion`, контраста, alt, ARIA-landmarks, порядка фокуса.
- **Тесты:** автоматические проверки разметки в web-тестах + ручной чек-лист в `DOC/DEMO.md`.
- **Приёмка:** отклонений уровня A/AA нет; отчёт приложен к `DOC/history/dev_stages/`.

#### 4.17.2 Этап 15.2 — Производительность (M)

- **Карта:** `SYSF-05`, §6.5 (латентность поиска), §9 (адаптивные изображения).
- **Работа:** Core Web Vitals на ключевых страницах, размер бандла, кэш-заголовки, ленивая загрузка галерей, `srcset`, лимиты листинга, индексные проверки поиска.
- **Тесты:** замеры до/после, бюджет размера бандла, `explain analyze` на тяжёлых запросах (без фиксации чисел в документации — только условия).

#### 4.17.3 Этап 15.3 — SEO и аналитика с согласием (M)

- **Карта:** `SYSF-06/07`, `NAV-06` (cookie consent), §6.5 (метрики поиска).
- **Работа:** sitemap по всем разделам, canonical, `noindex` для низкоценных фильтров, структурированные данные (Product/Offer/Breadcrumb/Article), события аналитики только после согласия, отказ от необязательных cookies по умолчанию.
- **Тесты:** integration sitemap, web-тест на отсутствие аналитических запросов без согласия.

#### 4.17.4 Этап 15.4 — Сквозной smoke 10 процессов MVP (M)

- **Карта:** §12.2 (перечень процессов), §10 (сценарии `S-B*`, `S-S*`, `S-E*`, `S-M*`, `S-C*`, `S-F*`).
- **Артефакт:** `API/scripts/smoke-pilot.mjs` — проходит: заявка → допуск → онбординг → go-live; публикация с модерацией; discovery и AI; мультибрендовый checkout; принятие/изготовление/задержка/отправка; возврат и спор; hold/выплата/сверка; жалоба и IP; уведомления и тикет; права субъекта данных.
- **Тесты:** скрипт против поднятого API с fake-провайдерами; результат — в отчёте этапа.
- **Приёмка:** все 10 процессов проходят на демо-стенде без ручных SQL-правок.

#### 4.17.5 Этап 15.5 — Критерии Фазы 0 → Фаза 1 (S)

- **Карта:** §12.3 (таблица фаз).
- **Артефакт:** чек-лист приёмки (0 критичных инцидентов оплаты за 4 недели, сверка без неразрешённых расхождений, аудит доступности, SLA поддержки, шаблоны работают), решение владельца о публичном запуске, обновление `DOC/ROADMAP.md` и `DOC/DEMO.md`.

---

## 5. Сквозные требования

### 5.1 Деньги

- Все суммы — целые копейки (`*Minor`), без `Decimal`/float; форматирование только на фронтенде (₽, пробел как разделитель тысяч).
- Любая денежная мутация идёт через один use case: валидация → идемпотентность → транзакция → леджер → событие. Прямое обновление баланса запрещено.
- Снимки (`commissionRateBps`, `platformFeeMinor`, `sellerPayoutMinor`, цена позиции) фиксируются в заказе на момент оплаты и не пересчитываются (карта `E-07`).
- Отрицательные суммы допустимы только в леджере (сторно) и никогда — в цене товара.
- Refund не может превышать оплаченную сумму по заказу за вычетом уже возвращённого.

### 5.2 Статусы и переходы

- Каждая машина состояний — явная таблица переходов в домене + тест на все пары (разрешённые и запрещённые).
- Недопустимый переход — `412 INVALID_STATUS_TRANSITION` (или `*_INVALID_TRANSITION` для доменных машин); запрет возврата из финальных состояний.
- Каждый переход пишет историю (`OrderStatusHistory` уже есть; аналогично для бренда, товара, возврата, спора, выплаты).
- Флаги («Задержан», «Требует действия») не меняют статус, а живут отдельными полями.

### 5.3 Уведомления

- Только через `NotificationService` и outbox (0.4).
- Каждое уведомление — deep-link на страницу действия (карта §5.17).
- Транзакционные и события безопасности не отключаются; маркетинговые — только с согласием.
- Финансовые события получают только роли «Владелец» и «Финансы».

### 5.4 Доступность и UX-правила

- WCAG 2.2 AA: клавиатура, видимый фокус, ARIA-landmarks, alt-тексты, контраст, `prefers-reduced-motion`.
- Запрещены ложная срочность, выдуманные счётчики и «12 человек смотрят» (карта §3.3); остаток показывается только реальный (≤3).
- Каждая страница имеет состояния: загрузка, пусто, ошибка, успех; действия, требующие входа, объясняют это до потери данных.

### 5.5 Тестирование

- Unit — на доменные правила и машины состояний; e2e — на маршруты и сквозные сценарии; integration — на проекции, леджер и конкурентность.
- Фейки только существующие/расширяемые (`FakePaymentProvider`, `InMemoryObjectStorage`, `FakeEmbeddingProvider`, `FileMailSender`, `FakeVerificationProvider`); реальные внешние запросы запрещены.
- Метрики, зависящие от данных (здоровье, fair exposure), тестируются на фикстурах.
- Два e2e-прогона одновременно не запускаются (`fileParallelism: false`).

### 5.6 Производительность

- Целевые Core Web Vitals «good» (карта `SYSF-05`); адаптивные изображения из существующих `card`/`thumb`.
- Латентность поиска p95: текст < 500 мс, фото < 2 с (карта §6.5) — измеряется, а не предполагается.
- Долгие операции (экспорт, батч выплат, пересчёт метрик) — воркеры с идемпотентностью и статусом.

### 5.7 Безопасность и данные

- Cookie входа HttpOnly, CSRF double-submit, rate limit на публичных маршрутах; 2FA для критичных ролей.
- Персональные данные не попадают в логи (только идентификаторы и хеши); экспорт данных — с журналированием.
- Файлы: проверка формата по содержимому, EXIF-strip, приватные референсы AI.
- Приостановка бренда немедленно блокирует новые заказы и покупку, открытые заказы обрабатываются по `E-01`.

### 5.8 Документация и отчёты

- Нормативные документы обновляются в том же этапе; формулы и инварианты — в `DATA-MODEL.md` и ADR.
- Каждый закрытый этап — отчёт по шаблону 0.9 и строка в журнале 0.10.
- Исторические документы (`docs/history/`) задним числом не правятся.

---

## 6. Риски

| Риск | Проявление | Снижение |
|---|---|---|
| Взрыв объёма: P0 карты ≈ вся платформа | цикл не закрывается, качество падает | жёсткая последовательность, журнал статусов, отложенное — в разделе 0.3 |
| Деньги без целостности | расхождения, двойные refund | леджер (9.2) и инварианты **до** выплат (9.3); сверка (9.4) до запуска |
| Юридические неопределённости (`D-01…D-05`) | переделка после решения | конфиг/версии в данных, тексты-заглушки, никаких «придуманных» правил |
| Внешние провайдеры | сроки зависят от третьих лиц | порт + fake первым этапом, реальный адаптер отдельно |
| Миграция таксономии 5→6 (`D-06`) | потеря связи товаров с категориями | механизм атрибутов без смены дерева; перенос — отдельный обратимый шаг |
| Стоимость e2e | медленные прогоны | точечные прогоны, полный `api:check` на закрытии этапа |
| Scope creep в UI | страницы переделываются | страницы делаются один раз по sitemap (4.1), дальше только данные и состояния |
| Ложная готовность | «заглушка» в проде | реестр 3.2, видимость режима в ответах и UI, отчёты |

---

## 7. Критерии выхода фаз

### 7.1 Десять процессов MVP (карта §12.2)

| # | Процесс | Этапы |
|---|---|---|
| 1 | Заявка → допуск → онбординг → go-live | 3.1–3.3 |
| 2 | Публикация товара с автопроверкой и ручной модерацией | 2.2–2.3 |
| 3 | Discovery: каталог, фильтры, AI (текст + базовый визуальный), подборки, NEW NAMES | 1.x, 4.2, 4.5, 5.1–5.2, 11.1 |
| 4 | Мультибрендовый checkout с гостевым режимом | 6.1–6.5 |
| 5 | Исполнение: принятие, изготовление, задержка с решением покупателя, отправка, доставка | 7.1–7.3 |
| 6 | Отмены, возвраты, refunds, споры, chargebacks | 7.4, 8.1–8.4 |
| 7 | Hold, выплаты, леджер и ежедневная сверка | 9.2–9.4 |
| 8 | Жалобы, IP-претензии, санкции, аппеляции с журналом решений | 10.1–10.2, 10.5 |
| 9 | Транзакционные уведомления, поддержка с SLA | 0.4, 12.1 |
| 10 | Доступность WCAG 2.2 AA, cookies, права субъекта данных | 13.2, 15.1, 15.3 |

### 7.2 Фазы (карта §12.3)

| Фаза | Готовность по этому плану |
|---|---|
| Фаза 0 — закрытая бета | циклы 0–13 закрыты; 10 процессов проходят (15.4); сверка без расхождений; аудит доступности |
| Фаза 1 — публичный пилот (P0) | цикл 14 закрыт; критерии 12.3 измеряются (zero-result, споры, chargeback rate, NPS) |
| Фаза 2 — Brand Ecosystem (P1) | отдельная программа: подписки, отзывы P1-часть, дропы, AI-B, полные роли, расширенная аналитика |
| Фаза 3 — масштабирование (P2) | продвижение, этикетки, подарочные карты, регионы, community P2 |
| Фаза F — Open Requests | только после сигналов спроса в `ADM-33` |

---

## 8. Что дальше

1. Исполнитель начинает с этапа **A** (закрытие «Кабинетов v1», этапы 2–8) — зависимости отмечены в отчётах этапов.
2. Параллельно владелец и юристы закрывают `D-*` из раздела 2; до решения действуют дефолты из карты и заглушки из раздела 3.
3. После каждого цикла обновляются `DOC/ROADMAP.md`, журнал 0.10 и нормативные документы; после Фазы 0 — пересматриваются P1-приоритеты.
4. Все изменения продуктовой карты фиксируются в самом документе карты (он остаётся источником продуктовой истины), а план — только в части исполнения.
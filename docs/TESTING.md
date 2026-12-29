# Тестирование

## Уровни

| Уровень | Где | Что проверяет | Нужна БД |
|---|---|---|---|
| Unit | `apps/api/src/**/*.spec.ts` | домен, сервисы, DTO, конфиг | нет |
| E2E | `apps/api/test/e2e/*.e2e-spec.ts` | HTTP-сценарии на реальном приложении и SQL | да |
| Integration | `apps/api/test/integration/*.integration-spec.ts` | резервы, транзакции, векторы | да |
| Web | `apps/web/src/**/*.test.{ts,tsx}` | компоненты, API-клиент, деньги | нет |

## Команды

```powershell
npm run api:test                 # unit + e2e/integration
npm run api:check                # lint + depcruise + typecheck + всё API
npm run web:check                # eslint + tsc + vitest
npm run check:all                # и то, и другое
npm run api:build / web:build    # сборка
```

Числа тестов не фиксируются в документе: они меняются при каждом добавлении теста, а в
отчётах этапов (`docs/history/dev_stages/`) это исторические снимки. Ориентируйтесь на вывод
`npm run api:test` и `npm run web:test`. E2E-аккаунты регистрируются через `apps/api/test/support/auth.ts`
(`registerUser`/`loginUser`), оплата в тестах — `PAYMENT_FAKE_MODE=auto`.

Текущее состояние и активный план — [`docs/STATUS.md`](STATUS.md) и [`docs/product/product-map-plan-v1.md`](product/product-map-plan-v1.md). Матрица проверок по областям — `.clinerules/10-workflow.md`.

## Тестовая БД

`apps/api/test/env.ts` **принудительно** переопределяет `DATABASE_URL`:

```text
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ??
  postgresql://postgres:postgres@localhost:5433/art_shop_test?schema=public
```

- `search-schema-isolation.spec.ts` проверяет, что runtime-код `search` не содержит SQL к
  `"catalog".`, `"cart".`, `"orders".`;
- `art_shop_test` создаётся и мигрируется в `globalSetup`;
- перед прогоном `TRUNCATE` очищает заказы, платежи, корзины, idempotency, search-таблицы и
  outbox/журнал/канальные настройки уведомлений (шаблоны приходят миграцией);
- **никогда** не указывайте `TEST_DATABASE_URL` на dev-базу `art_shop`;
- тесты идут `fileParallelism: false`, таймаут 30 с.

## Изоляция внешних сервисов

- AI: `apps/api/test/env.ts` удаляет `AI_API_KEY`/`AI_BASE_URL`, ставит
  `EMBEDDING_WORKER_ENABLED=false`; используется `FakeEmbeddingProvider`
  (детерминированные нормализованные векторы, управляемые сбои);
- S3: `InMemoryObjectStorage`, реальный MinIO для тестов не нужен;
- оплата: `PAYMENT_FAKE_MODE=auto`, `PAYMENT_EXPIRY_WORKER_ENABLED=false`;
- maintenance-воркеры: `MEDIA_CLEANUP_WORKER_ENABLED=false`,
  `SEARCH_MAINTENANCE_WORKER_ENABLED=false`, `ORDER_MAINTENANCE_WORKER_ENABLED=false`;
- письма: `NOTIFICATION_WORKER_ENABLED=false`, `MAIL_TRANSPORT=file`,
  `MAIL_OUTBOX_DIR=.mail-test` (каталог чистится в `globalSetup`); e2e
  `notifications-outbox.e2e-spec.ts` вызывает `NotificationOutboxWorker.runOnce()` вручную и
  проверяет `.eml`-файл — сеть и SMTP не нужны;
- словарь характеристик: e2e `taxonomy-attributes.e2e-spec.ts` проверяет на реальной БД CHECK
  формы значения, частичный уникальный индекс, `unit` для чисел, формат `code` и `RESTRICT` при
  удалении; фикстуры (категории, определения, товар) спека создаёт сама, `seed:taxonomy` в тестах
  не запускается;
- API таксономии и атрибуты товара: e2e `taxonomy.e2e-spec.ts` (публичный `GET /api/taxonomy`,
  админ-CRUD словаря, `ATTRIBUTE_IN_USE`/`ATTRIBUTE_CODE_TAKEN`, скрытые категории и определения,
  счётчики опубликованных товаров) и `product-attributes.e2e-spec.ts` (валидация `attributes` у
  продавца, `422 ATTRIBUTE_REQUIRED` на публикации и в `bulk`, смена категории, копия товара);
  фикстуры спеки создают сами, `seed:taxonomy` в тестах не запускается;
- фильтры листинга (этап 1.3): e2e `listing-attributes.e2e-spec.ts` — `SELECT`/`MULTISELECT`
  (`OR` внутри кода), `NUMBER`-диапазоны, `BOOL`, `AND` между кодами, keyset-курсор с фильтром,
  `422 details.attributes`, скрытый предок скрывает листинг/фильтр категории/карточку;
  `search.integration-spec.ts` проверяет, что скрытая категория исчезает из поиска и даёт
  `404 CATEGORY_NOT_FOUND` в фильтре категорий;
- гибридный поиск и чипы (этап 5.1): unit `query-normalization.spec.ts` (нормализация,
  транслит, синонимы, стемминг), `search-intent.spec.ts`, `attribute-extraction.spec.ts`
  (цена, категория, атрибуты, `skip`), `rrf.spec.ts`; integration
  `search-golden.integration-spec.ts` — golden set из 55 запросов (нормализация, намерение,
  чипы, включая «ceramika» → «керамика»), выдача по чипам, `skip`, `attr[...]`, `suggest`;
  e2e `search.e2e-spec.ts` — фолбэк на FTS при выключенном провайдере, `meta`, `suggest`,
  `422` на неизвестный код `attr[...]`;
- визуальный поиск и похожие (этап 5.2): unit `image-features.spec.ts` (цвет, тон,
  насыщенность, форма кадра, текст описания), `similar-diversification.spec.ts` (исходный
  бренд вне первых 4 позиций), `sharp-image-analyzer.spec.ts` (средний цвет и кадрирование),
  `visual-search.service.spec.ts` (TTL референса, гостевая сессия, `degraded`, `422
  IMAGE_REJECTED`, удаление вектора вместе с файлом, очистка истёкших); e2e
  `visual-search.e2e-spec.ts` — загрузка референса гостем, приватный файл `media/private/*`,
  чужой референс `404`, удаление, недопустимый файл, «похожие» без исходного бренда в топ-4;
- fair exposure, обратная связь и консоль качества (этап 5.3): unit `fair-exposure.spec.ts`
  (6 товаров одного бренда: ≤2 подряд и ≤4 в топ-24, квота новых брендов, поиск по бренду без
  ограничений), `ndcg.spec.ts` (`NDCG@10`, средний по golden set), `search-quality.spec.ts`
  (доли, концентрация топ-10 %, доля новых брендов), `search-quality.service.spec.ts` (метрики
  периода, срез с NDCG без записи запросов, нормализация синонимов, разметка golden set);
  integration `search-quality.integration-spec.ts` — сырые счётчики периода (zero-result,
  оценки, топ-запросы, показы брендов), метрики и сохранение среза; e2e
  `search-feedback.e2e-spec.ts` — `queryId` и итог выдачи, `POST /api/search/feedback` гостем и
  вошедшим, `422`, `403 ROLE_REQUIRED` покупателю и модератору, метрики редактору, правка
  синонимов, golden set и срез с NDCG;
- история AI и приватность (этап 5.4): unit `ai-history.service.spec.ts` (история запросов и
  референсов, opt-in по умолчанию `false`, удаление файла и вектора, чужой референс `404`);
  e2e `ai-history.e2e-spec.ts` — гостю `401`, история запросов и референсов, включение
  согласия, бренд не видит референсы покупателя, удаление элемента и всей истории уносит файл
  (`mediaAsset.status = DELETED`) и вектор;
- характеристики в карточке и редакторе (этап 1.4): unit `describeProductAttributes` и e2e
  `listing-attributes.e2e-spec.ts` (карточка отдаёт `material: "Хлопок"`, `god: 2021`, у товара
  без значений — пустой массив); web — `features/taxonomy/{applicable,draft}.test.ts` (зеркало
  наследования и черновики), `features/admin/TaxonomyPage.test.tsx` (CRUD словаря, `409`),
  `features/admin/CategoriesPage.test.tsx` (витринные поля и бейдж «скрыта»),
  `features/seller/ProductAttributesFields.test.tsx`, `ProductForm`/`ProductEditForm`
  (payload `attributes`, сброс при смене категории), `SellerProducts` (`422 ATTRIBUTE_REQUIRED`
  названиями характеристик), `ProductPage` (`PDP-09`, пустая секция скрыта);
- наличие и сроки (этап 2.1): unit `catalog/domain/availability.spec.ts` — инварианты пяти режимов
  и `describeAvailability` (подпись, бейдж, дата отправки, остаток); e2e
  `product-availability.e2e-spec.ts` — несовместимые поля режима, `MADE_TO_ORDER` в карточке,
  `PREORDER` с прошедшей/будущей датой, тираж, единственный экземпляр в корзине, CHECK в БД и
  повторная публикация с истёкшей датой; web — `features/seller/availability.test.ts`
  (бейджи плитки и валидация формы), `ProductForm`/`ProductEditForm` (payload режима и ошибки),
  `ProductPage` (подпись наличия, блокировка покупки), `ProductGrid` (бейдж режима);
- автопроверка карточки (этап 2.2): unit `catalog/domain/listing-quality.spec.ts` — семь правил
  (обязательные характеристики, фото и разрешение, описание, запрещённые слова, медиана цены,
  дубликаты по хешу/ссылке), порог 60 и границы оценки; e2e `product-quality.e2e-spec.ts` —
  `CHANGES_REQUESTED` с замечаниями по полям без смены статуса, `AUTO_REVIEW` и повторная подача,
  запрещённое слово, обязательная характеристика, автопроверка после существенной правки
  опубликованного товара, дубликаты и размеры через файлы `media` (web в этапе не менялся);
- ручная модерация листинга (этап 2.3): unit `catalog/domain/moderation-queue.spec.ts` — правило
  очереди (риск-категории, первые 10 товаров бренда), машина состояний `take/approve/
  request-changes/hide/escalate`, обязательность причин и коды словаря, мягкий гейт публикации;
  e2e `product-moderation-queue.e2e-spec.ts` — `PENDING` и `412 MODERATION_REQUIRED` при
  публикации, `take/request-changes` с `422`/`412`, письма бренду в outbox, скрытие из очереди,
  лимит 10 товаров и риск-категория, сортировка и фильтры `state`/`age`; web —
  `features/admin/ModerationQueuePage.test.tsx`, `features/seller/SellerChangesPage.test.tsx`;
- очередь заявок, чек-лист и Brand 360 (этап 3.2): unit `shops/domain/application-checklist.spec.ts`
  (8 критериев, `CHECKLIST_INCOMPLETE`/`CHECKLIST_BLOCKED`, неблокирующий визуал),
  `application-risk.spec.ts` (`RISK_CATEGORY`/`REAPPLY`), `onboarding-checklist.spec.ts` (9 шагов
  §4.2); e2e `brand-application-queue.e2e-spec.ts` — фильтры `stage`/`risk`/`curator`, словарь
  причин, назначение куратора (`ASSIGNEE_NOT_STAFF`, `ACCOUNT_NOT_FOUND`), отказы валидации
  решения, отказ с письмом `application.decision` в outbox, одобрение с онбординг-чек-листом,
  Brand 360 и заметки staff; web — `features/admin/ApplicationQueuePage.test.tsx`,
  `BrandReviewPage.test.tsx`, `Brand360Page.test.tsx`;
- онбординг, KYC-порт, договор и go-live (этап 3.3): unit
  `shops/domain/onboarding-progress.spec.ts` (9 шагов из фактов, прогресс, блокеры,
  `409 ONBOARDING_INCOMPLETE`, `stepsChanged`); e2e `studio-onboarding.e2e-spec.ts` — чек-лист
  одобренного бренда, go-live без договора и KYC (`409`), принятие версии договора и
  идемпотентность, fake-KYC в `auto` (`VERIFIED`), go-live и повтор, новая версия договора
  возвращает требование, шаги из данных бренда (Brand Space, доставка, политики, три товара),
  `404 ONBOARDING_NOT_STARTED` и `403 ROLE_REQUIRED`; e2e `studio-verification-manual.e2e-spec.ts`
  — `VERIFICATION_FAKE_MODE=manual`: `PENDING`, `refresh` без решения, `decline`/`approve`,
  самовосстановление чек-листа у бренда, одобренного до 3.2; web —
  `features/seller/OnboardingPage.test.tsx`, `VerificationPage.test.tsx`,
  `DocumentsPage.test.tsx`;
- команда бренда и права (этап 3.4): unit `shops/domain/shop-permissions.spec.ts` — все пары
  «роль × действие» (6 × 9) по PRODUCT_MAP §4.10, `403 ROLE_REQUIRED` с `details`,
  `shop-team.spec.ts` — срок 7 дней, `410 INVITATION_EXPIRED`, `409 INVITATION_ALREADY_USED`,
  лимит P0, `409 CANNOT_REMOVE_OWNER`; e2e `studio-team.e2e-spec.ts` — карта прав владельца,
  приглашение существующего аккаунта (письмо `team.invitation`, карточка, принятие, роль
  `SELLER`), матрица на API (`CATALOG`/`ORDERS`/`TEAM`/`AGREEMENT`/`BRAND_SPACE`), повторное
  приглашение и отказ, `410 INVITATION_EXPIRED`, регистрация по приглашению, лимит
  `TEAM_LIMIT_REACHED`, `CANNOT_REMOVE_OWNER`, смена роли и удаление участника, `SELLER` без
  бренда, `INVITATION_EMAIL_MISMATCH`; web — `features/seller/TeamPage.test.tsx`,
  `features/auth/InvitationPage.test.tsx`;
- двухфакторная проверка (этап 3.5): unit `identity/domain/totp.spec.ts` — векторы RFC 6238
  (HMAC-SHA1, 8 и 6 цифр), окно ±30 секунд, `otpauth://`-ссылка; `recovery-code.spec.ts` — формат,
  нормализация, sha256-хеш; `identity/application/mfa.service.spec.ts` — `setup`/`verify`/`disable`,
  шифртекст секрета, `MFA_FAILED`, `409 MFA_DISABLE_FORBIDDEN`, одноразовость резервного кода;
  `shared/kernel/web/auth/mfa.guard.spec.ts` — `@RequireMfa()`, роли principal и `shopAccess`;
  e2e `auth-mfa.e2e-spec.ts` (флаг требований включён через `overrideProvider(APP_CONFIG)`) —
  включение 2FA и резервные коды, `login` с challenge без cookie, challenge-токен не годится
  как access-cookie, одноразовый резервный код, отключение, `403 MFA_REQUIRED` для staff без
  2FA и проход после включения; web — `features/auth/MfaPage.test.tsx`,
  `features/auth/LoginPage.test.tsx` (второй шаг входа), `features/account/AccountSecurityPage.test.tsx`;
- отпуск, приостановка и закрытие бренда (этап 3.6): unit
  `shared/kernel/schedule/vacation.spec.ts` — фазы окна, сдвиг даты отправки и срока
  изготовления, SLA принятия с даты окончания отпуска; `shops/domain/vacation.spec.ts` —
  витринные статусы, `describeShopVacation`, `422 VACATION_INVALID`, `409 SHOP_ON_VACATION`
  и `409 SHOP_CLOSING`, `shopShiftShipDate`/`shopExtraLeadDays`, `412 INVALID_STATUS_TRANSITION`;
  `shops/application/vacation.service.spec.ts` — включение/снятие отпуска, идемпотентность,
  закрытие с открытыми заказами и без них; `catalog/domain/availability.spec.ts` — отпуск
  сдвигает `shipDate`, `HIDE_BUY` снимает `canBuyNow`; `shops/application/shops.service.spec.ts`
  — `410 SHOP_SUSPENDED`, бренд в отпуске на витрине, ленивое завершение истёкшего отпуска;
  e2e `shop-vacation.e2e-spec.ts` — `HIDE_BUY` в корзине и checkout (`409 SHOP_ON_VACATION`),
  отмена отпуска и успешный checkout, `EXTEND_LEAD_TIME` продаёт, `410 SHOP_SUSPENDED`
  (`SYS-10`) и исключение из списка брендов, закрытие ждёт открытый заказ (`409 SHOP_CLOSING`)
  и закрывается после его отмены; `brand-approval.e2e-spec.ts` обновлён на `410 SHOP_SUSPENDED`;
  web — `features/seller/VacationPage.test.tsx`, `features/shop/BrandSpacePage.test.tsx`,
  `features/product/ProductPage.test.tsx` (плашка отпуска, `SYS-10`);
- URL-каркас и системные состояния (этап 4.1): unit `catalog/application/catalog.service.spec.ts`
  — `getProductById` (карточка по id, `410 PRODUCT_GONE`, `404 PRODUCT_NOT_FOUND`, `410 SHOP_SUSPENDED`
  через витринные правила бренда); e2e `catalog-card-by-id.e2e-spec.ts` — тот же ответ, что у карточки
  по slug бренда, недоступный товар `410 PRODUCT_GONE`, неизвестный id `404`, приостановленный бренд
  `410 SHOP_SUSPENDED`; web — `app/paths.test.ts` (публичные адреса и карта старого `/catalog`),
  `app/LegacyRedirects.test.tsx`, `lib/slugId.test.ts`, `ui/SystemPage.test.tsx` (коды и `systemCodeFor`),
  `ui/CookieConsent.test.tsx`, `ui/Breadcrumbs.test.tsx`, `features/catalog/CategoryPage.test.tsx`
  (канонический адрес, 404 категории), `features/catalog/CatalogPage.test.tsx` (раздел, метка,
  рейл, сбой и пустое состояние), `features/search/SearchPage.test.tsx`,
  `features/shop/BrandTermsPage.test.tsx`; обновлены ожидания ссылок в тестах каталога, PDP,
  витрины бренда, архива, коллекций и кабинета;
- листинги: фильтры, сортировки, чипы, счётчик (этап 4.2): unit `catalog/domain/listing-cursor.spec.ts`
  (курсоры `v3` для «Рекомендуем» и «Быстрой отправки», мусор и чужая версия),
  `catalog/domain/listing-facets.spec.ts` (срок отправки и корзины), `catalog/application/catalog.service.spec.ts`
  (`listListings`: фильтры в репозиторий, бренд и город, подкатегория и чужая ветка, фасеты с
  подписями и городами, курсор чужой сортировки); e2e `listings.e2e-spec.ts` — «Рекомендуем» по
  умолчанию, все сортировки, комбинации фильтров, фасеты и счётчик, keyset-курсор для составных
  сортировок, `422 INVALID_CURSOR`/`VALIDATION_ERROR`, `404 CATEGORY_NOT_FOUND`; web —
  `features/catalog/CatalogPage.test.tsx` (синхронизация URL и фильтров, чипы, счётчик `aria-live`,
  панель фильтров, подсказки `CAT-06`, сбой), `features/catalog/CategoryPage.test.tsx`
  (`category`/`sub`), `features/catalog/MegaMenu.test.tsx` (дерево, скрытие пустых подкатегорий,
  Escape и фокус), `features/catalog/listing-filters.test.ts`, `api/catalog.test.ts` (`listListings`);
- Brand Space и редактор блоков (этап 4.4): unit `shops/domain/space.spec.ts` (контраст WCAG,
  `422 CONTRAST_TOO_LOW` и согласие, нормализация блоков, `422 EXTERNAL_PURCHASE_CALL`,
  предупреждения `MISSING_ALT`), `shops/application/space.service.spec.ts` (название и лого на
  модерацию, блоки сразу, публикация, публичные страницы, решения по правкам); e2e
  `brand-space-editor.e2e-spec.ts` — черновик → публикация → витрина, `about`/`terms` с юрлицом
  и значком проверки, `NAME`/`LOGO` → `PENDING` и применение после `APPROVE`, `REJECT` без
  причины `422 MODERATION_REASON_REQUIRED`, `422 EXTERNAL_PURCHASE_CALL`, `422 CONTRAST_TOO_LOW`
  и сохранение с `acceptContrastWarning`, превью с предупреждениями, `410 SHOP_SUSPENDED` на
  всех публичных страницах, `403 ROLE_REQUIRED` для покупателя; web —
  `features/shop/BrandSpacePage.test.tsx`, `BrandAboutPage.test.tsx` (внешние ссылки `BRD-07`),
  `BrandTermsPage.test.tsx` (юрлицо и значок проверки), `features/seller/StudioSpaceEditorPage.test.tsx`
  (сохранение, название на модерацию, контраст с «Сохранить всё равно», публикация, превью
  desktop/mobile, правки на модерации), `features/seller/spaceEditor.test.ts`;
- доступность, SEO и OG витрины (этап 4.7): unit `editorial/domain/sitemap.spec.ts` (адреса
  категорий двух уровней, товара/бренда/подборки, экранирование XML, `lastmod`, `robots.txt`),
  `editorial/application/sitemap.service.spec.ts` (состав sitemap, скрытый и приостановленный
  бренд выпадают, без видимых брендов товары не запрашиваются); e2e `sitemap.e2e-spec.ts` —
  `GET /api/sitemap.xml` отдаёт только опубликованное и доступное (скрытый и снятый модератором
  товар, черновик товара и подборки, приостановленный бренд выпадают), `GET /api/robots.txt`
  закрывает служебные разделы и указывает sitemap; web — `lib/seo.test.ts` (заголовок с брендом,
  обрезка описания, canonical, OG, `noindex`), `ui/Seo.test.tsx` (теги в `<head>`, возврат
  значений при размонтировании, отсутствие дублей `description`), `features/catalog/CategoryPage.test.tsx`
  (canonical раздела, `noindex` у дубля с фильтром и сортировкой, SEO-поля категории),
  `features/product/ProductPage.test.tsx` (canonical, `og:image`, `og:type`), `app/AppLayout.a11y.test.tsx`
  (skip-link, земли, `aria-current`, подпись корзины со счётчиком), `features/product/ProductGallery.test.tsx`
  (alt и `aria-pressed`, фокус в zoom, `Esc` с возвратом фокуса, ловушка `Tab`, стрелки);
- гостевая корзина, mini-cart и валидация (этап 6.1): unit `cart/domain/cart-merge.spec.ts`
  (суммирование дублей в пределах остатка, пропуск позиций без остатка, предел единственного
  экземпляра) и `cart/application/cart.service.spec.ts` (владелец-гость без сигналов
  рекомендаций, `QTY_EXCEEDS_STOCK`, `PRODUCT_GONE`/`SHOP_SUSPENDED`, группы по брендам и
  `ordersWarning`, изменение цены и подтверждение, слияние гостевой корзины); e2e
  `cart.e2e-spec.ts` — гость собирает корзину по cookie `guest_cart`, слияние после входа
  суммирует дубли и удаляет гостевую корзину, изменение цены (`priceChanged`,
  `requiresPriceConfirmation`, `POST /api/cart/confirm-prices`), скрытый товар
  (`isAvailable: false`, `hasUnavailable: true`, `PRODUCT_GONE`); integration
  `cart.integration-spec.ts` — CHECK и десять параллельных добавлений; web —
  `features/cart/CartPage.test.tsx` (группы, предупреждение `CRT-07`, старая и новая цена,
  подтверждение), `features/cart/MiniCartDrawer.test.tsx` (`NAV-04`: группы, итог, `Escape`),
  `features/catalog/QuickAddButton.test.tsx` и `features/home/HomePage.test.tsx` (гостевое
  добавление без входа);
- checkout-сессия, доставка и налоги (этап 6.2): unit
  `logistics/domain/shipping-calculator.spec.ts` (четыре типа тарифов, зоны РФ, самовывоз,
  порог бесплатной доставки, сроки, налог включённый и сверху); e2e
  `checkout-session.e2e-spec.ts` — сессия отдаёт группы по брендам и методы профиля, шаги
  контакта/доставки/оплаты, `422 DELIVERY_NOT_AVAILABLE` для региона вне зоны, мультибрендовый
  checkout по `sessionId` с разными методами и ценами доставки, `422 CONSENT_REQUIRED`; web —
  `features/orders/CheckoutPage.test.tsx` (шаги, контакт из профиля, ошибка имени, методы
  доставки, адресная книга);
- резервы и гонки (этап 6.3): e2e `checkout-reservations.e2e-spec.ts` — эксклюзивный резерв
  единственного экземпляра (`409 ITEM_RESERVED_BY_OTHER` второму покупателю), отмена сессии
  снимает резерв, воркер `ReservationSweeper` закрывает истёкшую сессию и возвращает остаток;
- реальные внешние запросы в тестах запрещены.

## Что обязательно проверять перед демо

1. `npm run check:all` — зелёный (API: lint, depcruise, tsc, unit, e2e/integration; web:
   eslint, tsc, vitest).
2. `npm run api:build` и `npm run web:build` — код 0.
3. `npm run prisma:validate` и `prisma migrate status` (из `apps/api`).
4. `npm run embeddings:status` — нет неожиданных `FAILED`, векторов столько же,
   сколько опубликованных товаров.
5. `npm run seed:demo` дважды (идемпотентность) и `npm run embeddings:status` — для демо
   ожидаются 6 брендов, 58 товаров, `docs: 58`, `vectors: 58`, `DONE 58`. Если API слушает
   не `3000`, задайте `SMOKE_BASE_URL` (например, `http://localhost:3100`).
   Затем `npm run seed:taxonomy` дважды: ожидается «определений 24, опций 89», второй прогон —
   «товаров 0, значений 0», и SQL-проверка «нет товаров без обязательных характеристик» даёт 0.
   После этого `GET /api/taxonomy` отдаёт 24 определения и 89 опций, а `productCount` опций
   ненулевой у заполненных бэкфиллом значений (например, «Керамика» в `dom/material`).
   `GET /api/products?attr[material]=<slug>` фильтрует листинг, а `npm run search:rebuild`
   пишет `SearchCategory.isActive/position` (42 категории, 58 товаров).
6. `npm run smoke:stage1` и `npm run smoke:stage2` на запущенном API (тоже с
   `SMOKE_BASE_URL`, если порт не `3000`).
7. Ручной прогон по [`docs/DEMO.md`](DEMO.md): базовый сценарий §4 (заявка бренда → товар;
   корзина двух брендов → две оплаты; отправка → получение → отзыв; подборка редактора;
   скрытие товара модератором; 375 px и клавиатура §4.8) и приёмка новых циклов §8.

Автотесты закрывают API-контракты и компоненты web, но **не заменяют** ручной визуальный
прогон: браузерных e2e (Playwright) в проекте нет.

## Ограничения

- e2e используют одну базу и не изолированы по файлам — не запускайте два прогона
  одновременно;
- тесты не проверяют реальную семантику эмбеддингов AITunnel (только SQL и контракт);
- `smoke:stage1/2` — ручные скрипты, не часть `npm run check`;
- компонентные тесты web подменяют модули `src/api` через `vi.mock`, MSW не используется;
- `global-setup.ts` перед прогоном очищает в том числе таблицы `reviews`, `community`,
  `editorial`, `shops.ApplicationMessage`/`BrandApplication`/`ShopModerationEvent`/`BrandNote`/
  `OnboardingChecklist`, `catalog.ProductModerationEvent`, `identity.RoleChangeEvent`, чтобы
  хвосты прошлых запусков не влияли; каждый e2e-файл по-прежнему убирает свои данные в `afterAll`.
# Статус проекта ARTIMA

**Срез:** 2026-12-29, HEAD `b1b5a62` (этап 4.6 — в рабочем дереве). Обновляется при закрытии этапа/цикла — один раз, вместе с журналом плана и отчётом этапа.
Это единственный источник ответа «что уже есть и что дальше». Планы, README и ROADMAP на него ссылаются и не дублируют статусы.

## Активный цикл

- **Программа реализации продуктовой карты** — [`product/product-map-plan-v1.md`](product/product-map-plan-v1.md).
- Закрыты: `A` (Кабинеты 2–4, 6–8), `0.1–0.4`, `1.1–1.4`, `2.1`, `2.2`, `2.3`, `2.4`, `2.5`, `3.1`, `3.2`, `3.3`, `3.4`, `3.5`, `3.6`, `4.1`, `4.2`, `4.3`, `4.4`, `4.5`, `4.6`.
- **Следующий этап: `4.7` — Доступность, SEO и OG витрины.**
- Продуктовый авторитет: [`product/PRODUCT_MAP.md`](product/PRODUCT_MAP.md).

## Закрытые циклы

| Цикл | Этапы | Статус |
|---|---|---|
| MVP | 0–14 | закрыт |
| «Демо v1» | 0–10 | закрыт (ручной визуальный прогон — чек-лист `DEMO.md`) |
| «Демо v2» | 0–7 | закрыт по коду и автоматике |
| «Кабинеты v1» | 0–4, 6–8 | закрыт; этап 5 (аналитика магазина) отложен решением 2026-12-27 |

## Что работает сейчас (подтверждено кодом)

- витрина: 6 корней категорий, листинг с фильтрами `attr[...]`, сортировки, поиск (AI/FTS), «похожие», рекомендации; публичные адреса (`D-07`, этап 4.1) — `/c/{категория}[/{подкатегория}]`, `/tag/{метка}`, `/search`, `/p/{slug}-{id}` и `/p/{slug}-{id}/similar`, `/b/{бренд}` и `/b/{бренд}/terms`, `/archive/{slug}-{id}`, `/new`, `/categories`, `/status`; старые `/catalog`, `/shops/{slug}`, `/shops/{shopSlug}/products/{productSlug}` работают алиасами и заменяются каноническими клиентскими редиректами; листинг разделов (`GET /api/listings`, этап 4.2) — фильтры раздела, бренда, города, наличия, срока отправки, цены, тегов и характеристик, сортировки `Рекомендуем`/`Свежее`/цена/`Быстрая отправка`, счётчик «N товаров» и фасеты (категории, бренды, города, режимы наличия, корзины срока, опции характеристик), чипы активных фильтров, подсказки ослабления при нуле результатов, мега-меню категорий с скрытием пустых подкатегорий; карточка товара (этап 4.3) — галерея с zoom и клавиатурой, расчётная дата и стоимость доставки (порт `DeliveryEstimator`, заглушка `ST-16`, отпуск бренда учтён), условия возврата, продавец (юрлицо из одобренной заявки), значок «Бренд проверен ARTIMA» с пояснением, пометка о налогах (`PAYMENT_LEGAL_MODEL`, гипотеза `D-01`), метка «Выбор редакции» со ссылкой на подборку, «Поделиться», «Сообщить о проблеме», «Похожие» до 12, «Ещё от бренда», JSON-LD `Product/Offer/Brand/Breadcrumb`;
- каталог: товары, варианты (до трёх осей `axisValues`, SKU в бренде, фото варианта), остатки/резервы, режимы наличия (`IN_STOCK`, `MADE_TO_ORDER`, `PREORDER`, `ONE_OF_A_KIND`, `LIMITED_EDITION`), словарь характеристик (24 определения, 89 опций), витринные поля категорий, автопроверка карточки (`POST /api/seller/products/:id/submit`, оценка 0–100 и замечания по полям, словарь запрещённых слов), ручная очередь модерации (`PENDING`/`IN_REVIEW`, решения `take/approve/request-changes/hide/escalate` с причинами из словаря, мягкий гейт публикации, письма бренду), архив и удаление (`DELETE /api/seller/products/:id` только для черновика, `409 PRODUCT_HAS_ORDERS`, автоархив проданного `ONE_OF_A_KIND`), `410 PRODUCT_GONE` в карточке и публичная архивная страница `/archive/{slug}-{id}` (`GET /api/archive/:id`);
- Brand Space (этап 4.4): блоки `COVER|LOGO|STORY|PROCESS|TEAM|WORKSHOP|MATERIALS|LINKS|LOOKBOOK` (один блок типа на бренд, порядок, медиа, alt-тексты, внешние ссылки, цвета обложки), публичные `GET /api/brands/:slug`, `…/about`, `…/terms` (юрлицо продавца, значок «Бренд проверен ARTIMA», `410 SHOP_SUSPENDED`), редактор `GET/PUT /api/studio/space`, `POST /api/studio/space/publish`, `GET /api/studio/space/preview` (черновик → публикация, превью desktop/mobile), существенные правки (название, лого) на модерацию (`ShopBlockRevision`, `/api/admin/brands/:id/space-revisions`), контраст обложки `422 CONTRAST_TOO_LOW` (предупреждение, не блокер), запрет внешних призывов `422 EXTERNAL_PURCHASE_CALL`, web `/b/{brand}`, `/b/{brand}/about`, `/b/{brand}/terms`, `/seller/space`;
- редакция и discovery (этап 4.5): метки «Выбор редакции» (`EditorialSelection`, `GET/POST/PATCH/DELETE /api/admin/selections`, срок `D-17` = 60 дней, `409 SELECTION_ALREADY_ACTIVE`, `422 SELECTION_TARGET_UNAVAILABLE`), метка в плитке листинга (`editorialLabel`) и на PDP (`selection` со сроком и ссылкой на подборку), `GET /api/collections?category=` с обложкой и куратором, воркер `EditorialMaintenanceWorker` (автоснятие меток по сроку, автоскрытие недоступных товаров из подборок `CAT-16`, письма куратору), `GET /api/new` (30 дней), `GET /api/new-brands` (90 дней, `Shop.approvedAt`), `GET /api/brands` (директория A–Z, фильтры `category`/`city`/`new`/`q`, мини-витрины, значок проверки), web `/new`, `/new-brands`, `/brands`, `/selects` (обложки, фильтр по категории), `/selects/{slug}` (куратор, дата, бренды подборки), `/admin/selections`;
- главная и витринные слоты (этап 4.6): `StorefrontSlot` (`place HOME|CATEGORY`, `source EDITORIAL|PROMO|AUTO`, объект `COLLECTION|PRODUCT|BRAND|CATEGORY`, период, порядок; CHECK и частичные уникальные индексы позиции), `GET /api/home` (активные слоты по порядку + фолбэк: новинки за 30 дней, новые бренды за 90 дней, подборки; скрытый объект выпадает, пустой слот не ломает страницу), `GET/PUT /api/admin/storefronts/:place` (`ADMIN`/`EDITOR` + 2FA, `422 SLOT_SOURCE_INVALID` для `PROMO`/`AUTO` — `D-14`, `422 SLOT_TARGET_UNAVAILABLE`, `404 STOREFRONT_PLACE_NOT_FOUND`), web — главная на слотах и фолбэке, `/admin/storefronts` (порядок, период, заголовок, предпросмотр ссылкой на главную), «Недавно просмотренные» (`NAV-10`, только `localStorage`, очистка);
- бренды: заявка v2 (мастер из 10 шагов с автосохранением, машина стадий `DRAFT…WITHDRAWN`, переписка с куратором, публичный статус по токену из письма, повторная подача по `reapplyAfter`), допуск и решения куратора (`APPROVE/REQUEST_CHANGES/REJECT/WAITLIST`) с чек-листом из 8 критериев, словарём причин и письмом `application.decision`, очередь заявок с фильтрами `stage/risk/curator` и назначением куратора, Brand 360 (профиль, заявка, онбординг-чек-лист, товары, заказы, решения, внутренние заметки staff), кабинет бренда, массовые операции, копирование, отложенная публикация, ответы на отзывы;
- заказы: корзина, checkout по брендам с `Idempotency-Key`, fake-оплата (`auto`/`manual`, UI `dev`/`sbp`), сроки, отправка, получение, отмена;
- онбординг бренда: чек-лист из 9 шагов с прогрессом и блокерами (`GET /api/studio/onboarding`), версионируемый договор продавца (`POST /api/studio/documents/:version/accept`), KYC/KYB через порт `VerificationProvider` с заглушкой `ST-03` (`POST /api/studio/verification/start|refresh`), go-live review с гейтом `409 ONBOARDING_INCOMPLETE` (`POST /api/studio/go-live`), экраны `/seller/onboarding`, `/seller/verification`, `/seller/documents`;
- отпуск, приостановка и закрытие бренда: `POST /api/studio/vacation` (`HIDE_BUY`/`EXTEND_LEAD_TIME`, окно дат, сообщение покупателям, `cancel`), `POST /api/studio/close-request` (блокировка новых заказов сразу, `CLOSED` после исполнения открытых), публичные `vacation`/`acceptingOrders` в `GET /api/shops/:slug` и карточке товара, `409 SHOP_ON_VACATION`/`SHOP_CLOSING` в корзине и checkout, сдвиг расчётных дат и сроков на окно отпуска, публичное состояние `SYS-10` (`410 SHOP_SUSPENDED`) для приостановленного бренда, экран `/seller/vacation` и плашки на витрине;
- команда бренда и права: 6 ролей (`SHOP_OWNER…SHOP_VIEWER`), приглашения по email на 7 дней (`/api/studio/team`, `/api/auth/invitations/:token[/accept|decline]`, письмо `team.invitation`, страница `/invite/:token`), матрица «роль × действие» PRODUCT_MAP §4.10 на API (`ShopPermissionGuard`, `403 ROLE_REQUIRED`) и в UI (`GET /api/studio/access`, скрытие разделов `SellerNav`), лимит P0 — владелец + два участника, экран `/seller/team`;
- покупатель: `/account` — профиль, заказы, избранное, бренды, отзывы, адресная книга (до 10), персональные подборки (до 30 / 100 товаров), лента уведомлений и настройки;
- редакция и команда: ARTIMA SELECTS, админка (`/admin`: очередь заявок с чек-листом и Brand 360, очередь модерации, товары, отзывы, покупатели, заказы read-only, категории, таксономия, подборки, команда), роли `ADMIN`/`MODERATOR`/`EDITOR`;
- система: feature-флаги, баннер, окна обслуживания (`503 MAINTENANCE_ACTIVE`, `/maintenance`), статус `GET /api/system/status`; системные экраны 403/404/410/429/500/503 и офлайн-плашка (`ui/SystemPage`), cookie-баннер (`NAV-06`), хлебные крошки (`NAV-07`), skip-link (`NAV-09`), информационные разделы sitemap (`/about`, `/how-we-curate`, `/ai`, `/for-brands*`, `/help/*`, `/legal/*`, `/report*`, `/track`, `/new-brands`, `/status`);
- письма: outbox + шаблоны + `FileMailSender` (`MAIL_TRANSPORT=file`, `.mail/*.eml`), воркер `NotificationOutboxWorker`;
- безопасность: argon2id, access-JWT 15 мин, refresh-сессии с ротацией, CSRF double-submit, rate limit в памяти, security headers, двухфакторная проверка TOTP (`/2fa`, `/account/security`, вход вторым шагом, резервные коды, `403 MFA_REQUIRED` на `/api/admin/*` для ролей из `MFA_ENFORCED_ROLES`);
- 9 фоновых воркеров (см. `references/artima-repo-facts.md`), 15 модулей API, 14 схем БД.

## Чего нет (осознанно)

- реального платежа, вебхуков, возвратов (`REFUNDED`), выплат, леджера, версий комиссий;
- `analytics` (этап 5 «Кабинетов v1» отложен);
- Journal, поддержки/тикетов, Trust & Safety, реального KYC-провайдера (заглушка `ST-03`), доставки и трекинга, гостевой корзины/checkout;
- сброса пароля и подтверждения email;
- распределённого rate limit, pino-логов, браузерных e2e (Playwright);
- воркера окончания отпуска и писем об отпуске, автоматического закрытия бренда по событию последнего заказа, окон возвратов при закрытии;
- серверного `301` для старых адресов витрины — канонизация клиентскими редиректами (старый адрес товара не содержит id); наполнение информационных разделов (`/help/*`, `/legal/*`, `/report*`, `/track`) — этапы 10.1, 12.2, 12.3, 6.5; cookies-аналитика не подключена (этап 15.3);
- программы: этапы `4.7…15.5` запланированы.

## Как обновлять

1. Закрыт этап → строка в журнале активного плана + отчёт `docs/history/dev_stages/`.
2. Обновить здесь: срез (дата/HEAD), закрытые этапы, следующий этап, списки «работает/нет».
3. Нормативные документы (`API.md`, `ARCHITECTURE.md`, `DATA-MODEL.md`) — только если менялись контракт, архитектура или схема.
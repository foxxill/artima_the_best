# Карта данных

Источник истины — `apps/api/prisma/schema/*.prisma`. Ниже — обзор для нового разработчика.
В БД 15 схем: `identity`, `users`, `media`, `shops`, `catalog`, `cart`, `orders`,
`payments`, `search`, `ai`, `platform`, `editorial`, `community`, `reviews`, `notifications`.

| Схема | Таблицы | Назначение |
|---|---|---|
| `identity` | `Account`, `AccountRole` | аккаунт по email, argon2id-хеш пароля, роли `BUYER`/`SELLER`/`ADMIN`/`MODERATOR`/`EDITOR` |
| `users` | `Profile`, `Address` | имя, телефон, аватар; адресная книга покупателя |
| `media` | `MediaAsset`, `MediaDerivative` | исходник и webp-производные `full/card/thumb`; `purpose` — `PRODUCT` (публичные) или `SEARCH_REFERENCE` (приватный референс визуального поиска) |
| `shops` | `Shop`, `BrandApplication`, `ApplicationMessage`, `ShopModerationEvent`, `ApplicationReason`, `BrandNote`, `OnboardingChecklist`, `AgreementDocument`, `SellerAgreement`, `VerificationCase`, `ShopMember`, `ShopInvitation`, `ShopBlock`, `ShopBlockRevision` | мастерская, доставка/самовывоз, контакты; заявка бренда и её решения; онбординг, договор продавца и KYC/KYB; команда бренда и приглашения; отпуск и закрытие бренда; блоки Brand Space и правки на модерацию |
| `catalog` | `Category`, `AttributeDefinition`, `AttributeOption`, `Product`, `ProductVariant`, `ProductAttribute`, `ProductImage`, `StockReservation`, `StockMovement` | каталог, словарь характеристик, остатки, резервы, галерея |
| `cart` | `Cart`, `CartItem`, `GuestCart`, `GuestCartItem` | корзина вошедшего и гостевая (хеш токена, TTL), снимки для рендера, цена добавления |
| `orders` | `Checkout`, `Order`, `OrderItem`, `OrderStatusHistory` | checkout, заказы по мастерским, история |
| `payments` | `PaymentDeal`, `Payment` | сделка и платёж (fake-провайдер) |
| `search` | `ProductSearchDoc`, `ProductEmbedding`, `EmbeddingJob`, `SearchCategory`, `UserInteraction`, `UserProductSignal` | поиск, векторы, категории (активность и порядок) и сигналы рекомендаций |
| `ai` | `SearchQuery`, `SearchSynonym`, `SearchFeedback`, `ImageReference` | разбор поисковых запросов (намерение, чипы, TTL), словарь синонимов и транслитерации, обратная связь по выдаче, референсы визуального поиска (файл, вектор, признаки, TTL) |
| `platform` | `PlatformSetting`, `IdempotencyRecord`, `FeatureFlag`, `SystemBanner`, `MaintenanceWindow` | настройки без релиза, идемпотентность, флаги, баннер, окна обслуживания |
| `editorial` | `Collection`, `CollectionItem` | редакционные подборки ARTIMA SELECTS и их состав |
| `community` | `Favorite`, `BrandFollow`, `UserCollection`, `UserCollectionItem` | избранные товары, подписки на бренды и персональные подборки покупателя |
| `reviews` | `Review`, `ReviewModerationEvent`, `ReviewReply` | отзывы покупателей, история решений модератора и ответы брендов |
| `notifications` | `NotificationSetting`, `NotificationTemplate`, `NotificationOutbox`, `NotificationPreference`, `NotificationLog` | переключатели ленты и `lastSeenAt`; шаблоны писем; очередь отправки; канальные настройки; журнал отправок |

## Ключевые инварианты

- деньги — `Int` в копейках, суффикс `Minor`; `Decimal` запрещён;
- `Account.passwordHash` — argon2id; `NULL` только у аккаунтов до Gate 0 (вход невозможен
  до сброса/пересоздания);
- `Account.status = BLOCKED` не удаляет сессии и профиль, но вход, refresh и каждый запрос с
  access-cookie отклоняются (`403 ACCOUNT_BLOCKED`); `DELETED` не реактивируется админкой
  (`409 ACCOUNT_DELETED`), смена статуса из админки — только `ACTIVE` ↔ `BLOCKED`;
- 2FA аккаунта (этап 3.5, `ACCF-04`): `Account.totpSecretEnc` — TOTP-секрет только шифртекстом
  AES-256-GCM (`v1:<iv>:<tag>:<data>`), `totpEnabledAt` — момент подтверждения кодом (`NULL` —
  проверка не включена, `NULL` вместе с секретом — настройка не завершена), `mfaRequiredAt` —
  когда аккаунту вменено требование по роли (`MFA_ENFORCED_ROLES`, `D-16`; снимается при
  включении 2FA). CHECK `Account_mfa_secret_chk`: включённая 2FA без секрета невозможна.
  `identity.RecoveryCode` — резервные коды: в БД только sha256-хеш, `usedAt` — одноразовость
  (списание `UPDATE … WHERE usedAt IS NULL`), уникальность `(accountId, codeHash)`, CHECK
  `RecoveryCode_codeHash_chk` (64 hex). `identity.MfaEvent` — журнал `MFA_ENABLED|MFA_DISABLED|
  MFA_FAILED`; `identity.Session` от 2FA не зависит — сессия выдаётся только после второго фактора;
- межмодульные ссылки — `String` id без `@relation`; runtime-SQL не читает чужие схемы,
  владелец данных отдаёт снимок публичным портом (`SearchProjection.apply`, `syncProductMedia`);
- разбор поискового запроса (этап 5.1, схема `ai`): `SearchQuery` хранит `raw`, `normalized`,
  `intent` (`PRODUCT|BRAND|MATERIAL|GIFT|INFO`), `attributes` (JSON-чипы) и `confidence`
  (CHECK `SearchQuery_confidence_chk`: 0…1); `expiresAt` — TTL (`D-15`, `AI_SEARCH_QUERY_TTL_DAYS`),
  истёкшие строки удаляет `SearchMaintenanceWorker`. `SearchSynonym` — словарь `term → canonical`
  (`kind`: `SYNONYM|TRANSLIT|TYPO`, CHECK `SearchSynonym_term_chk`: непустые), `term` уникален и
  хранится нормализованным; опечатки ищутся по `pg_trgm` (`similarity()`). `SearchFeedback` —
  «полезно / не то» + причина (`AI-F10`, API — этап 5.3), CHECK `SearchFeedback_query_chk`;
- метрики и история AI (этапы 5.3–5.4, схема `ai`): `SearchQuery.userId` — владелец истории
  (`ACC-22`, у гостя `NULL`), `resultCount` и `shownShopIds` — итог выдачи для zero-result rate
  и распределения показов (CHECK `SearchQuery_result_chk`: `resultCount >= 0`).
  `SearchQualitySnapshot` — срез качества за период (`periodStart`/`periodEnd` уникальны,
  CHECK `SearchQualitySnapshot_period_chk`: период не пустой и не перевёрнут,
  `SearchQualitySnapshot_rates_chk`: доли и `ndcg` в 0…1, `SearchQualitySnapshot_counts_chk`:
  счётчики не отрицательные и не больше целого), `brands`/`topQueries` — JSONB-распределения.
  `SearchGoldenQuery` — golden set (`query` уникален, CHECK `SearchGoldenQuery_query_chk`:
  непустой, `expectedIds` — id товаров по порядку убывания релевантности, без FK); порог
  `NDCG@10` — `platform.PlatformSetting.search_ndcg_threshold` (0.7);
- согласие на обучение моделей (этап 5.4, `ACC-20`, §6.4): `identity.Account.aiTrainingOptIn`
  — `NULL` (выбор не сделан, действует `AI_TRAINING_OPT_IN_DEFAULT=false`), `true` или `false`;
  opt-in по умолчанию выключен;
- `search.ProductSearchDoc.attributes` (этап 5.1) — значения словаря характеристик
  (`{ "material": ["keramika"] }`, GIN-индекс): фильтр `attr[<код>]` в поиске работает по
  проекции, `search` не читает `catalog.ProductAttribute`; снимок отдаёт `catalog`
  (`toSearchAttributes`);
- референс визуального поиска (этап 5.2, схема `ai`): `ImageReference` хранит владельца
  (`userId` **или** `guestSessionId` — ровно одно, CHECK `ImageReference_owner_chk`),
  `mediaId` файла в `media` (ссылка без FK), `model` и `embedding vector(1024)` в том же
  пространстве, что `search.ProductEmbedding` (размерность сверяет `SearchSchemaGuard`),
  `features` (JSON-чипы «предположительно»), `status` (`PENDING|READY|REJECTED|DELETED`) и
  `expiresAt` (TTL `D-15`, CHECK `ImageReference_expires_chk`: позже `createdAt`). Истёкшие
  строки удаляет `SearchMaintenanceWorker` вместе с файлом и привязкой `media.MediaUsage`
  (`ownerType = SEARCH_REFERENCE`); файл референса лежит под `media/private/*` и публично не
  раздаётся. У вошедшего TTL референса — `AI_HISTORY_TTL_DAYS` (180 дней, этап 5.4), у гостя —
  `AI_IMAGE_REFERENCE_TTL_DAYS` (30); удаление истории AI (`DELETE /api/me/ai-history*`) удаляет
  строку, вектор, привязку и файл;
- `Product.priceFromMinor` — минимум по активным вариантам, пересчитывается при правке;
- `ProductVariant.axisValues` (этап 2.4) — JSON-объект осей (`{ "Цвет": "Белый" }`, не больше
  трёх осей, один набор осей на товар — проверяет домен `variant-axes`), CHECK
  `ProductVariant_axis_values_chk`; активная комбинация осей уникальна — частичный уникальный
  индекс `ProductVariant_axes_active_uq` по `(productId, (axisValues::text)) WHERE isActive AND
  axisValues <> '{}'`;
- `ProductVariant.sku` (этап 2.4) — артикул бренда, уникален в бренде: `@@unique([shopId, sku])`
  (`shopId` — копия `Product.shopId`, заполняется миграцией и репозиторием); `NULL` не конфликтуют;
- `ProductVariant.imageMediaId` (этап 2.4) — фото варианта: файл `media` из галереи товара;
  правка галереи без этого файла обнуляет ссылку;
- `Product.scheduledPublishAt` — только для `DRAFT` и только у `ACTIVE`-бренда: дату снимают
  ручная публикация и любая смена статуса; индекс `(status, scheduledPublishAt)` — очередь
  `ProductPublishWorker`, публичное API поле не отдаёт;
- `Product.availabilityMode` (этап 2.1) — режим продажи
  `IN_STOCK|MADE_TO_ORDER|PREORDER|ONE_OF_A_KIND|LIMITED_EDITION`; поля режима:
  `productionDaysMin/Max` (только `MADE_TO_ORDER`, 1–365 и `min ≤ max`), `preorderShipDate`
  (только `PREORDER`; «в будущем» проверяет домен — CHECK с `now()` невозможен),
  `editionSize/editionNumber` (только `LIMITED_EDITION`, `1 ≤ number ≤ size`). CHECK
  `Product_availability_mode_chk`, `_days_chk`, `_edition_chk` запрещают поля чужого режима;
  суммарный остаток `ONE_OF_A_KIND` ≤ 1 и отсутствие безлимита проверяет домен (`422 INVALID_QTY`);
- `Product.reviewState/qualityScore/qualityIssues/submittedAt` (этап 2.2) — итог автопроверки
  карточки: `NONE` — не проверялся (оценки нет, замечаний пусто), `AUTO_REVIEW` — прошёл,
  `CHANGES_REQUESTED` — есть блокирующее замечание или оценка ниже порога. CHECK
  `Product_quality_score_chk` (0–100) и `Product_review_state_chk` (оценка и время подачи есть
  ровно тогда, когда товар проверялся); статус и публикация товара проверкой не меняются.
  `qualityIssues` — JSON-массив `{ code, severity, field, message, details? }`;
- `Product.reviewState` (этап 2.3) расширен ручной очередью: `PENDING` — ждёт модератора,
  `IN_REVIEW` — взят в работу; `reviewDeadlineAt` есть только у этих двух состояний (CHECK
  `Product_review_deadline_chk`), индекс `(reviewState, submittedAt)` — порядок очереди.
  `ProductModerationEvent` получил `decisionCode`, `fieldReasons Json` (`поле → коды причин`),
  `scope = 'PRODUCT'` и `policyVersion`; `catalog.ModerationReason` — словарь причин
  (`code` уникален, `field` — поле карточки или `NULL` у общей причины), базовый набор
  заводит миграция `moderation_queue`, админки словаря пока нет;
- Жизненный цикл товара (этап 2.5, схема не менялась): удаляется только `DRAFT` без заказов
  (`409 PRODUCT_HAS_ORDERS` проверяет `orders.OrderItem` через kernel-порт `ProductOrdersPort`);
  вместе с черновиком каскадом уходят варианты, галерея, значения характеристик и события
  модерации, а ручные `StockMovement` удаляются явно (`variant` — `onDelete: Restrict`).
  Проданный единственный экземпляр (`ONE_OF_A_KIND` без доступного остатка) архивируется в
  транзакции оплаты (`PUBLISHED → ARCHIVED`, `scheduledPublishAt = NULL`); архивная страница
  `PUB-30` доступна для `ARCHIVED` + `publishedAt != null` + `moderationHiddenAt IS NULL`,
  признак «продано» — `salesCount > 0`;
- `catalog.BannedWord` (этап 2.2) — словарь запрещённых слов автопроверки: `word` уникален и
  хранится в нижнем регистре, сравнение — по вхождению без учёта регистра и `ё`; словарь
  наполняет миграция `listing_quality_reviews`, админки пока нет; `isActive = false` выключает
  слово без удаления;
- миграция `availability_modes` бэкфиллит: товар с безлимитным вариантом и `leadTimeDays`
  становится `MADE_TO_ORDER` с `productionDaysMin = productionDaysMax = leadTimeDays`
  (минимум 1), остальные — `IN_STOCK`;
- `catalog.AttributeDefinition/AttributeOption/ProductAttribute` — словарь характеристик (этап 1.1):
  `code` определения уникален **в пределах категории** (`@@unique([categoryId, code])`) и состоит
  из латиницы, цифр, `-`/`_` (CHECK `AttributeDefinition_code_format_chk`); определение живёт
  на категории и распространяется на поддерево (`includeDescendants`), а без него — только
  на лист; `unit` обязателен ровно для `NUMBER` и `DIMENSIONS` (CHECK `_unit_chk`);
- `catalog.ProductAttribute` — ровно одна форма значения: `optionId` **или** `valueText`, **или**
  `valueNumber`, **или** `valueBool`, **или** все три оси габаритов (`valueLength/Width/Height`;
  CHECK `ProductAttribute_value_shape_chk`, `_dimensions_chk`); `MULTISELECT` — несколько строк
  с разными `optionId` (`@@unique([productId, definitionId, optionId])`), скаляр — одна строка
  без опции (частичный уникальный индекс `ProductAttribute_product_definition_scalar_uq`);
  `definitionId`/`optionId` — `ON DELETE RESTRICT`, `productId` — `CASCADE`; `Float` допустим
  только для измерений (деньги по-прежнему `Int` в копейках);
- `reservedQty` не больше `stockQty`; безлимит (`stockQty = null`) не имеет резерва;
- одна обложка на товар (частичный уникальный индекс), ровно один из
  `ProductImage.mediaId`/`externalUrl`;
- `Order` хранит снимки сумм, комиссии, контактов и способа получения;
- `users.Address`: ровно один основной адрес на аккаунт — частичный уникальный индекс
  `Address_default_per_account_uq ... WHERE "isDefault"`; удаление основного и снятие флага
  передают его самому новому из оставшихся (транзакция репозитория); лимит 10 адресов
  проверяет сервис (`409 ADDRESS_LIMIT`);
- `community.UserCollection`: уникальность состава — `@@id([collectionId, productId])`,
  порядок задаёт `position` (индекс массива при полной замене); каскад по `collectionId`;
  `title` непустой после trim (CHECK `UserCollection_title_chk`); лимиты 30 подборок и
  100 товаров проверяет сервис (`USER_COLLECTION_LIMIT`, `USER_COLLECTION_ITEMS_LIMIT`);
- `reviews.ReviewReply`: ровно один ответ на отзыв (`@@unique([reviewId])`), удаление отзыва
  каскадом снимает ответ; текст 2–2000 после trim (CHECK `ReviewReply_text_chk`); ответ
  хранится и у `HIDDEN`-отзыва, но в публичную выдачу попадает только с `VISIBLE`;
- `notifications.NotificationSetting`: строка на пользователя (`userId @id`, без FK), отсутствие
  строки означает «все типы включены»; `lastSeenAt` — единственная отметка прочитанности;
  индекс `catalog.StockMovement([createdAt])` добавлен для выборки пополнений остатка за окно;
- `notifications.NotificationOutbox`: `idempotencyKey` уникален (`auth.welcome:<userId>`) —
  повторная постановка не создаёт второе письмо; `data` — JSON со строками для рендера;
  индекс `(status, runAfter)` — очередь воркера, `attempts` растёт при каждом захвате,
  `runAfter` работает как аренда (10 минут) и как экспоненциальный повтор;
- `notifications.NotificationTemplate`: `@@unique([code, channel, version])`, активная версия —
  самая новая из `isActive`; `variables[]` — явный список переменных, плейсхолдер вне списка
  делает шаблон невалидным; шаблоны создаются миграцией, админки текстов пока нет;
- `notifications.NotificationPreference`: ключ `(userId, type, channel)`, без FK на `identity`;
  транзакционные типы не отключаются (`409 TRANSACTIONAL_TYPE_LOCKED`), маркетинговые не
  включаются без согласия (`409 MARKETING_CONSENT_REQUIRED`, `D-03`); настройки ленты живут
  отдельно — в `NotificationSetting` (разные наборы типов);
- `notifications.NotificationLog`: факт отправки (`outboxId`, `provider`, `messageId`,
  `status` `SENT`/`FAILED`, `error`) — «отправлено» не означает «доставлено», история
  чистится политикой хранения (этап 13.2);
- `shops.BrandApplication` (этап 3.1) — заявка бренда v2: история сохраняется, активная одна на
  бренд (частичный уникальный индекс `BrandApplication_active_shop_uq` по `shopId` для стадий
  `DRAFT|SUBMITTED|IN_REVIEW|CHANGES_REQUESTED`); `draftPayload` — автосохранение мастера,
  `submittedPayload` — снимок поданной заявки (оба JSON-объекты, CHECK `_payload_chk`);
  `stage` — `ApplicationStage`, CHECK `_submitted_chk` (кроме `DRAFT` нужен `submittedAt`),
  `_decision_chk` (`APPROVED|REJECTED|WAITLISTED` требуют `decisionAt`), `_reapply_chk`
  (`REJECTED` требует `reapplyAfter`), `_waitlist_chk` (`WAITLISTED` требует `waitlistReason`);
  `priceFromMinor/priceToMinor` — целые копейки, `from ≤ to` (CHECK `_price_chk`);
  `publicTokenHash` уникален и хранит только sha256 токена ссылки `/for-brands/application/{token}`;
  `shops.ApplicationMessage` — переписка (`authorRole` `APPLICANT|CURATOR|SYSTEM`, непустой `body`,
  CHECK `ApplicationMessage_body_chk`), каскад по заявке; `ShopStatus` получил `WAITLISTED`
  (отдельная миграция `shop_status_waitlisted`);
- `shops.BrandApplication.curatorUserId` (этап 3.2) — назначенный куратор (staff-аккаунт, без FK
  на `identity`), индекс `BrandApplication_curatorUserId_idx`; `shops.ShopModerationEvent` +=
  `reasonCode` (код из словаря `ApplicationReason`) и `checklist` (JSON-объект, CHECK
  `ShopModerationEvent_checklist_chk`); `shops.ApplicationReason` — словарь внутренних причин
  решения (`code @unique`, CHECK `_code_chk` — верхний регистр с подчёркиваниями, `_label_chk` —
  непустая подпись), сид миграцией `application_queue_review`; `shops.BrandNote` — внутренние
  заметки staff (непустой `body`, CHECK `BrandNote_body_chk`, каскад по бренду);
  `shops.OnboardingChecklist` — один на бренд (`shopId @unique`), `steps` — JSON-массив шагов
  (CHECK `OnboardingChecklist_steps_chk`), создаётся при одобрении заявки;
- `shops.AgreementDocument` (этап 3.3) — версии договора продавца: `version @unique`, непустые
  `version`/`title`/`body` (CHECK `_version_chk`, `_title_chk`, `_body_chk`), `isActive` —
  действующая версия (новая публикация возвращает шаг `AGREEMENT`), `isDraft` — проект до
  юридического утверждения (`D-03`); версия `v1` заведена миграцией `onboarding_kyc_agreement`,
  админки публикации пока нет (этап 12.3). `shops.SellerAgreement` — принятие версии брендом:
  `@@unique([shopId, documentId])`, `version` — копия версии, `acceptedByUserId` без FK на
  `identity`, `documentId` — `ON DELETE RESTRICT`, `shopId` — `CASCADE`;
- `shops.VerificationCase` (этап 3.3) — проверка KYC/KYB: одна на бренд (`shopId @unique`),
  `status` — `VerificationStatus` (`PENDING|VERIFIED|REJECTED`), `provider` непустой (CHECK
  `_provider_chk`, сейчас всегда `fake` — `ST-03`), `providerReference` — ссылка/номер дела,
  `documents` — JSON-массив `{ code, title, status }` (CHECK `_documents_chk`), `startedAt`,
  `reviewedAt` (только у решённой проверки); `OnboardingChecklist.goLiveRequestedAt` — отметка
  отправки на go-live review (`STF-06`), повтор её не переписывает;
- `shops.ShopMember` (этап 3.4) — участники команды бренда: `@@id([shopId, accountId])`, одна
  роль на бренд (`ShopRole`: `SHOP_OWNER|SHOP_ADMIN|SHOP_CATALOG|SHOP_ORDERS|SHOP_FINANCE|
  SHOP_VIEWER`), `invitedByUserId` без FK, `accountId` — `identity.Account` без FK. Владелец в
  таблицу не пишется: он `Shop.ownerUserId` (`@unique`), поэтому роль `SHOP_OWNER` в
  `ShopMember` запрещена CHECK `ShopMember_role_chk`; индекс `(accountId)` — поиск бренда
  участника в `getMyShop`;
- `shops.Shop` — отпуск и закрытие бренда (этап 3.6, миграции `shop_vacation_close` и
  `shop_status_vacation_restricted`): `vacationFrom`/`vacationTo` — окно отпуска (пара дат,
  `vacationTo > vacationFrom` — CHECK `Shop_vacation_range_chk`), `vacationMode` — `VacationMode`
  (`HIDE_BUY|EXTEND_LEAD_TIME`, без окна не задаётся — `_vacation_mode_chk`), `vacationMessage`
  ≤ 300 символов (`_vacation_message_chk`); статус `ON_VACATION` без окна невозможен
  (`_on_vacation_chk`). `closeRequestedAt` — запрос закрытия, `closedAt` — фактическое закрытие:
  только после запроса и не раньше него (`_closed_at_chk`), только в статусе `CLOSED`
  (`_closed_status_chk`). Частичный индекс `Shop_vacation_end_idx` по `vacationTo WHERE
  vacationMode IS NOT NULL`. Статусы `ON_VACATION` и `RESTRICTED` добавлены отдельной миграцией
  (`ALTER TYPE … ADD VALUE`). Даты и фазы окна считаются от `now`, а не от статуса;
- `shops.ShopInvitation` (этап 3.4) — приглашения в команду: `tokenHash @unique` (sha256, сам
  токен уходит письмом `team.invitation`), `status` — `InvitationStatus`
  (`PENDING|ACCEPTED|DECLINED|REVOKED|EXPIRED`), `role` без `SHOP_OWNER` (CHECK
  `ShopInvitation_role_chk`), `email` формата `a@b.c` (CHECK `_email_chk`), `expiresAt >
  createdAt` (CHECK `_expires_chk`, срок — 7 дней, повторное приглашение обновляет срок и
  роль той же записи), `acceptedAt`/`acceptedByUserId` — кто принял. Одно ожидающее
  приглашение на email в бренде — частичный уникальный индекс `ShopInvitation_pending_uq`
  по `(shopId, email) WHERE status = 'PENDING'`;
- `shops.ShopBlock` (этап 4.4, миграция `shop_space_blocks`) — блоки Brand Space: один блок
  каждого типа на бренд (`@@unique([shopId, type])`), `type` — `ShopBlockType`
  (`COVER|LOGO|STORY|PROCESS|TEAM|WORKSHOP|MATERIALS|LINKS|LOOKBOOK`), `position` — порядок
  показа (CHECK `ShopBlock_position_chk` ≥ 0), `title` ≤ 200 и `body` ≤ 4000 символов (CHECK),
  `mediaIds` — файлы `media` блока (≤ 12, CHECK `ShopBlock_media_chk`), `content` — JSON
  (`textColor`/`overlayColor` обложки, `links` внешних ссылок, `alts` медиа), `isPublished` —
  `false` у черновика: витрина отдаёт только опубликованные блоки;
- `shops.ShopBlockRevision` (этап 4.4) — существенные правки Brand Space на модерацию
  (`STF-10`): `kind` — `ShopRevisionKind` (`NAME|LOGO|LEGAL`), `payload` — предлагаемые значения
  (`{ name }`, `{ logoMediaId }`), `status` — `ShopRevisionStatus` (`PENDING|APPROVED|REJECTED`),
  `reason` ≤ 1000 символов, `reviewedAt` заполнен ровно у рассмотренных (CHECK
  `ShopBlockRevision_reviewed_chk`). Активная правка одного вида одна — частичный уникальный
  индекс `ShopBlockRevision_pending_uq` по `(shopId, kind) WHERE status = 'PENDING'`;
- переходы статусов — условный `UPDATE` + `OrderStatusHistory`;
- `ProductEmbedding.embedding` — `vector(1024)`, размерность сверяется с конфигом на старте;
- `IdempotencyRecord` уникален по `(scope, key)`, TTL 24 часа, «выполняется» — `statusCode = 0`.

## Категории и коллекции

Схема не менялась: дерево категорий — данные `apps/api/scripts/seed-categories.mjs`.
Верхний уровень artima (ровно шесть групп, этап 6 «Демо v1»): `odezhda` («Одежда»),
`aksessuary` («Аксессуары»), `dom` («Дом и объекты»), `art-print` («Искусство и печать»),
`kollektsionnoe` («Коллекционное»), `personalizaciya` («Кастом и персонализация»).
Подкатегории и `path` пересчитываются тем же скриптом; slug существующих категорий сохранены.

Новые листья: `obuv` («Обувь»), `grafika` («Графика и иллюстрации»), `fotografiya` («Фотография»).
Перепривязка категорий сохраняет товары: `sumki`, `ukrasheniya` (с `sergi`, `kolca`,
`chokery-i-cepochki`), `aksessuary-dlya-gadzhetov`, `parfyumeriya` — в `aksessuary`;
`postery`, `ziny` — в `art-print`; `kancelariya` (со `stikery`, `ruchki-i-zakladki`), `eko-tovary` —
в `dom`. Корень `povsednevnost` упразднён: прямые товары переносятся в `dom`, а строка удаляется
и из `catalog."Category"`, и из проекции `search."SearchCategory"`. Устаревшие `kartiny-i-postery`,
`dekor` удаляются так же. Переименование `dom-i-interer → dom` делается `UPDATE` на месте.

Инварианты дерева (с этапа 4 «Демо v2» категориями управляет админка, `GET/POST/PATCH/DELETE
/api/admin/categories`, только `ADMIN`): `path` — материализованный путь со слэшами по краям
(`/roditel/rebenok/`), `depth` — 0 у корня, `position` — порядок среди соседей (сортировка
`position`, затем `name`); `slug` уникален и после создания не меняется (внешние ссылки и путь
на витрине стабильны). Перенос пересчитывает `path` и `depth` всей ветки одной транзакцией;
перенос в себя или потомка запрещён (`409 CATEGORY_CYCLE`), цикл не создаётся и FK
`parentId` с `ON DELETE RESTRICT`. Удаляется только пустая категория (`409 CATEGORY_NOT_EMPTY`).
После правок `catalog` обновляет `search.SearchCategory` и `ProductSearchDoc` товаров поддерева.
Категория со словарём характеристик не удаляется (`409 CATEGORY_NOT_EMPTY`, этап 1.1).
`SearchCategory` хранит `isActive` и `position` (этап 1.3): скрытая ветка исключается из
поиска, «похожих», рекомендаций и фильтра категорий; листинг и карточка товара проверяют
активность всей ветки через `catalog.Category.path`.

Словарь характеристик (этап 1.1, ADR-0006): `AttributeDefinition` (тип `SELECT|MULTISELECT|NUMBER|TEXT|BOOL|DIMENSIONS`,
`isRequired`, `isFilterable`, `unit`, `includeDescendants`, `position`) и `AttributeOption`
(значение, `slug`, синонимы для поиска) — данные, которые меняются админкой без деплоя. Начальный
состав — `npm run seed:taxonomy`: 24 определения и 89 опций по шести корням, бэкфилл существующих
товаров (обязательные значения, `material` — по совпадению `Product.materials`), идемпотентно;
порядок — `seed:categories` → `seed:demo` → `seed:taxonomy`. У дерева по-прежнему шесть корней
карты, но решение `D-06` формально открыто: механизм работает на текущем дереве, перенос —
отдельный обратимый шаг. `Category` получила `isActive`, `seoTitle`, `seoDescription`, `heroText`
(используются API и витриной в этапах 1.2/4.1). Схема в 1.2 не менялась: админ-CRUD словаря
(`/api/admin/attributes`) и публичный `GET /api/taxonomy` работают на этих таблицах; значения
товара пишутся вложенной записью вместе с товаром, `productCount` опций считается по
опубликованным, не скрытым и не снятым модератором товарам.

Метки каталога — **теги** `Product.tags`: `лимит`, `кастом`, `ручная работа` (чипы «Метки» на
`/catalog`). Отдельных полей `isLimited`/`isCustomizable` в MVP нет; это осознанное упрощение,
задел на будущую миграцию.

## Редакционные подборки

Схема `editorial` (этап 7 «Демо v1»): `Collection` (`slug @unique`, `title`, `description`,
`status DRAFT|PUBLISHED`, `isSponsored`, `position`, `publishedAt?`, `curatorName?` — автор-куратор
`PUB-16`, CHECK `Collection_curator_chk` ≤ 120 символов, `createdByUserId` — id без FK
на `identity`) и `CollectionItem` (`@@id([collectionId, productId])`, `position`; `productId` — id
без FK на `catalog`). Состав проверяет и обогащает `CatalogService.getListItemsByIds`: в подборке
до 24 видимых опубликованных товаров, скрытый товар остаётся в `itemIds`, но не показывается
публике. `publishedAt` ставится при публикации и очищается при снятии. Демо-наполнение —
`seed-demo.mjs`: `limit`, `custom`, `handmade` по тегам товаров.

### Метки «Выбор редакции» (этап 4.5)

`EditorialSelection` (`CAT-08`, `ADM-26`, §7.3): `targetType PRODUCT|BRAND`, `targetId` (id без
FK: владелец — `catalog` или `shops`), `collectionId?` (FK на `Collection`, `ON DELETE SET NULL`),
`status ACTIVE|EXPIRED|REVOKED`, `expiresAt`, `createdByUserId`, `revokedAt?`. Инварианты:
активная метка на объект одна — частичный уникальный индекс `EditorialSelection_active_uq` по
`(targetType, targetId) WHERE status = 'ACTIVE'`; CHECK `EditorialSelection_target_chk`
(`length(targetId) > 0`) и `EditorialSelection_revoked_chk` (`status = 'REVOKED'` ⇔
`revokedAt IS NOT NULL`). Срок по умолчанию — `EDITORIAL_SELECTION_TTL_DAYS` (60 дней, `D-17`);
просроченные снимает `EditorialMaintenanceWorker` (`ACTIVE → EXPIRED`), недоступный товар он же
убирает из состава подборки (`CAT-16`). Метка не продаётся и на органическое ранжирование не
влияет: сортировки листинга её не читают.

`shops.Shop.approvedAt` (этап 4.5, `CAT-14`) — дата допуска бренда: ставится решением `APPROVE`
в той же транзакции, что и смена статуса; «новые бренды» — `approvedAt` за 90 дней. Отпуск и
приостановка поле не сбрасывают.

### Витринные слоты (этап 4.6)

`StorefrontSlot` (`PUB-01`, `ADM-27`): `place HOME|CATEGORY`, `categorySlug?` (только у
`CATEGORY`), `position`, `source EDITORIAL|PROMO|AUTO`, `targetType COLLECTION|PRODUCT|BRAND|CATEGORY`,
`targetId` (id подборки/товара/бренда или слаг раздела — без FK), `title?`, `startsAt?`,
`endsAt?`, `createdByUserId`. Инварианты: CHECK `StorefrontSlot_place_chk`
(`place = 'CATEGORY'` ⇔ `categorySlug IS NOT NULL`), `StorefrontSlot_target_chk`
(`length(targetId) > 0`), `StorefrontSlot_position_chk` (`position >= 0`),
`StorefrontSlot_period_chk` (`endsAt > startsAt`, если обе даты заданы),
`StorefrontSlot_title_chk` (≤ 120); позиция слота в месте уникальна — частичные уникальные
индексы `StorefrontSlot_home_position_uq` (`position WHERE place = 'HOME'`) и
`StorefrontSlot_category_position_uq` (`categorySlug, position WHERE place = 'CATEGORY'`).
Слоты «продвижение» не создаются (`D-14`): источник `PROMO` отклоняется сервисом
(`422 SLOT_SOURCE_INVALID`), `AUTO` — вычисляемый фолбэк `GET /api/home`, а не запись.
Скрытый объект остаётся в слоте, но выпадает из публичной выдачи; пустой слот заменяется
фолбэком (новинки, новые бренды, подборки).

## Корзина (этап 6.1)

Схема `cart`: `Cart` (`userId @unique`) + `CartItem` и `GuestCart` (`tokenHash @unique`,
`expiresAt`, `@@index([expiresAt])`) + `GuestCartItem`. Гостевая корзина принадлежит токену из
cookie `guest_cart`; в БД лежит только SHA-256 хеш, просроченная строка удаляется лениво при
чтении. Позиции обеих корзин хранят снимки названия, варианта, цены и обложки для рендера;
`priceMinorAdded` — цена в момент добавления (`E-04`), `priceMinorSnapshot` — текущая цена,
обновляемая валидацией `GET /api/cart`; `personalization Json?` — задел персонализации
(`ST-14`, публикация выключена). CHECK-инварианты: `qty BETWEEN 1 AND 10`, положительные
`priceMinorSnapshot`/`priceMinorAdded`, непустой `tokenHash`, `expiresAt > createdAt`.
Слияние при входе (`POST /api/cart/merge`) суммирует дубли в пределах остатка
(`min(10, остаток, 1 для ONE_OF_A_KIND)`) и удаляет гостевую корзину в одной транзакции.

## Checkout-сессия, доставка и налоги (этап 6.2)

Схема `logistics` (миграция `checkout_sessions_logistics_reservations`):

- `ShippingProfile` (`shopId @unique`, `handlingDays`, `freeFromMinor`, `minOrderMinor`,
  `isActive`) — профиль доставки бренда; CHECK: неотрицательные сроки и суммы.
- `ShippingMethod` (`profileId`, `code`, `name`, `kind COURIER|POST|PICKUP`,
  `tariffKind FIX|PER_ITEM|WEIGHT|FREE_FROM`, `tariffMinor`, `freeFromMinor`, `minDays`,
  `maxDays`, `zones[]`, `isActive`, `position`; `@@unique([profileId, code])`) — метод доставки;
  CHECK: `tariffMinor >= 0`, `maxDays >= minDays`.
- `TaxRule` (`code @unique`, `name`, `rateBps`, `isIncluded`, `isActive`) — правило налога
  (`D-01`, ставки — заглушка `ST-04`); миграция заводит `VAT_20` (2000 bps, включён в цену);
  CHECK: `rateBps BETWEEN 0 AND 10000`.

Схема `orders`: `CheckoutSession` (`buyerUserId`, `status OPEN|COMPLETED|CANCELLED|EXPIRED`,
`step CONTACT|SHIPPING|PAYMENT|REVIEW`, `contactName`, `contactPhone`, `notes`, `address Json?`,
`shipping Json` — выбранные методы по брендам, `paymentMethod`, `totals Json?`,
`consents Json` — `{ offer, privacy }`, `expiresAt`; индексы `[buyerUserId, status]` и
`[status, expiresAt]`; CHECK `expiresAt > createdAt`). Одна открытая сессия на покупателя.

Схема `catalog`: `StockReservation.kind` (`SOFT|EXCLUSIVE`, по умолчанию `SOFT`),
`StockReservation.checkoutSessionId` (резерв сессии до появления заказов), `orderId`/`orderItemId`
стали nullable. Частичный уникальный индекс `StockReservation_exclusive_active_key`
(`variantId` WHERE `kind = 'EXCLUSIVE' AND status = 'ACTIVE'`) — не более одной активной
эксклюзивной брони на вариант (этап 6.3, `CRT-04`).

## Платежи: провайдер, вебхуки, split (этап 6.4)

Миграция `payments_provider_guest_checkout`. Схема `payments`:

- `PaymentStatus` расширен: `AUTHORIZED`, `CAPTURED`, `PARTIALLY_REFUNDED`, `REFUNDED`
  (к прежним `CREATED`, `REQUIRES_ACTION`, `SUCCEEDED`, `FAILED`, `CANCELLED`).
- `PaymentEvent` (`provider`, `providerEventId @unique`, `type`, `paymentId?`, `orderId?`,
  `payload Json`, `processedAt?`) — вебхуки провайдера; уникальный `providerEventId` даёт
  идемпотентность повторной доставки. CHECK: непустые `provider`, `providerEventId`, `type`.
- `PaymentSplit` (`paymentId`, `orderId`, `amountMinor`, `platformFeeMinor`, `sellerPayoutMinor`,
  `status AUTHORIZED|CAPTURED|CANCELLED|REFUNDED`, `captureMode ON_ACCEPT|IMMEDIATE`,
  `capturedAt?`, `cancelledAt?`; `@@unique([paymentId, orderId])`) — доля платежа по заказу
  бренда (`D-08`). CHECK: `amountMinor > 0`, `amountMinor = platformFeeMinor + sellerPayoutMinor`,
  `CAPTURED` требует `capturedAt`, `CANCELLED` — `cancelledAt`. Миграция бэкфиллит долю каждому
  существующему платежу по статусу платежа.
- `PayoutAccount` (`shopId @unique`, `provider`, `requisites Json`, `verifiedAt?`) — реквизиты
  выплат бренда (база выплат §5.12; выплаты и hold — этап 9.3). CHECK: `requisites` — объект.

## Гостевой checkout и magic-link (этап 6.5)

Схема `orders`:

- `Checkout.buyerUserId` и `Order.buyerUserId` стали nullable (гость — `null` до привязки),
  добавлены `Checkout.buyerEmail` и `Order.buyerEmailSnapshot` (снимок email на момент checkout;
  миграция заполняет его из `identity.Account` для существующих заказов).
- `GuestOrderAccess` (`checkoutId`, `email`, `tokenHash @unique`, `expiresAt`, `revokedAt?`,
  `lastUsedAt?`; индексы `[checkoutId]`, `[email]`, `[expiresAt]`) — доступ гостя к заказам
  группы по magic-link; в БД только SHA-256 хеш токена. CHECK: `email LIKE '%@%'` и
  `expiresAt > createdAt`. Привязка заказов (`POST /api/auth/claim-orders`) ставит
  `buyerUserId` и отзывает ссылку (`revokedAt`).
- Шаблон письма `order.track_link` (`notifications.NotificationTemplate`, переменные
  `orderNumber`, `link`, `webUrl`, `expiresAt`) — сид миграции.

## Избранное и подписки

Схема `community` (этап 8 «Демо v1»): `Favorite` (`@@id([userId, productId])`,
`@@index([userId, createdAt])`; `userId` — id без FK на `identity`, `productId` — id без FK на
`catalog`) и `BrandFollow` (`@@id([userId, shopId])`, `@@index([userId, createdAt])`,
`@@index([shopId])`; `shopId` — id без FK на `shops`). Составной первичный ключ делает
повторные `PUT` идемпотентными, а `DELETE` — безопасным для отсутствующей записи. Видимость
товара и бренда проверяет `CommunityService` через `catalog` и `shops`: скрытые строки
остаются в БД, но не попадают в ответы. Демо-наполнение — `seed-demo.mjs`: `demo.buyer`
получает 6 товаров разных брендов в избранное и 2 подписки (`shum-i-bukvy`,
`keramika-u-morya`).

## Отзывы

Схема `reviews` (этап 9 «Демо v1»): `Review` (`id`, `productId`, `shopId`, `authorUserId`,
`orderId`, `authorName`, `rating Int`, `text?`, `status VISIBLE|HIDDEN`, `createdAt`,
`updatedAt`; `@@unique([authorUserId, productId])`, `@@index([productId, status, createdAt])`) и
`ReviewModerationEvent` (`action`, `internalReason?`, `publicMessage?`, `actorUserId`, cascade
на `Review`). Все id чужих модулей — без FK (`productId` — `catalog`, `shopId` — `shops`,
`authorUserId` — `identity`, `orderId` — `orders`); `authorName` — снимок («A.») на момент
написания. Миграция добавляет `CHECK ("rating" BETWEEN 1 AND 5)`. Отзыв разрешён только после
`COMPLETED`-заказа покупателя с этим товаром (`OrderService.findCompletedPurchase`); публичная
выдача и средняя оценка считаются только по `VISIBLE`, правка автором статус не меняет.
Список модерации (`GET /api/admin/reviews`, этап 3 «Демо v2») читает `Review` по `status`
keyset-курсором `(updatedAt, id)` и последним событием `ReviewModerationEvent`; отдельного
индекса под этот порядок нет — на объёмах демо-стенда достаточно существующего
`@@index([productId, status, createdAt])`, кандидат на оптимизацию.
Демо-отзывов в seed нет: у `demo.buyer` нет завершённых заказов, первый отзыв появляется в
ручном сценарии этапа 10.

## Статусы

| Где | Значения |
|---|---|
| `AccountStatus` | `ACTIVE`, `BLOCKED`, `DELETED` |
| `ShopStatus` | `DRAFT`, `ACTIVE`, `SUSPENDED`, `CLOSED`, `PENDING_REVIEW`, `CHANGES_REQUESTED`, `REJECTED`, `WAITLISTED`, `ON_VACATION`, `RESTRICTED` |
| `VacationMode` | `HIDE_BUY`, `EXTEND_LEAD_TIME` |
| `ShopBlockType` | `COVER`, `LOGO`, `STORY`, `PROCESS`, `TEAM`, `WORKSHOP`, `MATERIALS`, `LINKS`, `LOOKBOOK` |
| `ShopRevisionKind` | `NAME`, `LOGO`, `LEGAL` |
| `ShopRevisionStatus` | `PENDING`, `APPROVED`, `REJECTED` |
| `ProductStatus` | `DRAFT`, `PUBLISHED`, `ARCHIVED` |
| `AvailabilityMode` | `IN_STOCK`, `MADE_TO_ORDER`, `PREORDER`, `ONE_OF_A_KIND`, `LIMITED_EDITION` |
| `ProductReviewState` | `NONE`, `AUTO_REVIEW`, `PENDING`, `IN_REVIEW`, `CHANGES_REQUESTED` |
| `ReservationStatus` | `ACTIVE`, `COMMITTED`, `RELEASED`, `EXPIRED` |
| `OrderStatus` | `PENDING_PAYMENT`, `PAID`, `SHIPPED`, `COMPLETED`, `CANCELLED`, `REFUNDED` |
| `PaymentStatus` | `CREATED`, `REQUIRES_ACTION`, `SUCCEEDED`, `FAILED`, `CANCELLED` |
| `EmbeddingJobStatus` | `PENDING`, `RUNNING`, `DONE`, `FAILED` |
| `ImageReferenceStatus` | `PENDING`, `READY`, `REJECTED`, `DELETED` |
| `MediaPurpose` | `PRODUCT`, `SEARCH_REFERENCE` |
| `CollectionStatus` | `DRAFT`, `PUBLISHED` |
| `ReviewStatus` | `VISIBLE`, `HIDDEN` |

## Не реализовано в схеме/коде

- `CheckoutStatus.FAILED` используется только как задел; `MediaStatus.UPLOADED/DELETED`
  не выставляются; `OrderStatus.REFUNDED` не достигается — реальных платежей, выплат и
  возвратов в «Демо v1» нет (СБП — UI-режим, `Payment.provider` остаётся `fake`);
- `Shop.isHidden` выставляется модерацией бренда (`SUSPEND`/скрытие), скрытые бренды не
  попадают на витрину и в подписки;
- refresh-сессии и отзыв семейства реализованы (`identity.Session`, этап 2);
  модерация товаров и отзывов — этапы 4 и 9 (`ProductModerationEvent`,
  `ReviewModerationEvent`).

Это осознанные заделы демо-стенда, а не рабочие сценарии (см. `docs/ROADMAP.md`).
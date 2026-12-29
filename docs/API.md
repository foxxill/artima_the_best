# HTTP API

Базовый путь — `/api` (переменная `API_PREFIX`). Формат — JSON, деньги — целые копейки
(`*Minor`). Фронтенд ходит на тот же origin через прокси `/api`.

Три cookie входа: `access_token` (`httpOnly`, `SameSite=Lax`, 15 минут), `refresh_token`
(`httpOnly`, `path=/api/auth`, 30 дней) и `csrf_token` (читает JS, 30 дней).
Все изменяющие запросы (`POST`/`PUT`/`PATCH`/`DELETE`) при наличии cookie входа требуют
заголовок `x-csrf-token`, равный значению cookie `csrf_token` (double-submit); иначе
`403 CSRF_TOKEN_INVALID`. Гостю `csrf_token` выдаётся на любой `GET`.

## Ошибки

Единый конверт:

```json
{ "code": "VALIDATION_ERROR", "message": "…", "details": {}, "requestId": "…" }
```

`requestId` — из `x-request-id` или сгенерирован сервером. `422` — валидация (zod),
`400` — пустой поисковый запрос, `401/403` — вход/роль/CSRF, `404` — ресурс не найден или
чужой, `409` — конфликт, `410` — ресурс больше не доступен (`PRODUCT_GONE`, этап 2.5),
`412` — недопустимый переход, `413` — файл больше лимита,
`429` — превышен лимит запросов (`RATE_LIMITED`, заголовок `Retry-After`),
`503` — медиа недоступно. Полный реестр кодов — раздел «Реестр кодов ошибок» ниже.

## Аутентификация

| Метод | Путь | Описание |
|---|---|---|
| `POST` | `/api/auth/register` | `{ email, password }` → `201 { user, profile }`, ставит cookie и создаёт сессию |
| `POST` | `/api/auth/login` | `{ email, password }` → `200 { user, profile }`, ставит cookie и создаёт сессию |
| `POST` | `/api/auth/refresh` | по cookie `refresh_token` → `200 { user }`, ротирует access/refresh/csrf |
| `POST` | `/api/auth/logout` | `204`, отзывает сессию и очищает cookie |
| `GET` | `/api/auth/me` | текущий аккаунт с ролями, статусом и блоком `mfa` |
| `POST` | `/api/auth/2fa/challenge` | `{ challengeToken, code }` → `200 { user, profile }`, ставит cookie и создаёт сессию (этап 3.5) |
| `POST` | `/api/auth/2fa/setup` | нужен вход: `{ secret, otpauthUri }` — новый ключ TOTP, проверка ещё не включена |
| `POST` | `/api/auth/2fa/verify` | нужен вход: `{ code }` → `{ recoveryCodes }` — 10 резервных кодов, показываются один раз |
| `POST` | `/api/auth/2fa/disable` | нужен вход: `{ code }` (код приложения или резервный) → `204`; обязательная роль — `409 MFA_DISABLE_FORBIDDEN` |
| `GET/PATCH` | `/api/profile` | профиль текущего аккаунта |

`register` создаёт покупателя (`BUYER`) и профиль; занятый email — `409 EMAIL_TAKEN`, пароль
короче 8 символов — `422 VALIDATION_ERROR`. `login` проверяет argon2id-хеш и отвечает
`401 INVALID_CREDENTIALS` при неверной паре. Создание мастерской перевыпускает access-cookie
с ролью `SELLER`.

Сессии серверные: в `identity.Session` лежит только sha256-хеш refresh-токена, сам токен —
непрозрачные 32 байта. Каждый `refresh` ротирует токен в том же семействе; повтор уже
использованного токена считается кражей — семейство отзывается целиком, ответ
`401 INVALID_TOKEN`. Протухший или чужой refresh-токен даёт `401 INVALID_TOKEN` и чистит
cookie. Фронтенд на `401 INVALID_TOKEN` один раз вызывает `/auth/refresh` и повторяет запрос.

Rate limit (в памяти процесса, лимиты из `RATE_LIMIT_*`): вход — по `ip+email`
(`RATE_LIMIT_LOGIN_PER_MINUTE`), регистрация — на IP за час (`RATE_LIMIT_REGISTER_PER_HOUR`),
медиа (`RATE_LIMIT_MEDIA_PER_MINUTE`), поиск (`RATE_LIMIT_SEARCH_PER_MINUTE`), остальное —
общий лимит на IP (`RATE_LIMIT_GLOBAL_PER_MINUTE`). Второй фактор входа
(`/api/auth/2fa/challenge`) делит лимит входа по ключу `ip` — код нельзя перебирать частотой.

Двухфакторная проверка (этап 3.5, `ACCF-04`, `AUTH-06`): TOTP по RFC 6238 на `node:crypto`
(HMAC-SHA1, шаг 30 с, 6 цифр, окно ±30 с, заглушка `ST-15`). TOTP-секрет хранится только
шифртекстом AES-256-GCM (`identity.Account.totpSecretEnc`), резервные коды — sha256-хешами и
одноразовые. При включённой 2FA `POST /api/auth/login` отвечает
`200 { mfaRequired: true, challengeToken }` без cookie и серверной сессии; токен живёт 5 минут
и годится только для `/api/auth/2fa/challenge` (access-cookie с ним — `401 INVALID_TOKEN`).
Код из приложения или резервный код обменивается на сессию в `POST /api/auth/2fa/challenge`.
`GET /api/auth/me` отдаёт блок `mfa: { enabled, required, recoveryCodesLeft, requiredAt }`.
Роли из `MFA_ENFORCED_ROLES` (гипотеза до `D-16`: `ADMIN,MODERATOR,EDITOR,SHOP_OWNER,SHOP_FINANCE`)
без включённой 2FA получают `403 MFA_REQUIRED` на критичных маршрутах — сейчас это все
`/api/admin/*`, выплаты бренда подключатся на этапе 9.6.

## Health

| Метод | Путь | Описание |
|---|---|---|
| `GET` | `/api/health` | liveness: `{ status, uptimeSeconds }` |
| `GET` | `/api/health/ready` | readiness: `SELECT 1`, `{ status, db }` |

## Каталог и поиск

| Метод | Путь | Примечание |
|---|---|---|
| `GET` | `/api/categories` | дерево активных категорий; скрытые разделы (`isActive = false`) и их поддерево не отдаются |
| `GET` | `/api/products` | `category`, `shop`, `tags` (CSV, ≤5, OR), `attr[<код>]` (этап 1.3), `sort=new\|price_asc\|price_desc`, `minPriceMinor`, `maxPriceMinor`, `inStock`, `cursor`, `limit ≤ 48` |
| `GET` | `/api/listings` | листинг витрины (этап 4.2): `category`, `sub`, `tags`, `attr[<код>]`, `brand`, `city`, `availability`, `maxLeadDays`, `minPriceMinor`, `maxPriceMinor`, `inStock`, `sort=recommended\|new\|price_asc\|price_desc\|fast_shipping`, `cursor`, `limit ≤ 48`; ответ `{ items, nextCursor, total, facets }` |
| `GET` | `/api/shops/:shopSlug/products/:slug` | карточка; публичная, `OptionalAuthGuard` пишет `VIEW`; `attributes[]` — разрешённые характеристики (этап 1.4); `variants[]` — оси, SKU и фото варианта (этап 2.4); недоступный товар — `410 PRODUCT_GONE` (этап 2.5) |
| `GET` | `/api/products/:id` | карточка по id (этап 4.1): публичный адрес `/p/{slug}-{id}` не несёт slug бренда; ответ тот же, что у карточки по slug бренда; правила витрины те же — `404 PRODUCT_NOT_FOUND`, `410 PRODUCT_GONE`, `410 SHOP_SUSPENDED` |
| `GET` | `/api/archive/:id` | архивная страница `PUB-30` (этап 2.5): проданный или снятый с продажи товар; публичная |
| `GET` | `/api/products/:productId/similar` | «похожие» по сохранённому вектору, `limit ≤ 24` (6); исходный бренд уступает первые 4 позиции альтернативам (этап 5.2) |
| `GET` | `/api/search` | `q`, `category`, `minPriceMinor`, `maxPriceMinor`, `inStock`, `limit ≤ 48`, `attr[<код>]`, `skip` (этап 5.1); пустой `q` → `400`; ответ `{ items, degraded, meta, sections, queryId }`; fair exposure (этап 5.3) |
| `GET` | `/api/search/suggest` | подсказки строки поиска (этап 5.1): `q`, `limit ≤ 10`; `{ queries, categories, brands, materials }` |
| `GET` | `/api/search/meta` | разбор запроса без выдачи (этап 5.1): `q`, `skip`; `{ raw, normalized, intent, confidence, chips }` |
| `POST` | `/api/search/feedback` | обратная связь по выдаче (этап 5.3, `AI-F10`): `{ queryId?, query, verdict: USEFUL\|NOT_RELEVANT, reason?, productId? }` → `201 { id }`; доступна гостю |
| `POST` | `/api/search/image` | визуальный поиск (этап 5.2): `{ mediaId, crop? }` → `{ refId, status, features, items, degraded, expiresAt }`; доступен гостю (гостевая сессия-cookie) |
| `GET` | `/api/search/image/:refId` | выдача по сохранённому референсу (этап 5.2): только владельцу, иначе `404 IMAGE_REFERENCE_NOT_FOUND` |
| `DELETE` | `/api/search/image/:refId` | удаление референса (этап 5.2): `204`, файл и вектор уходят вместе |
| `GET` | `/api/recommendations` | только для вошедшего; до 12 товаров; `degraded: true` — популярное |

Листинг — keyset-курсор по ключу сортировки. Ответ `{ items, nextCursor }`; элемент содержит
`tags`, `category { slug, name }` и `leadTimeDays` — из них витрина строит коллекции и бейджи.
`imageUrls` в листинге — `card`-URL, `imageThumbUrls` — `thumb`; карточка товара отдаёт `full`.
Элементы `/api/search`, `/api/products/:id/similar` и `/api/recommendations` берут те же
`slug`/`imageUrls`/`imageThumbUrls` из `search.ProductSearchDoc`.

- `tags=лимит,кастом` — OR-семантика, регистр не важен; неизвестный тег даёт пустую выдачу, не ошибку;
- `sort=new` — по `publishedAt`, `price_asc`/`price_desc` — по `priceFromMinor`;
- курсор версии `v2` хранит свою сортировку (`v2|sort|key|id`). Старый курсор `publishedAt|id`
  понимается как `sort=new`; курсор от другой сортировки даёт `422 INVALID_CURSOR`.

### Поиск: гибрид, чипы и подсказки (этап 5.1)

`GET /api/search` — гибридная выдача (`AI-F01…AI-F04`, `AI-F08`, `AI-F21`): запрос
нормализуется (регистр, `ё` → `е`, пунктуация), переводится из латиницы («ceramika» →
«керамика»), прогоняется через словарь синонимов (`ai.SearchSynonym`) и исправляется по
триграммам (`pg_trgm`, порог `AI_SEARCH_TYPO_THRESHOLD`). Затем определяются намерение
(`PRODUCT|BRAND|MATERIAL|GIFT|INFO`) и чипы атрибутов по живому словарю категорий;
FTS и вектор складываются через RRF (`k = 60`), при отказе вектора — только FTS и
`degraded: true`.

| Параметр | Примечание |
|---|---|
| `q` | запрос; пустой → `400 VALIDATION_ERROR` |
| `category`, `minPriceMinor`, `maxPriceMinor`, `inStock`, `limit` | как раньше; явные значения перекрывают извлечённые чипы |
| `attr[<код>]` | фильтр по характеристикам: `AND` между кодами, `OR` внутри кода; только активные фильтруемые `SELECT`/`MULTISELECT` и активные опции, иначе `422 VALIDATION_ERROR` (`details.attributes[].reason`: `UNKNOWN`, `UNSUPPORTED_TYPE`, `EMPTY`, `VALUE_INVALID`) |
| `skip` | CSV кодов снятых чипов: `category`, `price` или код определения (`skip=price,color`) |
| `img` | зарезервирован под визуальный поиск (`AI-F05`, этап 5.2); в 5.1 не используется |

Ответ:

```json
{ "items": [ /* как у /api/products */ ], "degraded": false,
  "meta": { "raw": "синяя керамическая ваза до 100", "normalized": "синяя керамика ваза до 100",
            "intent": "PRODUCT", "confidence": 0.94,
            "chips": [
              { "kind": "PRICE", "code": "price", "name": "Цена",
                "values": [{ "slug": "max", "value": "до 100 ₽" }], "confidence": 0.9 },
              { "kind": "CATEGORY", "code": "category", "name": "Категория",
                "values": [{ "slug": "keramika", "value": "Керамика" }], "confidence": 0.95 },
              { "kind": "ATTRIBUTE", "code": "material", "name": "Материал",
                "values": [{ "slug": "keramika", "value": "Керамика" }], "confidence": 0.95 }
            ] },
  "sections": {
    "brands": [{ "slug": "anna-shop", "name": "Мастерская Анны", "city": "Пермь",
                 "verified": true, "isNew": false }],
    "collections": [{ "slug": "keramika-sezona", "title": "Керамика сезона", "coverUrl": "…" }],
    "materials": [{ "code": "material", "slug": "keramika", "value": "Керамика", "productCount": 3 }]
  } }
```

- `score` элемента — RRF-оценка гибридной выдачи (не косинус и не `ts_rank_cd`);
- `meta.chips` — то, что AI понял из запроса; чип снимается параметром `skip`, заменяется
  явным `attr[<код>]`/`category`/ценой; `confidence` — средняя уверенность чипов (`0` — не разобран);
- `sections` — бренды (по названию), опубликованные подборки (по названию и описанию) и
  материалы (опции определений «Материал» с товарами); пустые секции не ломают ответ;
- разбор запроса сохраняется в `ai.SearchQuery` с TTL `AI_SEARCH_QUERY_TTL_DAYS` (по умолчанию 30 дней);
- `GET /api/search/meta` отдаёт только `meta` (без выдачи и без вызова модели);
- `GET /api/search/suggest` — подсказки по началу слова: популярные запросы (`ai.SearchQuery`),
  категории (`search.SearchCategory`), бренды и материалы; пустой `q` — пустые списки.

### Визуальный поиск и похожие (этап 5.2)

Поиск по фото (`AI-F05`, `AI-03`, PRODUCT_MAP §6.2) и «похожие» (`AI-F06`, `PDP-15`).

**Загрузка референса** — тот же двухфазный механизм `media`, но с приватным назначением:

1. `POST /api/media/uploads` `{ contentType, sizeBytes, purpose: "SEARCH_REFERENCE" }` →
   `{ mediaId, uploadUrl, expiresAt, maxBytes }`. Гость получает cookie `guest_session`
   (`httpOnly`, `SameSite=Lax`, срок `GUEST_SESSION_TTL_DAYS`); без входа `purpose: "PRODUCT"`
   по-прежнему `401 UNAUTHORIZED`;
2. `PUT <uploadUrl>` с файлом и тем же `content-type`;
3. `POST /api/search/image` `{ mediaId, crop? }` — подтверждает загрузку, считает признаки и выдачу.

**`POST /api/search/image`** — ответ:

```json
{ "refId": "0193…", "status": "READY",
  "features": [
    { "code": "color", "name": "Цвет", "value": "Синий", "slug": "sinij", "confidence": 0.55 },
    { "code": "tone", "name": "Тон", "value": "Тёмный", "slug": "temnyj", "confidence": 0.55 },
    { "code": "saturation", "name": "Насыщенность", "value": "Яркий", "slug": "yarkij", "confidence": 0.55 },
    { "code": "shape", "name": "Форма кадра", "value": "Вертикальный", "slug": "vertikalnyj", "confidence": 0.55 }
  ],
  "items": [ /* как у /api/search */ ], "degraded": false,
  "expiresAt": "2027-01-28T10:00:00.000Z" }
```

- `crop` — область интереса `{ x, y, width, height }` в долях кадра 0…1 (сумма `x + width`
  и `y + height` не больше 1); анализ идёт только по вырезанному фрагменту;
- признаки — эвристика по пикселям (средний цвет, яркость, насыщенность, ориентация),
  в UI показываются с пометкой «предположительно»; лица и личности не распознаются,
  материал по фото не угадывается;
- описание признаков эмбеддится той же моделью, что и товары (`EMBEDDING_MODEL`), и ищется
  по вектору `search.ProductEmbedding`; при недоступном провайдере — FTS по цвету и
  `degraded: true`;
- файл референса хранится приватно (`media/private/*`, публично не раздаётся), EXIF и
  геоданные снимаются перекодированием в webp при загрузке;
- недопустимый файл (битый, меньше 64 px по стороне, пропорции больше 8:1) — нейтральный
  отказ `422 IMAGE_REJECTED` с сообщением «Не удалось обработать изображение. Попробуйте
  другое фото.»; причина в `details.reason` (`TOO_SMALL`, `ASPECT_RATIO`, `UNSUPPORTED_FORMAT`);
- референс принадлежит пользователю или гостевой сессии; `GET`/`DELETE` чужого референса —
  `404 IMAGE_REFERENCE_NOT_FOUND` (неотличимо от несуществующего);
- `GET /api/search/image/:refId` пересчитывает выдачу по сохранённому вектору (цена и наличие
  всегда свежие); истёкший референс — `404`;
- `DELETE /api/search/image/:refId` → `204`: строка `ai.ImageReference` (вместе с вектором),
  привязка файла и сам файл удаляются; повторное удаление — тоже `204`;
- TTL референса — `AI_IMAGE_REFERENCE_TTL_DAYS` (30 дней, `D-15`); истёкшие удаляет
  `SearchMaintenanceWorker` вместе с файлами.

**`GET /api/products/:productId/similar`** — «похожие» (`PDP-15`): только доставляемые
(`inStock`), порог `platform.PlatformSetting.similar_threshold`; исходный бренд исключается
из первых четырёх позиций, если есть релевантные альтернативы (порядок остальных товаров
сохраняется). Ответ `{ items }` без изменений.

### Fair exposure, обратная связь и консоль качества (этап 5.3)

**Fair exposure (`CAT-07`, `AI-F20`, PRODUCT_MAP §6.3)** применяется к выдаче `GET /api/search`
после гибридного ранжирования:

- не больше 2 товаров одного бренда подряд и не больше 4 в топ-24 (лишнее уходит в хвост;
  ограничения мягкие — если альтернатив в выдаче нет, окно добирается ими);
- квота exploration: `ceil(0.15 × 24) = 4` позиции топ-24 отдаются новым брендам (одобрены
  за 90 дней, `PUB-14`), если они уже прошли порог релевантности — то есть попали в выдачу;
- режим наличия не штрафуется (единственные экземпляры и «под заказ» не понижаются),
  продвижение на органику не влияет (платных слотов в органике нет);
- поиск по названию бренда (`intent = BRAND`) ограничения не применяет.

**`POST /api/search/feedback`** (`AI-F10`) — «полезно / не то» + причина:

```json
{ "queryId": "0193…", "query": "синяя ваза", "verdict": "NOT_RELEVANT", "reason": "не тот цвет" }
```

- `verdict`: `USEFUL` | `NOT_RELEVANT`; `query` обязателен (1…200), `reason` — до 200 символов;
- `queryId` — `queryId` из ответа `GET /api/search` (необязателен); вошедшему оценка
  привязывается к `userId`, гостю — нет; ответ `201 { id }`;
- запись ложится в `ai.SearchFeedback` и попадает в метрики консоли качества.

**`GET /api/admin/search-quality?days=30`** (`ADM-33`, `AI-A04`, роли `ADMIN`/`EDITOR`, 2FA) —
метрики периода (1…90 дней), последний срез и состояние golden set:

```json
{ "period": { "from": "…", "to": "…", "days": 30 },
  "metrics": { "queries": 40, "zeroResultQueries": 2, "zeroResultRate": 0.05,
               "feedbackTotal": 10, "feedbackUseful": 8, "feedbackNotRelevant": 2,
               "notRelevantRate": 0.2, "impressions": 120, "newBrandShare": 0.25,
               "concentration": 0.4,
               "brands": [{ "shopId": "…", "impressions": 30, "share": 0.25, "isNewBrand": true }],
               "topQueries": [{ "query": "керамика", "count": 12, "zeroResult": 1 }],
               "topReasons": [{ "reason": "не тот цвет", "count": 2 }] },
  "snapshot": { "id": "…", "ndcg": 0.82, "…": "метрики среза" },
  "goldenSet": { "total": 3, "active": 2, "threshold": 0.7, "lastNdcg": 0.82 } }
```

- zero-result rate и распределение показов считаются по `ai.SearchQuery` (`resultCount`,
  `shownShopIds` — пишутся после каждой выдачи); доля «не то» — по `ai.SearchFeedback`;
- `newBrandShare` — доля показов брендов, одобренных за 90 дней; `concentration` — доля
  топ-10 % брендов в показах (§6.3);
- `POST /api/admin/search-quality/snapshots?days=30` — зафиксировать срез периода
  (`ai.SearchQualitySnapshot`, повторный срез за тот же период перезаписывается): считает
  метрики и `NDCG@10` по активным размеченным запросам golden set (поиск идёт без записи
  запросов); порог NDCG — `platform.PlatformSetting.search_ndcg_threshold` (0.7);
- `GET /api/admin/search-quality/golden` и `PUT /api/admin/search-quality/golden`
  (`{ items: [{ query, expectedIds, note?, isActive? }] }`) — golden set в БД: запрос и
  релевантные товары по порядку убывания релевантности (upsert по `query`);
- `GET /api/admin/search-quality/synonyms` и `PUT /api/admin/search-quality/synonyms`
  (`{ items: [{ term, canonical, kind?, isActive? }] }`) — словарь `ST-17`: термины и
  канонические значения нормализуются (нижний регистр, `ё` → `е`, пунктуация → пробел);
  пустой термин — `422 VALIDATION_ERROR` (`details.synonyms[].reason = EMPTY`).

### История AI и приватность (этап 5.4)

`AI-F17`, `ACC-22`, PRODUCT_MAP §6.4. Только для вошедшего: гостю история недоступна
(`401 UNAUTHORIZED`) — у него текущая сессия-cookie.

| Метод | Путь | Примечание |
|---|---|---|
| `GET` | `/api/me/ai-history` | `{ items, aiTrainingOptIn, retentionDays }`: запросы (`kind: QUERY`) и референсы (`kind: IMAGE`) свежими первыми, до 50 элементов |
| `DELETE` | `/api/me/ai-history` | `204`: удаляет все запросы, референсы, их файлы и векторы |
| `DELETE` | `/api/me/ai-history/:id` | `204`: один элемент; чужой или неизвестный — `404 AI_HISTORY_NOT_FOUND` |
| `PATCH` | `/api/me/privacy/ai-training` | `{ optIn: boolean }` → `{ aiTrainingOptIn }`: согласие на обучение моделей (`ACC-20`) |

- запросы вошедшего хранятся `AI_HISTORY_TTL_DAYS` (180 дней, `D-15`) и привязаны к `userId`;
  у гостя — `AI_SEARCH_QUERY_TTL_DAYS` (30 дней) без владельца;
- референс вошедшего живёт `AI_HISTORY_TTL_DAYS`, гостя — `AI_IMAGE_REFERENCE_TTL_DAYS` (30);
- удаление элемента-референса удаляет строку `ai.ImageReference` (вместе с вектором),
  привязку `media.MediaUsage` и файл (`media/private/*`); удаление запроса убирает строку
  `ai.SearchQuery`;
- согласие на обучение по умолчанию выключено (`AI_TRAINING_OPT_IN_DEFAULT=false`):
  `aiTrainingOptIn` в ответе — явный выбор пользователя, а без него значение из конфига;
- бренды референсы не видят: `GET /api/search/image/:refId` и `DELETE /api/me/ai-history/:id`
  чужого референса отвечают `404` (неотличимо от несуществующего).

### Фильтры по характеристикам (этап 1.3)

`GET /api/products?attr[<код>]=<значение>` — фильтр по словарю категории: `AND` между кодами,
`OR` внутри кода; повторяющиеся параметры (`attr[x]=a&attr[x]=b`) и запятые (`attr[x]=a,b`)
равнозначны. Применяются только активные определения с `isFilterable`.

- `SELECT`/`MULTISELECT` — slug'и опций: `attr[material]=hlopok,len`;
- `NUMBER` — точное значение или диапазон: `attr[god]=2021`, `attr[god]=2020..2022`,
  `attr[god]=..2020`, `attr[god]=2020..`;
- `BOOL` — `true|false` одним значением: `attr[ruchnaya]=true`;
- `TEXT`/`DIMENSIONS` пока не фильтруются, как и неизвестный/нефильтруемый код — `422`:

```json
{ "code": "VALIDATION_ERROR", "message": "Фильтр по характеристикам содержит ошибки",
  "details": { "attributes": [{ "code": "cvet", "reason": "UNKNOWN" }] }, "requestId": "…" }
```

`reason`: `UNKNOWN`, `NOT_FILTERABLE`, `UNSUPPORTED_TYPE`, `VALUE_INVALID`, `EMPTY`,
`TOO_MANY_VALUES` (>20 значений), `TOO_MANY_FILTERS` (>10 кодов, `code: "*"`).
Фильтры не меняют keyset-курсор и сортировки; значения проверяются по живому словарю
(`GET /api/taxonomy`), поэтому новое определение из админки работает без деплоя.
Скрытая ветка категорий (`isActive` предка) не попадает ни в листинг, ни в карточку товара,
ни в поиск и рекомендации.

### Листинг витрины (этап 4.2)

`GET /api/listings` — листинг витрины (`CAT-01…CAT-06`): фильтры, сортировки, счётчик
«N товаров» и фасеты панели фильтров одним запросом. Любая комбинация фильтров
воспроизводится по ссылке; `GET /api/products` остаётся для витрины бренда и блоков главной.

| Параметр | Примечание |
|---|---|
| `category`, `sub` | корень раздела и подкатегория; `sub` уточняет `category`, чужая ветка — `404 CATEGORY_NOT_FOUND` |
| `tags` | CSV, ≤5, OR-семантика (как у `/api/products`) |
| `attr[<код>]` | фильтры по характеристикам (этап 1.3): `AND` между кодами, `OR` внутри кода |
| `brand` | slug бренда; неизвестный или скрытый — `404 SHOP_NOT_FOUND`, приостановленный — `410 SHOP_SUSPENDED` |
| `city` | город бренда без учёта регистра; несовпадение с `brand` — пустая выдача |
| `availability` | режимы наличия через запятую: `IN_STOCK,MADE_TO_ORDER,PREORDER,ONE_OF_A_KIND,LIMITED_EDITION` |
| `maxLeadDays` | «отправка в течение N дней»: `COALESCE(leadTimeDays, productionDaysMax, 0) ≤ N` |
| `minPriceMinor`, `maxPriceMinor` | цена в копейках; `min > max` — `422 VALIDATION_ERROR` |
| `inStock` | `true` — «можно купить сейчас» (совместимость с `/api/products`) |
| `sort` | `recommended` (по умолчанию), `new`, `price_asc`, `price_desc`, `fast_shipping` |
| `cursor`, `limit` | keyset-курсор и размер страницы (`≤ 48`, по умолчанию 24) |

Сортировки (`CAT-04`): `recommended` — `salesCount DESC, publishedAt DESC, id DESC`
(«Рекомендуем»: сначала товары с продажами, затем свежие публикации; метки редакции и оплата
на позицию не влияют); `fast_shipping` — срок отправки по возрастанию, затем свежесть.
Курсор версии `v3` хранит составной ключ (`v3|sort|key|publishedAt|id`); курсор другой
сортировки и мусор — `422 INVALID_CURSOR`.

Ответ:

```json
{ "items": [ /* как у /api/products */ ], "nextCursor": "…", "total": 42,
  "facets": {
    "categories": [{ "slug": "pledy", "name": "Пледы", "count": 12 }],
    "brands": [{ "slug": "anna-shop", "name": "Мастерская Анны", "city": "Пермь", "count": 7 }],
    "cities": [{ "city": "Пермь", "count": 7 }],
    "availability": [{ "mode": "IN_STOCK", "count": 30 }],
    "leadDays": [{ "maxDays": 1, "count": 18 }, { "maxDays": null, "count": 2 }],
    "attributes": [{ "code": "material", "name": "Материал", "type": "MULTISELECT",
                     "options": [{ "slug": "hlopok", "name": "Хлопок", "count": 5 }] }]
  } }
```

- `total` — число товаров под всеми фильтрами (счётчик «N товаров»);
- фасеты считаются по тому же набору фильтров, но каждый — без собственного фильтра
  (бренд и город — без `brand`/`city`, наличие — без `availability`, срок — без `maxLeadDays`,
  характеристики — без `attr[...]`), поэтому витрина показывает соседние варианты выбора;
- `leadDays`: корзины `≤1/3/7/14/30` дней и `maxDays: null` — дольше 30 дней;
- `attributes` — только активные фильтруемые определения и опции со счётчиком > 0;
- фасеты считает `catalog` по своим таблицам (проекция `search` — для текстового и векторного
  поиска); имена брендов и города добавляются через публичный API `shops`;
- `editorialLabel` в элементе выдачи (этап 4.5, `CAT-08`): `{ collectionSlug, collectionTitle,
  expiresAt }` активной метки «Выбор редакции» или `null`; метка не влияет на сортировку.

### Новинки, новые бренды, директория (этап 4.5)

| Метод | Путь | Примечание |
|---|---|---|
| `GET` | `/api/new` | «Новинки» (`PUB-13`, `CAT-13`): товары, опубликованные за 30 дней; параметры, счётчик и фасеты — как у `/api/listings`, сортировка по умолчанию — `new` |
| `GET` | `/api/new-brands` | «Новые бренды» (`PUB-14`, `CAT-14`): витринные бренды с `approvedAt` за 90 дней, свежие первыми; `{ items: BrandDirectoryItem[] }` |
| `GET` | `/api/brands` | директория брендов (`PUB-07`, `CAT-15`): A–Z, фильтры `category`, `city`, `new=true`, `q`; `{ items, total, facets { cities, categories } }` |

- `BrandDirectoryItem`: `{ shop: PublicShop, verified, categories: [{ slug, name }], showcase:
  [{ id, slug, title, priceFromMinor, imageUrl }], isNew, approvedAt }`; `verified` — значок
  «Бренд проверен ARTIMA» (`BRD-12`), `showcase` — до 3 свежих опубликованных товаров бренда.
- Фильтр `category` директории — категория, в которой у бренда есть опубликованные товары;
  `city` — город бренда без учёта регистра; `q` — поиск по названию, специализации и городу.
  Фасеты считаются по всем витринным брендам, а не по отфильтрованным.
- Скрытые, приостановленные и не прошедшие допуск бренды в директорию и «новые бренды» не
  попадают; `approvedAt` ставится решением `APPROVE` и не сбрасывается отпуском.

### Характеристики в карточке товара (этап 1.4)

`GET /api/shops/:shopSlug/products/:slug` отдаёт `attributes[]` — значения уже разрешены
на сервере: витрина не повторяет правило наследования (`includeDescendants`, ближайшее
определение перекрывает предка с тем же кодом).

| Поле | Примечание |
|---|---|
| `code` | код определения |
| `name` | подпись для витрины |
| `type` | `SELECT \| MULTISELECT \| NUMBER \| TEXT \| BOOL \| DIMENSIONS` |
| `unit` | единица измерения (`NUMBER`, `DIMENSIONS`), иначе `null` |
| `value` | `SELECT` — название опции, `MULTISELECT` — массив названий, `NUMBER` — число, `TEXT` — строка, `BOOL` — флаг, `DIMENSIONS` — `{ length, width, height }` |

Порядок — как у словаря (`position`, затем `code`). Значение опции, убранной из словаря,
отдаётся сохранённым `slug`; у товара без значений `attributes` — пустой массив.
Значения неактивных определений в карточку не попадают.

```json
{ "attributes": [
  { "code": "material", "name": "Материал", "type": "MULTISELECT", "unit": null, "value": ["Хлопок"] },
  { "code": "god", "name": "Год", "type": "NUMBER", "unit": "год", "value": 2021 }
] }
```

Редактор бренда получает сырые значения (slug'и опций) из seller-API (`SellerProduct.attributes`)
и подсказки об обязательности из `GET /api/taxonomy` — там же живые определения категории.

### Варианты в карточке товара (этап 2.4)

`variants[]` карточки (`GET /api/shops/:shopSlug/products/:slug`) дополнительно отдаёт:

| Поле | Примечание |
|---|---|
| `axisValues` | оси варианта: `{ "Цвет": "Белый", "Размер": "S" }`; `{}` — вариант без осей |
| `sku` | артикул бренда или `null` |
| `imageUrl` | фото варианта (файл `media` из галереи товара) или `null`; витрина ставит его первым в галерее |

Оси — общая структура товара: либо у всех вариантов пусто, либо у всех один и тот же набор
осей (не больше трёх), а комбинации значений не повторяются. Витрина строит из осей выбор
значений; значение, у которого все варианты недоступны (`availableQty = 0`), неактивно с
причиной «нет в наличии».

### Наличие и сроки (этап 2.1)

Карточка отдаёт `availability` — сводку, рассчитанную сервером:

| Поле | Примечание |
|---|---|
| `mode` | `IN_STOCK \| MADE_TO_ORDER \| PREORDER \| ONE_OF_A_KIND \| LIMITED_EDITION` |
| `canBuyNow` | можно ли положить в корзину: нет остатка — `false`; предзаказ и изготовление на заказ — `true` |
| `shipDate` | дата отправки: `preorderShipDate` или «сейчас + `productionDaysMax`», иначе `null` |
| `stockLeft` | остаток активных вариантов; `null` — безлимит (`MADE_TO_ORDER`/`PREORDER`) |
| `editionLeft` | сколько экземпляров тиража осталось (`LIMITED_EDITION`), иначе `null` |
| `label`, `badge` | готовые подпись и бейдж: «Под заказ · 5–7 дн.», «Предзаказ · отправка 15.04.2026», «1 из 1», «тираж» |

В листинге элемент отдаёт `availabilityMode` и `productionDaysMin/Max` — из них плитка строит бейдж.
Отпуск бренда (этап 3.6): `shipDate` сдвигается на окно отпуска (`PDP-06`), а активный отпуск
`HIDE_BUY` даёт `canBuyNow = false`. Карточка отдаёт `shop.vacation` и `shop.acceptingOrders`
(`BRD-13`).

Поиск — top-N по косинусу без пагинации, ответ `{ items, degraded }`. При недоступном AI
выдача строится по FTS и помечается `degraded: true`. `score` в FTS — `ts_rank_cd`,
в векторном поиске — косинус; UI его не показывает.

### Недоступный товар и архивная страница (этап 2.5)

`GET /api/shops/:shopSlug/products/:slug` отвечает `410 PRODUCT_GONE`, если товар есть, но
недоступен: черновик, скрыт брендом (`isHidden`), скрыт модератором или в архиве. Неизвестный
товар и скрытая ветка категорий — по-прежнему `404 PRODUCT_NOT_FOUND`.
Если приостановлен сам бренд, карточка и страница бренда отвечают `410 SHOP_SUSPENDED`
(`SYS-10`, этап 3.6; `details`: `shopId`, `slug`, `name`).

```json
{ "code": "PRODUCT_GONE", "message": "Товар больше не продаётся",
  "details": { "productId": "…", "reason": "ARCHIVED",
               "archiveUrl": "/archive/pled-krupnoy-vyazki-0193…",
               "shop": { "slug": "anna-shop", "name": "Мастерская Анны" } } }
```

| Поле `details` | Примечание |
|---|---|
| `productId` | id товара: витрина запрашивает по нему похожие (`GET /api/products/:id/similar`) |
| `reason` | `ARCHIVED` — товар в архиве и был на витрине; `UNAVAILABLE` — черновик, скрыт или скрыт модератором |
| `archiveUrl` | только при `ARCHIVED`: `/archive/{slug}-{id}` |
| `shop` | активный и не скрытый бренд товара |

`GET /api/archive/:id` — архивная страница (`PUB-30`): только `ARCHIVED` + `publishedAt != null`
+ не скрыт модератором, иначе `404 PRODUCT_NOT_FOUND`.

| Поле | Примечание |
|---|---|
| `id`, `slug`, `title`, `description`, `materials`, `imageUrls`, `priceFromMinor` | карточка товара |
| `sold` | `salesCount > 0`: экземпляр продан |
| `archivePath` | `/archive/{slug}-{id}` |
| `category` | `{ slug, name }` |
| `shop` | `{ id, slug, name, logoUrl }` активного и не скрытого бренда, иначе `null` |

Единственный экземпляр (`ONE_OF_A_KIND`) после оплаты заказа уходит в архив автоматически
(`PUBLISHED → ARCHIVED` в транзакции оплаты) и получает архивную страницу с `sold: true`.
Похожие товары для архивной страницы отдаёт `GET /api/products/:id/similar`.

### Карточка по id (этап 4.1)

`GET /api/products/:id` отвечает тем же телом, что и `GET /api/shops/:shopSlug/products/:slug`:
публичный адрес `/p/{slug}-{id}` не несёт slug бренда. Правила витрины те же: неизвестный id —
`404 PRODUCT_NOT_FOUND`, скрытый или неопубликованный товар — `410 PRODUCT_GONE`
(`details`: `productId`, `reason`, `archiveUrl?`, `shop`), скрытый и неопубликованный бренд —
`404 PRODUCT_NOT_FOUND`, приостановленный бренд — `410 SHOP_SUSPENDED` (`SYS-10`). Просмотр
вошедшим не-владельцем пишется в сигналы рекомендаций так же, как у адреса со slug бренда.
Адрес со slug бренда остаётся алиасом (`D-07`): витрина заменяет его каноническим `/p/…`.

### Карточка товара: доставка, продавец, налоги (этап 4.3)

`GET /api/products/:id` и `GET /api/shops/:shopSlug/products/:slug` дополнительно отдают
блоки доставки, возврата, бренда и пометку о налогах (`PDP-02`, `PDP-04`, `PDP-06…PDP-08`,
`PDP-10`, `BRD-12`):

| Поле | Примечание |
|---|---|
| `delivery.shippingPriceMinor`, `delivery.pickupAvailable` | стоимость доставки и самовывоз из профиля бренда (`PDP-07`) |
| `delivery.estimate` | `{ minDate, maxDate, minDays, maxDays }` — расчётная дата доставки (`PDP-06`): срок изготовления или дата предзаказа + обработка бренда + транзит; отпуск бренда сдвигает диапазон |
| `returns.policy` | текст условий возврата бренда (`PDP-08`), `null` — не заполнен |
| `brand.verified` | значок «Бренд проверен ARTIMA» (`BRD-12`): KYC/KYB пройден (`VerificationCase.status = VERIFIED`) |
| `brand.country` | страна бренда из одобренной заявки (`PDP-02`, `PDP-10`) |
| `brand.seller` | `{ entityType, registrationData, country }` — юрлицо продавца из одобренной заявки; `null` — заявки нет или юридический блок не заполнен |
| `taxNote` | пометка о налогах (`PDP-04`): «НДС включён в цену» (`brand`) или «НДС рассчитывается при оформлении» (`operator`) — гипотеза до решения `D-01`, конфиг `PAYMENT_LEGAL_MODEL` |
| `shop.productionInfo` | как устроено производство бренда (`PDP-10`) |

`delivery.estimate` считает порт логистики (`shared/kernel/logistics`, `DeliveryEstimator`):
до этапа 6.2 работает заглушка `ST-16` — обработка 1 день и транзит 3–7 дней, без регионов и
ФИАС. Диапазон отправки: наличие — «сейчас», изготовление на заказ — `productionDaysMin…Max`,
предзаказ — `preorderShipDate`. Активный отпуск бренда переносит отправку на конец окна,
запланированный — удлиняет срок, который в него попадает.

## Таксономия (этап 1.2 программы)

| Метод | Путь | Примечание |
|---|---|---|
| `GET` | `/api/taxonomy` | публичная: дерево активных категорий, активные определения характеристик с опциями и счётчиками |

Ответ `{ categories, definitions }`:

- `categories` — дерево как у `GET /api/categories` (скрытые разделы и их поддерево не входят);
- `definitions[]` — `{ id, categoryId, code, name, help, type, unit, isRequired, isFilterable,
  includeDescendants, position, options[] }`; активные и только у видимых категорий;
- `options[]` — `{ slug, value, position, productCount }`; `productCount` — число
  опубликованных, не скрытых и не снятых модератором товаров с этим значением.

`type`: `SELECT | MULTISELECT | NUMBER | TEXT | BOOL | DIMENSIONS`; `unit` есть только у `NUMBER`
и `DIMENSIONS`. Словарь наполняется через админку (`ADM-29`), витрина читает его без деплоя.

## Подборки (ARTIMA SELECTS)

| Метод | Путь | Роль | Примечание |
|---|---|---|---|
| `GET` | `/api/collections` | гость | только опубликованные, порядок `position` → `createdAt`; сводка `{ slug, title, description, isSponsored, position, publishedAt, curatorName, coverUrl, itemCount }`; `?category=<slug>` — подборки с товарами раздела (`PUB-15`) |
| `GET` | `/api/collections/:slug` | гость | опубликованная подборка с `items` (`ProductListItem[]` в заданном порядке); черновик — `404 COLLECTION_NOT_FOUND` |
| `GET` | `/api/collections/product/:productId` | гость | метки редакции на PDP: `{ collection: { slug, title } \| null, selection: { expiresAt, collection: { slug, title } \| null } \| null }`; `collection` — первая опубликованная подборка с товаром (`PDP-22`), `selection` — активная метка «Выбор редакции» (`CAT-08`); скрытый товар меток не получает |
| `GET` | `/api/admin/collections` | `ADMIN`, `EDITOR` | все подборки: `id`, `slug`, `status`, `curatorName`, `itemIds`, превью видимых `items` |
| `POST` | `/api/admin/collections` | `ADMIN`, `EDITOR` | `{ slug?, title, description?, isSponsored?, position?, curatorName? }` → `201`, черновик; без `slug` он строится из `title` (транслит, 3–120, при занятости суффикс `-2`, `-3`…); явный занятый `slug` — `409 COLLECTION_SLUG_TAKEN` |
| `PATCH` | `/api/admin/collections/:id` | `ADMIN`, `EDITOR` | `title`, `description`, `isSponsored`, `position`, `curatorName`; `slug` не меняется |
| `PUT` | `/api/admin/collections/:id/items` | `ADMIN`, `EDITOR` | `{ productIds }` — полная замена состава, до 24, порядок массива = порядок на витрине |
| `POST` | `/api/admin/collections/:id/publish` | `ADMIN`, `EDITOR` | `DRAFT → PUBLISHED`, ставит `publishedAt`; повтор — `412 INVALID_STATUS_TRANSITION` |
| `POST` | `/api/admin/collections/:id/unpublish` | `ADMIN`, `EDITOR` | `PUBLISHED → DRAFT`, очищает `publishedAt` |

Черновик виден только админке. Состав подборки обогащается `catalog` (видимые опубликованные
товары витринных брендов): скрытый товар выпадает из публичного ответа, но остаётся в `itemIds`;
добавить новый скрытый товар нельзя — `422 COLLECTION_PRODUCT_UNAVAILABLE`. Больше 24 товаров —
`422 COLLECTION_ITEMS_LIMIT` (или `422 VALIDATION_ERROR` на уровне схемы). `isSponsored: true` —
метка «Партнёрский материал» на витрине. Модератор получает `403 ROLE_REQUIRED`.

- `coverUrl` (этап 4.5) — фото первого видимого товара подборки, `null` — видимых товаров нет;
  `curatorName` — автор-куратор (`PUB-16`), подпись на странице подборки.
- Недоступный товар (скрыт модератором, снят с публикации, бренд скрыт) автоматически убирается
  из состава подборки воркером редакции (`CAT-16`), куратор получает письмо
  `editorial.collection_item_hidden`.

### Метки «Выбор редакции» (этап 4.5)

`CAT-08`, `ADM-26`, §7.3: метка ставится только из админки, имеет срок (`D-17`, по умолчанию
60 дней — `EDITORIAL_SELECTION_TTL_DAYS`), ведёт на подборку и не влияет на органическое
ранжирование. Метка не продаётся: платного источника у неё нет.

| Метод | Путь | Роль | Примечание |
|---|---|---|---|
| `GET` | `/api/admin/selections` | `ADMIN`, `EDITOR` | все метки: `id`, `targetType`, `targetId`, `targetTitle`, `collection`, `status`, `expiresAt`, `createdByUserId`, `revokedAt`, `createdAt` |
| `POST` | `/api/admin/selections` | `ADMIN`, `EDITOR` | `{ targetType: 'PRODUCT' \| 'BRAND', targetId, collectionId?, expiresAt? }` → `201`; без `expiresAt` срок = `now + EDITORIAL_SELECTION_TTL_DAYS` |
| `PATCH` | `/api/admin/selections/:id` | `ADMIN`, `EDITOR` | `{ expiresAt?, collectionId? }` — продление срока и ссылка на подборку; объект метки не меняется |
| `DELETE` | `/api/admin/selections/:id` | `ADMIN`, `EDITOR` | снятие метки: `ACTIVE → REVOKED` с `revokedAt`, запись остаётся в истории; ответ `200` с меткой |

- Активная метка на объект одна (частичный уникальный индекс `EditorialSelection_active_uq`):
  повтор — `409 SELECTION_ALREADY_ACTIVE`; неизвестная метка — `404 SELECTION_NOT_FOUND`.
- Метка ставится только на доступный объект: скрытый товар или бренд —
  `422 SELECTION_TARGET_UNAVAILABLE`; неизвестная подборка — `404 COLLECTION_NOT_FOUND`.
- Просроченные метки снимает воркер редакции (`ACTIVE → EXPIRED`) и пишет автору письмо
  `editorial.selection_expired`; до тика воркера истёкшая метка уже не показывается на витрине.
- Правка и снятие неактивной метки — `412 INVALID_STATUS_TRANSITION`. Модератор получает
  `403 ROLE_REQUIRED`.

### Главная и витринные слоты (этап 4.6)

`PUB-01`, `ADM-27`: главная наполняется из админки без деплоя. Слот ссылается на подборку,
товар, бренд или категорию, живёт в периоде и имеет порядок; слоты «продвижение» не
создаются (`D-14`).

| Метод | Путь | Роль | Примечание |
|---|---|---|---|
| `GET` | `/api/home` | гость | `{ slots, fallback }`: активные слоты главной по порядку (`id`, `position`, `source`, `title`, `startsAt`, `endsAt`, `target`) и фолбэк `{ newProducts, newBrands, collections }` — новинки за 30 дней (до 5), новые бренды за 90 дней (до 3), опубликованные подборки (до 3); фолбэк заполняется, только когда слотов нет |
| `GET` | `/api/admin/storefronts/:place` | `ADMIN`, `EDITOR` | слоты места: `:place` — `home` или `category` (для категории нужен `?category=<slug>`); ответ `{ place, categorySlug, slots }`, у слота `targetTitle` (`null` — объект недоступен) и `isActive` |
| `PUT` | `/api/admin/storefronts/:place` | `ADMIN`, `EDITOR` | `{ slots: [{ source?, targetType, targetId, title?, startsAt?, endsAt? }] }` — полная замена слотов места, порядок массива = порядок блоков; до 12 слотов |

- `target` слота в `GET /api/home` — размеченный объект: `{ type: 'COLLECTION', collection }`,
  `{ type: 'PRODUCT', product }`, `{ type: 'BRAND', brand }`, `{ type: 'CATEGORY', category }`.
  Скрытый товар, скрытый или приостановленный бренд, черновик подборки и неизвестный раздел
  выпадают из выдачи; если слотов не осталось — включается фолбэк (пустой слот не ломает
  страницу).
- `source`: допустим только `EDITORIAL`; `PROMO` и `AUTO` — `422 SLOT_SOURCE_INVALID`
  (`D-14`: коммерческие слоты не создаются, `AUTO` — вычисляемый фолбэк, а не запись).
- Недоступный объект при сохранении — `422 SLOT_TARGET_UNAVAILABLE` (`details`: `targetType`,
  `targetId`); неизвестное место — `404 STOREFRONT_PLACE_NOT_FOUND`; неизвестный раздел —
  `404 CATEGORY_NOT_FOUND`; для места `category` без `?category=` — `422 VALIDATION_ERROR`.
- Период слота: `startsAt` включительно, `endsAt` не включительно; `endsAt` не позже
  `startsAt` — `422 VALIDATION_ERROR`. Модератор получает `403 ROLE_REQUIRED`.

### Sitemap и robots.txt (этап 4.7)

`SYSF-06`: адреса витрины собираются из БД и отдаются публично без входа. На стенде
reverse proxy отдаёт их по корневым адресам сайта (`docs/DEPLOYMENT.md` §5).

| Метод | Путь | Роль | Примечание |
|---|---|---|---|
| `GET` | `/api/sitemap.xml` | гость | `application/xml; charset=utf-8`, `Cache-Control: public, max-age=900`; `<urlset>` с абсолютными адресами от `WEB_PUBLIC_URL` |
| `GET` | `/api/robots.txt` | гость | `text/plain; charset=utf-8`; `Allow: /`, `Disallow` служебных разделов, `Sitemap: {WEB_PUBLIC_URL}/sitemap.xml` |

- В sitemap попадают только доступные публике адреса: статические разделы (`/`, `/categories`,
  `/new`, `/new-brands`, `/brands`, `/selects`, `/about`, `/how-we-curate`, `/ai`, `/for-brands`,
  `/for-brands/terms`, `/for-brands/apply`, `/help`, `/legal`, `/status`), видимые категории
  двух уровней (`/c/{root}`, `/c/{root}/{sub}`; более глубокие ветки адреса в витрине не имеют),
  бренды витрины (`/b/{slug}`: `ACTIVE`/`ON_VACATION`/`RESTRICTED`, не скрыт), опубликованные
  подборки (`/selects/{slug}`) и опубликованные видимые товары видимых брендов
  (`/p/{slug}-{id}`, до 5000, свежие по изменению сверху, с `lastmod`).
- Не попадают: черновики и архив товаров, скрытые и снятые модератором товары, товары скрытых
  категорий, скрытые и приостановленные бренды (`SUSPENDED`), черновики подборок, поиск,
  метки, архивные страницы и служебные разделы.
- `robots.txt` закрывает `/admin`, `/seller`, `/account`, `/cart`, `/checkout`, `/login`,
  `/register`, `/invite/`, `/2fa`, `/maintenance`, `/orders/`, `/dev/`, `/pay/`,
  `/for-brands/application/`, `/api/`. Поиск и листинги с фильтрами в `robots.txt` не закрыты —
  они помечаются мета-тегом `noindex` на странице, чтобы робот мог увидеть запрет индексации.
- Базовый адрес берётся из `WEB_PUBLIC_URL` (по умолчанию `http://localhost:5173`).

## Избранное и подписки (нужен вход)

| Метод | Путь | Примечание |
|---|---|---|
| `GET` | `/api/me/favorites` | `ProductListItem[]` текущего покупателя: только видимые товары, сначала добавленные позже |
| `PUT` | `/api/me/favorites/:productId` | `204`; повтор идемпотентен; скрытый/несуществующий товар — `404 PRODUCT_NOT_FOUND` |
| `DELETE` | `/api/me/favorites/:productId` | `204`; удаление отсутствующей записи — тоже `204` |
| `GET` | `/api/me/follows` | `{ shops: PublicShop[], newProducts: ProductListItem[] }`: видимые бренды подписки (в порядке подписки) и до 24 их новинок (`publishedAt DESC`) |
| `PUT` | `/api/me/follows/:shopId` | `204`; повтор идемпотентен; невидимый/несуществующий бренд — `404 SHOP_NOT_FOUND` |
| `DELETE` | `/api/me/follows/:shopId` | `204`; повторная отписка — тоже `204` |

Списки принадлежат только текущему пользователю (`userId` берётся из сессии). Скрытый
модератором товар и приостановленный/скрытый бренд выпадают из ответов, но остаются в БД:
после возврата товара в витрину он снова виден в избранном. Подписка на бренд не мешает
отписаться от невидимого бренда (запись просто очищается). Для гостя все маршруты — `401`.

## Адреса доставки (нужен вход)

| Метод | Путь | Примечание |
|---|---|---|
| `GET` | `/api/me/addresses` | `Address[]` текущего покупателя: `{ id, accountId, recipientName, phone, city, street, building, apartment, postalCode, comment, isDefault, createdAt, updatedAt }`; порядок `isDefault DESC, createdAt DESC` |
| `POST` | `/api/me/addresses` | `201 Address`; тело `{ recipientName, phone, city, street, building?, apartment?, postalCode?, comment?, isDefault? }`; первый адрес становится основным, `isDefault: true` снимает флаг с остальных; больше 10 адресов — `409 ADDRESS_LIMIT` |
| `PATCH` | `/api/me/addresses/:id` | `Address`; частичное обновление (нужно хотя бы одно поле); пустая строка очищает необязательное поле; `isDefault: true` делает адрес основным, `isDefault: false` у основного передаёт флаг самому новому из оставшихся |
| `DELETE` | `/api/me/addresses/:id` | `204`; удаление основного передаёт флаг самому новому из оставшихся; чужой или несуществующий адрес — `404 ADDRESS_NOT_FOUND` |

Валидация (zod, `422 VALIDATION_ERROR`): `recipientName` 2–100, `phone` — правило профиля
(`^\+?[0-9 ()-]{7,20}$`), `city` 2–100, `street` 3–200, `building` ≤ 30, `apartment` ≤ 20,
`postalCode` ≤ 12, `comment` ≤ 200. Книга принадлежит только текущему аккаунту: чужой адрес
неотличим от несуществующего. Контракт `POST /api/checkout` не меняется — в `delivery[].address`
уходит текст адреса, собранный витриной (`город, улица, д. …, кв. …, индекс`); основной адрес
подставляется в поле доставки автоматически.

## Персональные подборки (нужен вход)

| Метод | Путь | Примечание |
|---|---|---|
| `GET` | `/api/me/collections` | `UserCollectionSummary[]`: `{ id, title, description, itemCount, preview, createdAt, updatedAt }` (`preview` — до 4 видимых `ProductListItem`), порядок `updatedAt DESC, id DESC`; `?product=<productId>` добавляет к каждой подборке `hasProduct` — чекбоксы «В коллекцию» на карточке товара |
| `POST` | `/api/me/collections` | `201 UserCollectionSummary`; тело `{ title (1–80), description? (≤ 500) }`; пустое описание сохраняется как `null`; больше 30 подборок — `409 USER_COLLECTION_LIMIT` |
| `GET` | `/api/me/collections/:id` | `UserCollectionView`: `{ id, title, description, items, itemCount, createdAt, updatedAt }`; видимые товары в порядке коллекции; чужая или несуществующая — `404 USER_COLLECTION_NOT_FOUND` |
| `PATCH` | `/api/me/collections/:id` | `UserCollectionSummary`; частичное обновление (нужно хотя бы одно поле); `description: null` или пустая строка очищает описание |
| `DELETE` | `/api/me/collections/:id` | `204`; состав уходит каскадом; повтор — `404 USER_COLLECTION_NOT_FOUND` |
| `PUT` | `/api/me/collections/:id/items` | `200 UserCollectionView`; `{ productIds: string[] }` — полная замена состава (≤ 100), порядок массива = порядок в коллекции, дубли схлопываются; больше 100 — `422 VALIDATION_ERROR` |
| `PUT` | `/api/me/collections/:id/items/:productId` | `204`; идемпотентно, товар добавляется в конец; скрытый/несуществующий — `422 COLLECTION_PRODUCT_UNAVAILABLE`; полная коллекция — `409 USER_COLLECTION_ITEMS_LIMIT` |
| `DELETE` | `/api/me/collections/:id/items/:productId` | `204`; удаление отсутствующего товара — тоже `204` |

`itemCount` считает весь сохранённый состав, а `items`/`preview` — только видимые товары
(`PUBLISHED`, бренд активен, нет скрытия модератором): скрытый товар остаётся в подборке и
снова появляется после возврата в витрину. Добавить скрытый товар нельзя, а уже добавленный и
позже скрытый не удаляется автоматически (как в ARTIMA SELECTS). Публичных ссылок на подборки
в цикле нет: их видит только автор.

## Отзывы

| Метод | Путь | Примечание |
|---|---|---|
| `GET` | `/api/products/:productId/reviews` | публично; `{ items, count, average }`: только `VISIBLE`, сначала новые; `average` — один знак после запятой или `null`; скрытый/несуществующий товар — `404 PRODUCT_NOT_FOUND` |
| `GET` | `/api/products/:productId/reviews/eligibility` | публично (optional auth); `{ canReview, review }`: гость получает `{ canReview: false, review: null }` без `401`; `review` — свой отзыв (включая `HIDDEN`) для предзаполнения формы |
| `GET` | `/api/me/reviews` | вошедший; свои отзывы (этап 1 «Кабинеты v1»): включая `HIDDEN`, до 100 записей, порядок `updatedAt DESC, id DESC`; элемент — `{ id, productId, productTitle, productSlug, shopId, shopName, shopSlug, rating, text, status, createdAt, updatedAt }`; `authorUserId` и `orderId` не отдаются; у скрытого товара `productTitle` и `productSlug` — `null`, бренд берётся из `shops` |
| `PUT` | `/api/products/:productId/reviews` | вошедший; `{ rating: 1..5, text?: string\|null (≤ 2000) }`; только после `COMPLETED`-заказа с этим товаром, иначе `403 PURCHASE_REQUIRED`; один отзыв на пару автор + товар, повтор обновляет запись и не снимает `HIDDEN` |
| `POST` | `/api/admin/reviews/:id/hide` | `ADMIN`, `MODERATOR`; `{ internalReason, publicMessage? }`; причина обязательна (`422 MODERATION_REASON_REQUIRED`), неизвестный отзыв — `404 REVIEW_NOT_FOUND` |
| `POST` | `/api/admin/reviews/:id/restore` | `ADMIN`, `MODERATOR`; те же поля, возвращает отзыв в `VISIBLE` |
| `GET` | `/api/admin/reviews?status=&cursor=&limit=` | `ADMIN`, `MODERATOR`; список для модерации, по умолчанию `status=HIDDEN`; `limit` до 50 (по умолчанию 20); ответ `{ items, nextCursor }` |
| `GET` | `/api/seller/reviews?cursor=&limit=` | `SELLER`; отзывы своей мастерской (этап 8 «Кабинеты v1»): все статусы, порядок `createdAt DESC, id DESC`, `limit` до 50 (по умолчанию 20); элемент — `{ id, productId, productTitle, rating, text, status, authorName, createdAt, updatedAt, reply }`, где `reply` — `{ text, createdAt, updatedAt }` или `null`; нет мастерской — `404 SHOP_NOT_FOUND`, мусорный курсор — `422 INVALID_CURSOR` |
| `PUT` | `/api/seller/reviews/:id/reply` | `SELLER`; `{ text: 2..2000 }`; один ответ на отзыв, повтор меняет текст; чужой отзыв — `404 REVIEW_NOT_FOUND`; ответ разрешён и на `HIDDEN`-отзыв |

Публичный отзыв — `{ id, authorName, rating, text, sellerReply, createdAt, updatedAt }`: без
`authorUserId`, `orderId` и `shopId`; `authorName` — первая буква имени заглавной и точка (`A.`).
`sellerReply` — `{ text, createdAt, updatedAt }` или `null`: ответ бренда есть только у видимого
отзыва, вместе со скрытием отзыва пропадает из выдачи. Скрытый отзыв не входит в `items`,
`count` и `average`; правка автором статус не меняет. Скрытый товар отвечает
`404 PRODUCT_NOT_FOUND` на все маршруты отзывов. Повторный `hide`/`restore` пишет новое событие
модерации и не является ошибкой.

Элемент списка модерации (`GET /api/admin/reviews`) — `{ id, productId, productTitle, shopId,
shopName, authorName, rating, text, status, createdAt, updatedAt, lastEvent }`, где `lastEvent`
— `{ action: 'HIDE'|'RESTORE', internalReason, publicMessage, actorUserId, createdAt }` или
`null`. `authorUserId` и `orderId` в ответ не входят. Названия товара и бренда берутся через
публичные порты `catalog`/`shops`, поэтому у скрытого или удалённого товара `productTitle:
null`. Порядок — `updatedAt DESC, id DESC`, курсор keyset (`nextCursor`); невалидный курсор —
`422 INVALID_CURSOR`, неизвестный `status` — `422 VALIDATION_ERROR`.

## Уведомления (нужен вход)

| Метод | Путь | Примечание |
|---|---|---|
| `GET` | `/api/me/notifications` | текущий пользователь; `{ items, unseenCount, preferences }`: события за 30 дней, не более 30, `createdAt DESC`; элемент — `{ id, type, title, body?, link, createdAt }`, `type` — `newProduct`/`orderStatus`/`backInStock`/`newOrder`; `unseenCount` — события с `createdAt > lastSeenAt` (отметки нет — все); сам `GET` отметку не двигает |
| `POST` | `/api/me/notifications/seen` | `204`; ставит `lastSeenAt = now`, строка настроек создаётся при первом вызове |
| `GET` | `/api/me/notifications/preferences` | `{ newProduct, orderStatus, backInStock, newOrder, lastSeenAt, email, transactional }`; `email` — канальные настройки известных типов писем, `transactional` — коды, которые нельзя отключить |
| `PATCH` | `/api/me/notifications/preferences` | `{ newProduct?, orderStatus?, backInStock?, newOrder?, email? }` — не переданное поле не меняется; `email` — `{ 'auth.welcome'?: boolean, 'marketing.digest'?: boolean }`; ответ — как у `GET` |

Событий в БД нет: лента собирается на чтении из данных владельцев через их публичные порты
(ADR-0004). `newProduct` — товары брендов из подписок с `publishedAt > followedAt`;
`orderStatus` — смена статуса заказа продавцом или системой (`actorType !== 'BUYER'`), ссылка
`/orders/:id`; `backInStock` — ручное пополнение остатка (`MANUAL_ADJUSTMENT`, `delta > 0`)
товара из избранного: отмена заказа (`ORDER_CANCELLED`) событием не считается; `newOrder` —
оплаченный заказ мастерской (только при наличии мастерской), ссылка `/seller/orders`.
Выключенный в настройках тип не читает порты и не попадает ни в `items`, ни в `unseenCount`.
Маршруты ленты не возвращают иных ошибок, кроме `401`.

### Письма через outbox (этап 0.4, ADR-0010)

- Регистрация ставит `auth.welcome` в `notifications.NotificationOutbox` **в той же
  транзакции**, что и аккаунт; отправляет `NotificationOutboxWorker` после коммита
  (`NOTIFICATION_WORKER_ENABLED`, пачка `NOTIFICATION_BATCH_SIZE`).
- Транспорт до решения `D-09` — `FileMailSender` (`MAIL_TRANSPORT=file`, `ST-01`): письмо
  пишется в `MAIL_OUTBOX_DIR/*.eml` (по умолчанию `.mail/` в рабочей папке API) и открывается
  почтовым клиентом. `NotificationLog` хранит `provider`, `messageId` и статус — «отправлено»
  не означает «доставлено».
- `idempotencyKey` (`auth.welcome:<userId>`) уникален: повторная постановка не создаёт второе
  письмо и возвращает `queued: false`.
- Ретраи — экспоненциальная задержка (`NOTIFICATION_RETRY_BASE_SECONDS`); после
  `NOTIFICATION_MAX_ATTEMPTS` письмо становится `FAILED` и получает запись
  `NotificationLog(FAILED)`. Письмо без активного шаблона или с неразрешимыми переменными
  помечается `FAILED` сразу: ретрай такое не исправит.
- Канальные настройки: дефолты — транзакционные включены, маркетинг выключен. Выключить
  транзакционный тип — `409 TRANSACTIONAL_TYPE_LOCKED`; включить маркетинг без согласия
  (`D-03`) — `409 MARKETING_CONSENT_REQUIRED`; неизвестный код — `422 VALIDATION_ERROR`.
- Шаблоны создаются миграцией (`NotificationTemplate`, версии), админки текстов пока нет
  (кандидат в `ADM-32`); `webUrl` в письмо подставляет воркер из `WEB_PUBLIC_URL`, поэтому
  шаблон хранит относительный deep-link.


## Мастерская (нужен вход)

| Метод | Путь | Роль | Примечание |
|---|---|---|---|
| `POST` | `/api/shops` | вошедший | `{ name, slug?, description?, city?, contactPhone?, pickupAddress?, shippingPriceMinor?, pickupAvailable? }`; без `slug` адрес строится из `name` (транслит, 3–60, при занятости суффикс `-2`, `-3`…), явный занятый `slug` — `409 SLUG_TAKEN`; выдаёт `SELLER`, повтор → `409 SHOP_ALREADY_EXISTS` |
| `GET` | `/api/shops/me` | вошедший | `404 SHOP_NOT_FOUND` = мастерской ещё нет |
| `GET` | `/api/shops/me/application` | вошедший | `{ status, application }`: статус бренда и текущая заявка (активная, иначе последняя) с перепиской; `application: null` — заявок ещё не было |
| `PUT` | `/api/shops/me/application/draft` | вошедший | `{ payload }` — автосохранение черновика мастера (частичный payload, до 64 КБ); создаёт `DRAFT`, если активной заявки нет |
| `POST` | `/api/shops/me/application/submit` | вошедший | `{ payload? }` — подача: без `payload` берётся сохранённый черновик; ответ `{ status: 'PENDING_REVIEW', application }` |
| `POST` | `/api/shops/me/application/withdraw` | вошедший | отзыв заявки → `WITHDRAWN`, бренд возвращается в `DRAFT` |
| `POST` | `/api/shops/me/application/messages` | вошедший | `{ body (1–2000) }` — сообщение заявителя куратору; доступно в `SUBMITTED`, `IN_REVIEW`, `CHANGES_REQUESTED` |
| `PATCH` | `/api/shops/me` | `SELLER` + `BRAND_SPACE` | название, город, контакты, доставка (этап 3.4: право команды) |
| `GET` | `/api/shops` | — | публичный список брендов: витринные (`ACTIVE`, `ON_VACATION`, `RESTRICTED`), не скрытые, по имени (`PublicShop[]`) |
| `GET` | `/api/shops/:slug` | — | витринные (`ACTIVE`, `ON_VACATION`, `RESTRICTED`), не скрытая; приостановленный бренд — `410 SHOP_SUSPENDED` (`SYS-10`, этап 3.6) |

### Заявка бренда v2 (этап 3.1)

Мастер из десяти блоков (PRODUCT_MAP §4.1): `contact` (имя, роль, email, телефон), `brand`
(название, год, страна, сайт, соцсети, описание, эстетика), `legal` (тип лица, регистрационные
данные, страна), `categories` (основные и дополнительные категории, диапазон цен в копейках),
`portfolio` (5–15 работ: название, материалы, техника, кто изготавливает, 1–5 файлов `media`),
`authorship` (заявление об авторстве, права на изображения, торговая марка, коллаборации),
`production` (где и как производится, тип, ёмкость в месяц), `logistics` (город отправки, зоны,
перевозчики, время обработки), `policies` (стандарт возвратов и SLA), `consents` (правила
маркетплейса, обработка данных), `extra` (пресса, выставки, рекомендации — необязательный).

Стадии: `DRAFT → SUBMITTED → IN_REVIEW ↔ CHANGES_REQUESTED → APPROVED | REJECTED | WAITLISTED |
WITHDRAWN`. Активная заявка у бренда одна (частичный уникальный индекс), история сохраняется:
после `REJECTED` новая заявка доступна только по истечении `reapplyAfter` (по умолчанию 90 дней),
после `WITHDRAWN` — сразу. `Shop.status` зеркалит стадию: `SUBMITTED`/`IN_REVIEW` →
`PENDING_REVIEW`, `CHANGES_REQUESTED` → `CHANGES_REQUESTED`, `APPROVED` → `ACTIVE`, `REJECTED` →
`REJECTED`, `WAITLISTED` → `WAITLISTED`, `WITHDRAWN` → `DRAFT`.

Ошибки: `422 APPLICATION_INCOMPLETE` (`details.missing` — пути незаполненных полей),
`409 APPLICATION_ALREADY_SUBMITTED` (`details.stage`), `409 REAPPLY_TOO_EARLY`
(`details.reapplyAfter`), `404 APPLICATION_NOT_FOUND` (нет активной заявки),
`412 INVALID_STATUS_TRANSITION` (действие недопустимо для стадии).

Письмо о приёме заявки (`application.submitted`) уходит через outbox и содержит ссылку
`/for-brands/application/{token}`; в БД хранится только sha256 токена.

### Публичный статус заявки (PUB-26, без входа)

| Метод | Путь | Примечание |
|---|---|---|
| `GET` | `/api/applications/:token` | `{ stage, brandName, submittedAt, decisionAt, reapplyAfter, waitlistReason, reviewMessage, messages }`; неизвестный токен — `404 APPLICATION_TOKEN_INVALID` |

## Кабинет бренда: онбординг (этап 3.3)

Чек-лист до первой продажи (PRODUCT_MAP §4.2, `STU-02/03/33`): девять шагов, прогресс и
блокеры считаются из фактов бренда и сохраняются в `shops.OnboardingChecklist` — прогресс
виден и в Brand 360. Доступно участникам бренда с ролью `SELLER`: чтение — право
`BRAND_SPACE`, принятие договора и go-live — `AGREEMENT` (только владелец, этап 3.4); у
бренда без одобрения чек-листа ещё нет (`404 ONBOARDING_NOT_STARTED`).

| Метод | Путь | Примечание |
|---|---|---|
| `GET` | `/api/studio/onboarding` | `{ shopId, status, steps, progress, blockers, canGoLive, goLiveRequestedAt, agreement, verification, documents }` |
| `POST` | `/api/studio/documents/:version/accept` | принятие версии договора продавца (`STF-05`); повтор идемпотентен, неизвестная или неактивная версия — `404 AGREEMENT_VERSION_NOT_FOUND` |
| `POST` | `/api/studio/verification/start` | старт KYC/KYB (`STF-04`); повтор при `VERIFIED` идемпотентен |
| `POST` | `/api/studio/verification/refresh` | `{ action?: 'approve' \| 'decline' }` — опрос статуса; `action` — решение заглушки в режиме `manual`, в `auto` — `409 VERIFICATION_NOT_REQUIRED`; без старта — `404 VERIFICATION_NOT_STARTED` |
| `POST` | `/api/studio/go-live` | отправка на go-live review (`STF-06`); без договора и верификации — `409 ONBOARDING_INCOMPLETE` (`details.missing` — незакрытые обязательные шаги, `details.openSteps` — все незакрытые) |

Шаги: `AGREEMENT` (принята действующая версия договора), `VERIFICATION` (`VERIFIED`),
`BRAND_SPACE` (лого, обложка и история), `DELIVERY` (город и платная доставка или адрес
самовывоза), `POLICIES` (возврат и сроки изготовления), `PRODUCTS` (три опубликованных
товара), `PAYOUTS` (этап 9.3), `TWO_FACTOR` (2FA владельца включена — этап 3.5), `GO_LIVE`
(заявка отправлена).
Обязательные для go-live — `AGREEMENT` и `VERIFICATION`, остальные рекомендательные.

Договор версионируется: активная версия одна (публикация новой возвращает шаг `AGREEMENT`),
принятие хранится в `shops.SellerAgreement` с датой и автором. Текст версии `v1` — проект до
юридического утверждения (`D-03`, `isDraft: true`). Верификация идёт через порт
`VerificationProvider`: заглушка `ST-03` (`provider: 'fake'`, `mode: 'auto' | 'manual'`,
`VERIFICATION_FAKE_MODE`) в `auto` подтверждает сразу, в `manual` ждёт `action` в `refresh`.

## Команда бренда и права (этап 3.4)

Матрица «роль × действие» (PRODUCT_MAP §4.10) — один источник правды для API и UI. Роли:
`SHOP_OWNER` (владелец, `Shop.ownerUserId`), `SHOP_ADMIN`, `SHOP_CATALOG`, `SHOP_ORDERS`,
`SHOP_FINANCE`, `SHOP_VIEWER`. Уровни доступа: `FULL` — действие и чтение, `READ` — только
чтение, `NONE` — доступа нет. Действия: `BRAND_SPACE`, `CATALOG`, `ORDERS`, `RETURNS`,
`PAYOUTS`, `REQUISITES`, `ANALYTICS`, `TEAM`, `AGREEMENT`.

| Действие | Владелец | Админ | Каталог | Заказы | Финансы | Наблюдатель |
|---|---|---|---|---|---|---|
| `BRAND_SPACE` (Brand Space, политики, онбординг) | FULL | FULL | — | — | — | READ |
| `CATALOG` (товары, остатки, исправления) | FULL | FULL | FULL | READ | — | READ |
| `ORDERS` (заказы, отправки, отзывы) | FULL | FULL | READ | FULL | READ | READ |
| `RETURNS` (возвраты и споры) | FULL | FULL | — | FULL | READ | READ |
| `PAYOUTS` (выплаты) | FULL | READ | — | — | FULL | — |
| `REQUISITES` (реквизиты) | FULL | — | — | — | — | — |
| `ANALYTICS` | FULL | FULL | FULL | FULL | FULL | FULL |
| `TEAM` (команда) | FULL | FULL | — | — | — | — |
| `AGREEMENT` (договор, go-live, закрытие) | FULL | — | — | — | — | — |

Право проверяет `ShopPermissionGuard` до входа в use-case: `403 ROLE_REQUIRED` с
`details: { action, role, required }`; бренда у пользователя нет — `404 SHOP_NOT_FOUND`.
Участник команды получает глобальную роль `SELLER` при принятии приглашения — без неё
кабинет закрыт `403 ROLE_REQUIRED` от `RolesGuard`.

| Метод | Путь | Право | Примечание |
|---|---|---|---|
| `GET` | `/api/studio/access` | любой участник | `{ shopId, role, roleLabel, permissions }` — карта прав для скрытия разделов в UI |
| `GET` | `/api/studio/team` | `TEAM` | `{ shopId, myRole, limit, members, invitations }`; владелец первым, `limit = 2` (P0: владелец + два участника) |
| `POST` | `/api/studio/team` | `TEAM` | `{ email, role }`; письмо `team.invitation` со ссылкой `/invite/{token}`; повторное приглашение того же email обновляет срок и роль; лимит — `409 TEAM_LIMIT_REACHED` (`details.limit/members/pendingInvitations`), уже в команде — `409 TEAM_MEMBER_EXISTS` |
| `PATCH` | `/api/studio/team/:accountId` | `TEAM` | `{ role }`; владелец — `409 CANNOT_REMOVE_OWNER`, неизвестный участник — `404 TEAM_MEMBER_NOT_FOUND` |
| `DELETE` | `/api/studio/team/:accountId` | `TEAM` | владелец — `409 CANNOT_REMOVE_OWNER`; доступ пропадает сразу (`404 SHOP_NOT_FOUND` на следующих запросах) |
| `DELETE` | `/api/studio/team/invitations/:id` | `TEAM` | отзыв ожидающего приглашения → `REVOKED`; закрытое — `409 INVITATION_ALREADY_USED`, чужое — `404 INVITATION_NOT_FOUND` |
| `GET` | `/api/auth/invitations/:token` | — | без входа: `{ shopName, shopSlug, email, role, roleLabel, expiresAt, status, accountExists }` |
| `POST` | `/api/auth/invitations/:token/accept` | — | `{ password? }`; вошедшему пароль не нужен (email аккаунта обязан совпасть — `403 INVITATION_EMAIL_MISMATCH`), новый аккаунт регистрируется паролем (`422 VALIDATION_ERROR` без него); ответ `{ shopId, shopName, role, user }` + cookie входа |
| `POST` | `/api/auth/invitations/:token/decline` | — | `204`; работает без входа |

Приглашение живёт 7 дней: просроченное — `410 INVITATION_EXPIRED`, использованное или
отозванное — `409 INVITATION_ALREADY_USED`, неизвестный токен — `404 INVITATION_INVALID`.
В БД хранится только sha256 токена.

## Отпуск, приостановка и закрытие бренда (этап 3.6)

`STF-59`/`STU-21` — режим отпуска, `BRD-13` — публичный статус, `STF-66`/`E-08` — закрытие,
`SYS-10` — публичное состояние приостановленного бренда (карта §5.1).

| Метод | Путь | Право | Примечание |
|---|---|---|---|
| `POST` | `/api/studio/vacation` | `BRAND_SPACE` (`FULL`) | `{ action: 'set', from, to, mode: 'HIDE_BUY' \| 'EXTEND_LEAD_TIME', message? }` — включить или запланировать отпуск; `{ action: 'cancel' }` — выключить и вернуться к продажам; ответ `{ status, vacation }` |
| `POST` | `/api/studio/close-request` | `AGREEMENT` (`FULL`, владелец) | запрос закрытия бренда: новые заказы блокируются сразу, `CLOSED` — когда открытых заказов не останется; ответ `{ status, closeRequestedAt, closedAt, openOrders }`, повтор идемпотентен |

- Окно отпуска — `from < to`, окончание в будущем, сообщение покупателям ≤ 300 символов;
  иначе `422 VACATION_INVALID`. Действия доступны в статусах `ACTIVE` и `ON_VACATION`,
  иначе `412 INVALID_STATUS_TRANSITION`.
- Начавшийся отпуск (`from <= now`) переводит бренд в `ON_VACATION`, запланированный — оставляет
  `ACTIVE`. Истёкший отпуск закрывается лениво: `GET`-путь кабинета возвращает `ACTIVE` и очищает окно.
  `POST`-действия отпуска и закрытия пишут событие в журнал бренда (`VACATION_SET`,
  `VACATION_CANCEL`, `CLOSE_REQUEST`).
- `HIDE_BUY` в активном отпуске блокирует покупку: корзина и checkout отвечают
  `409 SHOP_ON_VACATION` (`details`: `shopId`, `vacationFrom`, `vacationTo`, `message`).
  `EXTEND_LEAD_TIME` продаёт дальше: расчётная дата отправки (`availability.shipDate`) и срок
  изготовления позиции заказа сдвигаются на окно отпуска, SLA принятия заказа отсчитывается
  с даты окончания отпуска (`ORDER_ACCEPT_SLA_DAYS = 2`, применяется этапом 7.1).
- Открытые заказы отпуск не отменяет. Запрос закрытия блокирует новые покупки — `409 SHOP_CLOSING`;
  бренд получает `CLOSED` и снимает окно отпуска, когда открытых заказов (`PENDING_PAYMENT`,
  `PAID`, `SHIPPED`) не осталось.
- `PublicShop` (`GET /api/shops`, `GET /api/shops/:slug`) и карточка товара отдают
  `vacation: { state: 'SCHEDULED' | 'ACTIVE', from, to, mode, message, hidesBuy } | null`
  и `acceptingOrders` — `false` при отпуске `HIDE_BUY` или запрошенном закрытии. В карточке
  товара активный отпуск `HIDE_BUY` даёт `availability.canBuyNow = false`.
- Приостановленный бренд (`SUSPENDED`) витрину не показывает: `GET /api/shops/:slug` и
  карточка товара отвечают `410 SHOP_SUSPENDED` (`details`: `shopId`, `slug`, `name`) —
  публичное состояние `SYS-10`; из списка брендов и каталога он исключён. Приостановка и
  повторный допуск — решения модерации (`SUSPEND`/`REINSTATE`), доступны в том числе из `ON_VACATION`
  и `RESTRICTED`.
- Статусы бренда расширены значениями `ON_VACATION` и `RESTRICTED` (санкция без остановки продаж —
  этап 10.2).

## Brand Space и редактор блоков (этап 4.4)

`PUB-08…PUB-12`, `BRD-01…BRD-03`, `BRD-06`, `BRD-07`, `BRD-12`, `BRD-13`, `STU-04/05`,
`STF-07/08/10`. Блоки Brand Space: `COVER`, `LOGO`, `STORY`, `PROCESS`, `TEAM`, `WORKSHOP`,
`MATERIALS`, `LINKS`, `LOOKBOOK` — один блок каждого типа на бренд, порядок задаёт `position`
(порядок массива при сохранении).

| Метод | Путь | Право | Примечание |
|---|---|---|---|
| `GET` | `/api/brands/:slug` | — | витрина бренда: `PublicShop` + `blocks[]` (только опубликованные) + `brand { verified, country, seller }`; правила видимости как у `/api/shops/:slug` (`410 SHOP_SUSPENDED`, `404 SHOP_NOT_FOUND`) |
| `GET` | `/api/brands/:slug/about` | — | `{ shop, blocks, brand }` — только блоки «О бренде и процессе» (`STORY`, `PROCESS`, `TEAM`, `WORKSHOP`, `MATERIALS`, `LINKS`, `LOOKBOOK`) |
| `GET` | `/api/brands/:slug/terms` | — | `{ shop, brand, terms { shippingPriceMinor, pickupAvailable, returnPolicy, productionTerms, productionInfo, legal } }` — условия бренда и юрлицо продавца (`BRD-06`) |
| `GET` | `/api/studio/space` | `BRAND_SPACE` (`READ`) | `{ shop, blocks, revisions, warnings }` — редактор: все блоки (включая черновики), правки и предупреждения доступности |
| `PUT` | `/api/studio/space` | `BRAND_SPACE` (`FULL`) | `{ blocks: [{ type, title?, body?, mediaIds?, content? }], name?, logoMediaId?, acceptContrastWarning? }` — сохраняет блоки; `name` и `logoMediaId` уходят на модерацию, остальное публикуется сразу |
| `POST` | `/api/studio/space/publish` | `BRAND_SPACE` (`FULL`) | публикует все блоки бренда (черновики становятся видны на витрине сразу) |
| `GET` | `/api/studio/space/preview` | `BRAND_SPACE` (`READ`) | `{ shop, blocks, brand, warnings }` — превью `STU-05`: все блоки, включая черновики |
| `GET` | `/api/admin/brands/:id/space-revisions` | `ADMIN`/`MODERATOR` + 2FA | правки бренда (`ShopBlockRevision[]`), новые первыми |
| `POST` | `/api/admin/brands/:id/space-revisions/:revisionId/decision` | `ADMIN`/`MODERATOR` + 2FA | `{ decision: 'APPROVE' \| 'REJECT', reason? }`; одобрение применяет название или лого, отклонение требует причины (`422 MODERATION_REASON_REQUIRED`) |

- Блок в ответе: `{ id, type, position, title, body, media: [{ id, url, card, thumb }], content,
  isPublished }`. `content` — `{ textColor?, overlayColor? }` у `COVER`, `{ links: [{ url, label }] }`
  у `LINKS`, `{ alts: string[] }` у блоков с медиа (alt-тексты по порядку `mediaIds`).
- **Существенные изменения — на модерацию (`STF-10`).** Изменение `name` или `logoMediaId`
  создаёт активную правку `ShopBlockRevision` (`kind: NAME | LOGO`, `status: PENDING`); до
  одобрения публичные поля бренда не меняются. Активная правка одного вида одна (частичный
  уникальный индекс `ShopBlockRevision_pending_uq`), повторное сохранение заменяет её payload.
  Остальные блоки публикуются сразу с пост-модерацией. Юрлицо (`LEGAL`) меняется через заявку
  бренда (`STU-24`), решение по такой правке отвечает `422 VALIDATION_ERROR`.
- **Новый блок — черновик** (`isPublished = false`), правка опубликованного блока видна сразу;
  `POST /api/studio/space/publish` публикует все блоки. Витрина отдаёт только `isPublished`.
- **Контраст обложки (`STU-05`)** считается по WCAG 2.x между `textColor` и `overlayColor`
  (по умолчанию `#ffffff` на `#111111`). Ниже 4.5:1 — `422 CONTRAST_TOO_LOW` (`details`: `ratio`,
  `required`) без `acceptContrastWarning: true`; с согласием контент сохраняется, а `warnings`
  ответа содержит `{ code: 'CONTRAST_TOO_LOW', blockType, ratio, required, message }`.
  Медиа без alt-текста даёт предупреждение `MISSING_ALT` (не блокирует).
- **Внешние призывы покупать вне ARTIMA запрещены (`BRD-07`)**: заголовки, тексты, подписи
  ссылок и alt-тексты проверяются на шаблоны «купить на сайте», «заказ в директ», «оплата на
  карту» и т. п. — `422 EXTERNAL_PURCHASE_CALL` (`details`: `blockType`, `phrase`). Сами ссылки
  на сайт и соцсети бренда разрешены и на витрине помечаются как внешние.
- Медиа блоков принадлежат бренду: `MediaUsage` синхронизируется вместе с логотипом и обложкой
  (включая логотип из активной правки), чужой файл — `404 MEDIA_NOT_FOUND`.
- Правки на модерацию: `404 SPACE_REVISION_NOT_FOUND` — правка не найдена у бренда,
  `412 INVALID_STATUS_TRANSITION` — правка уже рассмотрена, `403 OWN_SHOP_MODERATION` — свой бренд.

## Системные поверхности (этап 0.3 программы)

| Метод | Путь | Роль | Примечание |
|---|---|---|---|
| `GET` | `/api/system/status` | — | `{ flags, banner, maintenance, serverTime }`; публичный, нужен витрине до входа |
| `GET` | `/api/admin/system/flags` | `ADMIN` | список флагов (`key`, `enabled`, `scope`, `version`, `comment`, `updatedAt`) |
| `PATCH` | `/api/admin/system/flags/:key` | `ADMIN` | `{ enabled?, comment? }`; `version` инкрементируется, неизвестный ключ — `404 FLAG_NOT_FOUND`, пустой патч — `422 VALIDATION_ERROR` |
| `GET` | `/api/admin/system/banner` | `ADMIN` | действующий баннер или `null` |
| `PUT` | `/api/admin/system/banner` | `ADMIN` | `{ text (1–300), level: info\|warning\|critical, startsAt, endsAt \| null }`; `endsAt` позже `startsAt` |
| `DELETE` | `/api/admin/system/banner` | `ADMIN` | `204`; идемпотентно |
| `POST` | `/api/admin/system/maintenance` | `ADMIN` | `{ startsAt, endsAt, message }`; окно обязано заканчиваться в будущем, ответ — `{ id, startsAt, endsAt, message }` |

Новые флаги создаются миграцией/сидом, а не админкой: админ меняет только значения. Сид
этапа 0.3 — `web.home.promo` и `web.home.recommendations` (включены, чтобы поведение витрины
не менялось).

**Режим обслуживания.** Пока активно окно (`startsAt <= now < endsAt`), изменяющие запросы
(`POST/PUT/PATCH/DELETE`) получают `503 MAINTENANCE_ACTIVE` с `details.message`,
`details.endsAt` и заголовком `Retry-After`. Исключения: staff (`ADMIN`, `MODERATOR`,
`EDITOR`), служебные маршруты `/health`, `/auth`, `/system` и все `GET/HEAD/OPTIONS`.
Проверка идёт в глобальном интерсепторе после гардов, поэтому `401/403` приоритетнее `503`;
результат кэшируется на 5 секунд, админские изменения сбрасывают кэш.

## Товары продавца (роль `SELLER`)

С этапа 3.4 чтение требует права команды `CATALOG` (`READ`), изменения — `CATALOG` (`FULL`);
`GET` доступен и ролям с `READ` (`SHOP_ORDERS`, `SHOP_VIEWER`), `SHOP_FINANCE` получает
`403 ROLE_REQUIRED`. То же для `/api/seller/orders` и `/api/seller/reviews` — право `ORDERS`.

| Метод | Путь | Примечание |
|---|---|---|
| `GET` | `/api/seller/products` | свои товары, включая черновики |
| `POST` | `/api/seller/products` | черновик с вариантами; `priceFromMinor` считается по активным |
| `PATCH` | `/api/seller/products/:id` | поля товара, галерея, полная замена `variants` |
| `POST` | `/api/seller/products/:id/publish` | идемпотентная публикация; архивный товар сначала `restore` |
| `POST` | `/api/seller/products/:id/unpublish` | `PUBLISHED → DRAFT` |
| `POST` | `/api/seller/products/:id/archive` | `DRAFT/PUBLISHED → ARCHIVED` |
| `POST` | `/api/seller/products/:id/restore` | `ARCHIVED → DRAFT` |
| `DELETE` | `/api/seller/products/:id` | `204`; удаление черновика (этап 2.5): только `DRAFT`, товар с заказами — `409 PRODUCT_HAS_ORDERS` |
| `PATCH` | `/api/seller/products/:id/visibility` | `{ isHidden: boolean }`; товар остаётся в статусе |
| `PATCH` | `/api/seller/products/:id/variants/:variantId/stock` | остаток или `null` (безлимит) |
| `POST` | `/api/seller/products/bulk` | `200`; массовые действия (этап 6 «Кабинеты v1»): `{ productIds (1–50), patch? \| action? }`; ответ `{ updated, failed }` |
| `POST` | `/api/seller/products/:id/duplicate` | `201`; копия товара черновиком (этап 6 «Кабинеты v1») |
| `POST` | `/api/seller/products/:id/schedule` | `201`; отложенная публикация черновика (этап 7 «Кабинеты v1»): `{ publishAt }`, ответ — товар с `scheduledPublishAt` |
| `DELETE` | `/api/seller/products/:id/schedule` | `204`; снятие расписания (идемпотентно) |
| `POST` | `/api/seller/products/:id/submit` | `201`; автопроверка карточки (этапы 2.2–2.3): `{ reviewState, qualityScore, issues[] }`, статус не меняется; риск → `PENDING` в очередь |

`POST /api/seller/products/bulk`: ровно одно из двух — `patch` (`isHidden?`,
`leadTimeDays?` 0–60 или `null`, `categoryId?`) **или** `action`
(`publish` \| `unpublish` \| `archive`); иначе `422 VALIDATION_ERROR`. Дубли `productIds`
схлопываются, `categoryId` проверяется один раз до цикла (`422 CATEGORY_NOT_FOUND`).
Обработка идёт по одному товару существующими методами: доменная ошибка по товару
(`SHOP_NOT_ACTIVE`, `INVALID_STATUS_TRANSITION`, `PRODUCT_NOT_FOUND`, `NO_ACTIVE_VARIANTS`)
не обрывает пачку, а попадает в `failed: [{ productId, code }]`; успешные id — в `updated`.
Чужой товар неотличим от несуществующего (`PRODUCT_NOT_FOUND` в `failed`).

`scheduledPublishAt` есть только в ответах кабинета: публичная карточка и листинг поле не
отдают, поэтому дата не влияет на витрину.

`POST /api/seller/products/:id/schedule`: только черновик (`PUBLISHED`/`ARCHIVED` →
`412 INVALID_STATUS_TRANSITION`), только активный бренд (`412 SHOP_NOT_ACTIVE`), дата —
ISO-8601 в будущем и не дальше 90 дней (`422 VALIDATION_ERROR`). Повторный вызов
перезаписывает дату. Публикация вручную, смена статуса и архивация снимают расписание;
модераторское скрытие товар не публикует.

Отложенную публикацию исполняет `ProductPublishWorker` (тик 60 с, флаг
`PRODUCT_PUBLISH_WORKER_ENABLED`): берёт до 50 черновиков с `scheduledPublishAt <= now`,
проверяет, что бренд `ACTIVE` и не скрыт, считает `priceFromMinor` по активным вариантам и
публикует с `publishedAt = now`. Если бренд приостановлен или активных вариантов нет, дата
сохраняется — попытка повторится на следующем тике.

`POST /api/seller/products/:id/duplicate`: копия получает `title` с суффиксом « (копия)»
(обрезается до 160 символов), тот же `categoryId`, описание, материалы, теги, срок,
галерею (файлы `media` переиспользуются, порядок сохраняется), варианты (названия, атрибуты,
цены, `isActive`, `isDefault`, срок) и новый `slug` из названия. Остаток: `null` (безлимит)
копируется как `null`, конечный — как `0`. Копия всегда `DRAFT` без `publishedAt`,
`salesCount = 0`, без скрытия и модерации. Чужой или несуществующий товар — `404 PRODUCT_NOT_FOUND`.

Автопроверка карточки (этап 2.2 программы): `POST /api/seller/products/:id/submit` считает
оценку 0–100 и возвращает `{ reviewState, qualityScore, issues[] }`; статус и публикация товара
не меняются. Правила: обязательные характеристики категории, ≥ 3 фото, сторона файла `media`
от 800 px, описание от 80 символов, запрещённые слова из словаря `catalog."BannedWord"`
(в названии, описании, материалах, тегах), цена ниже 30% или выше 300% медианы опубликованных
товаров категории (выборка от 5), дубликаты фото по хешу файла или внешней ссылке. Замечание —
`{ code, severity (BLOCKING|WARNING), field, message, details? }`. Любое `BLOCKING`-замечание
или оценка ниже 60 → `CHANGES_REQUESTED`; иначе риск-категория или первые 10 товаров бренда →
`PENDING` (очередь модерации, этап 2.3), остальные → `AUTO_REVIEW`; повторная подача разрешена.
Существенная правка опубликованного товара (категория, название, материалы, галерея) запускает
ту же проверку автоматически, текущая версия остаётся на витрине; результат виден в
`reviewState`, `qualityScore`, `qualityIssues`, `submittedAt`, `reviewDeadlineAt` и
`moderationFieldReasons` ответа seller-товара. Публикация (`publish`, в том числе отложенная)
закрыта, пока товар ждёт решения (`412 MODERATION_REQUIRED`) или возвращён на исправление
(`422 QUALITY_CHANGES_REQUIRED` с `details.issues`).

`slug` при создании **необязателен**: без него адрес строится из `title` — транслит в латиницу
(`«Плед крупной вязки»` → `pled-krupnoy-vyazki`), только `a-z0-9-`, 3–120 символов; если из
названия не выходит трёх символов, берётся `tovar`. Занятый в этой мастерской адрес получает
суффикс `-2`, `-3`, … (после 20 попыток — случайный хвост). Явно переданный `slug` валидируется
как раньше и при занятости даёт `409 PRODUCT_SLUG_TAKEN`. После создания `slug` не меняется.

Тот же механизм действует для остальных адресов: категория (`POST /api/admin/categories`,
из `name`, 3–120, fallback `tovar`), бренд (`POST /api/shops`, из `name`, 3–60, fallback `brend`)
и подборка (`POST /api/admin/collections`, из `title`, 3–120, fallback `podborka`). Общий
генератор — `apps/api/src/shared/kernel/slug.ts`; в интерфейсе поля «Адрес» нет нигде.

Галерея: `imageMediaIds` (загруженные файлы) идут перед `imageUrls` (legacy-ссылки), всего
≤ 10 (`422 TOO_MANY_IMAGES`). Первый элемент — обложка. Правка цены/остатка не создаёт задачу
эмбеддинга; правка названия, описания, категории, материалов, тегов или названий вариантов — создаёт.

Ответ продавца (`GET /api/seller/products`, `POST /api/seller/products`, `PATCH /api/seller/products/:id`)
дополнительно отдаёт `imageMediaIds` — идентификаторы загруженных файлов в порядке галереи (внешние
ссылки в него не входят). В `PATCH` любое из полей галереи заменяет её целиком (`imageMediaIds` —
файлы, `imageUrls` — внешние ссылки), поэтому кабинет бренда всегда присылает оба массива, чтобы
не потерять привязки.

Варианты (этап 2.4 программы): у варианта появились `axisValues`, `sku` и `imageMediaId`.

- `axisValues` — оси варианта: `{ "Цвет": "Белый", "Размер": "S" }`, не больше трёх осей; набор
  осей один на товар (у всех вариантов пусто или у всех одинаковые ключи), комбинации значений
  не повторяются — иначе `422 VARIANT_CONFLICT`; форма осей (имя 1–40, значение 1–60) — `422 VALIDATION_ERROR`;
- `sku` — артикул бренда, уникален в пределах бренда (`409 VARIANT_SKU_TAKEN`), пусто/`null` — не задан;
- `imageMediaId` — фото варианта: файл `media` из галереи товара (`422 VARIANT_IMAGE_INVALID`,
  если файла в галерее нет; одно фото у двух вариантов — `422 VARIANT_CONFLICT`); удаление файла
  из галереи снимает привязку;
- `PATCH` — полная замена набора вариантов (как и раньше): отсутствующие деактивируются;
- ответы seller-товара дополнительно отдают `imageUrl` у варианта; `duplicate` копирует оси и
  фото, но не SKU (он уникален в бренде).

Характеристики (этап 1.2 программы): `attributes` — объект «код определения → значение».
Ключи — коды активных определений категории товара (свои и унаследованные по `includeDescendants`;
ближайшее к товару определение перекрывает предка). Форма значения зависит от типа: `SELECT` —
slug опции строкой, `MULTISELECT` — массив slug'ов, `NUMBER` — число (в `unit`), `TEXT` — строка
до 2000 символов, `BOOL` — `true|false`, `DIMENSIONS` — `{ length, width, height }` (положительные
числа в `unit`). `null` и `[]` очищают значение.

- `POST` принимает `attributes` (по умолчанию `{}`), `PATCH` — полная замена набора: поле не
  передано — значения не меняются, `{}` — очищаются; ответы seller-товара отдают `attributes`
  в том же формате;
- ошибки: неизвестный код — `422 ATTRIBUTE_DEFINITION_NOT_FOUND` (`details.code`), неверная форма
  или опция не из справочника — `422 ATTRIBUTE_VALUE_INVALID`;
- черновик можно сохранять неполным: обязательные (`isRequired`) характеристики проверяются при
  публикации — `422 ATTRIBUTE_REQUIRED` (`details.missing` — коды), в том числе в `bulk`
  (`failed`) и в отложенной публикации (дата сохраняется, попытка повторится на следующем тике);
- смена `categoryId` без `attributes` допустима, только если существующие значения применимы к
  новой категории; иначе `422 ATTRIBUTE_VALUE_INVALID` (`details.code`, `details.reason =
  CATEGORY_CHANGED`) — пришлите новый набор;
- `duplicate` копирует значения характеристик исходного товара.

Наличие и сроки (этап 2.1 программы): `availabilityMode`, `productionDaysMin/Max`,
`preorderShipDate` (ISO-8601), `editionSize`, `editionNumber`.

- `IN_STOCK` — продажа из остатка вариантов, поля режима не заполняются;
- `MADE_TO_ORDER` — обязательны `productionDaysMin/Max` (1–365, `min ≤ max`), остаток может быть `null`;
- `PREORDER` — обязательна `preorderShipDate` в будущем, покупка открыта до этой даты;
- `ONE_OF_A_KIND` — суммарный остаток активных вариантов ≤ 1 и без безлимита; покупается только 1 шт.;
- `LIMITED_EDITION` — `editionSize ≥ 1`, `editionNumber` в диапазоне 1…`editionSize`;
- ошибки: `422 AVAILABILITY_INCOMPLETE` (нет обязательного поля режима), `422 AVAILABILITY_INVALID`
  (поля чужого режима, дата в прошлом, плохой диапазон), `422 EDITION_INVALID` (номер больше тиража),
  `422 INVALID_QTY` (единственный экземпляр — больше 1 шт. в корзине или checkout);
- публикация проверяет режим заново: прошедшая дата предзаказа → `422 AVAILABILITY_INVALID`,
  отложенная публикация в этом случае ждёт и сохраняет дату;
- `PATCH` без полей режима их не меняет; `duplicate` копирует режим, но номер экземпляра не клонирует.

Удаление и архив (этап 2.5 программы): `DELETE /api/seller/products/:id` удаляет только
черновик (`204`). Опубликованный и архивный товар не удаляются — `412 INVALID_STATUS_TRANSITION`
(«перенесите в архив»); черновик, у которого есть позиции в заказах (в том числе отменённых),
— `409 PRODUCT_HAS_ORDERS`. Вместе с черновиком уходят варианты, галерея, значения
характеристик, события модерации и ручные движения остатка; проекция поиска и привязка файлов
`media` освобождаются после коммита. Проданный единственный экземпляр (`ONE_OF_A_KIND`)
архивируется автоматически в транзакции оплаты заказа и получает публичную архивную страницу
(`GET /api/archive/:id`); отмена оплаченного заказа автоархив не откатывает — бренд
восстанавливает товар через `restore`.

## Админка (роли команды)

Все маршруты требуют входа и staff-роли: покупатель или продавец без staff-роли получает
`403 ROLE_REQUIRED`. Решения модератора пишут событие в историю. Роль из `MFA_ENFORCED_ROLES`
(по умолчанию staff) без включённой 2FA получает `403 MFA_REQUIRED` на любом `/api/admin/*`
(этап 3.5) — 2FA включается в `/2fa`, а не в админке.

### Качество поиска (этап 5.3)

| Метод | Путь | Роль | Примечание |
|---|---|---|---|
| `GET` | `/api/admin/search-quality` | `ADMIN`, `EDITOR` | метрики периода `?days=1…90` (30), последний срез и golden set — см. «Fair exposure, обратная связь и консоль качества» |
| `POST` | `/api/admin/search-quality/snapshots` | `ADMIN`, `EDITOR` | срез периода с `NDCG@10` на golden set (`ai.SearchQualitySnapshot`) |
| `GET` | `/api/admin/search-quality/golden` | `ADMIN`, `EDITOR` | golden set: запросы с разметкой релевантных товаров |
| `PUT` | `/api/admin/search-quality/golden` | `ADMIN`, `EDITOR` | разметка golden set (upsert по `query`) |
| `GET` | `/api/admin/search-quality/synonyms` | `ADMIN`, `EDITOR` | словарь синонимов `ST-17` включая неактивные записи |
| `PUT` | `/api/admin/search-quality/synonyms` | `ADMIN`, `EDITOR` | правка словаря: термины нормализуются, пустой — `422 VALIDATION_ERROR` |

### Команда

| Метод | Путь | Роль | Примечание |
|---|---|---|---|
| `GET` | `/api/admin/staff` | `ADMIN` | сотрудники `{ userId, email, roles }`; только staff-роли (`ADMIN`, `MODERATOR`, `EDITOR`) |
| `PUT` | `/api/admin/staff` | `ADMIN` | `{ email, roles }` → `200`; неизвестный email — `404 ACCOUNT_NOT_FOUND`; снять `ADMIN` с себя — `409 CANNOT_REVOKE_OWN_ADMIN`; дубли ролей — `422 VALIDATION_ERROR`; роли `BUYER`/`SELLER` сохраняются |

### Покупатели

| Метод | Путь | Роль | Примечание |
|---|---|---|---|
| `GET` | `/api/admin/accounts` | `ADMIN`, `MODERATOR` | список аккаунтов: `{ items, nextCursor }`, элемент — `{ id, email, status, roles, lastLoginAt, createdAt }`; `q` — подстрока email (регистронезависимо), `status=ACTIVE\|BLOCKED\|DELETED`, `role=BUYER\|SELLER\|ADMIN\|MODERATOR\|EDITOR`, keyset-курсор `(createdAt, id)` (`limit` 20, максимум 50, мусорный курсор — `422 INVALID_CURSOR`) |
| `GET` | `/api/admin/accounts/:id` | `ADMIN`, `MODERATOR` | аккаунт, роли, даты и `profile` (`displayName`, `phone`, `avatarUrl` из `users`; `null`, если профиль ещё не создавался); без пароля и сессий; неизвестный — `404 ACCOUNT_NOT_FOUND` |
| `PATCH` | `/api/admin/accounts/:id/status` | `ADMIN` | `{ status: 'ACTIVE' \| 'BLOCKED' }`; блокировка самого себя — `409 CANNOT_BLOCK_SELF`, `DELETED` не реактивируется — `409 ACCOUNT_DELETED`; повторная установка того же статуса — `200` |

`ACCOUNT_BLOCKED` действует сразу: `IdentityAccessTokenVerifier` читает статус из БД на каждом
запросе, а `POST /api/auth/refresh` отзывает семейство сессий. Смена статуса пишется в лог только
идентификаторами, статусами и актором (email/телефон не логируются). Просмотр списка и карточки
открыт `MODERATOR` (раздел «Покупатели» в админке), мутация — только `ADMIN`.

### Заказы (read-only)

| Метод | Путь | Роль | Примечание |
|---|---|---|---|
| `GET` | `/api/admin/orders` | `ADMIN` | все заказы площадки: `{ items, nextCursor }`; элемент — `{ id, number, status, totalMinor, shopId, shopName, shopSlug, buyerUserId, buyerContacts, createdAt, paidAt, shippedAt, completedAt }`; фильтры `q` (подстрока номера, регистронезависимо, ≤40), `status`, `shopId`, `buyerUserId`; keyset-курсор `(createdAt, id)` (`limit` 20, максимум 50, мусорный курсор — `422 INVALID_CURSOR`) |
| `GET` | `/api/admin/orders/:id` | `ADMIN` | `OrderDetails`: позиции, история, доставка, трек и снимок контактов покупателя; неизвестный — `404 ORDER_NOT_FOUND` |

Только чтение: мутаций статусов, отмены, возвратов и оплаты из админки нет. Email покупателя
в `orders` не хранится: отдаём снимок `buyerContacts` (`name`, `phone`) и `buyerUserId` для
перехода в раздел «Покупатели». `shopName`/`shopSlug` подставляются из `shops` одним
пакетным запросом на страницу (`ShopsService.getShopsByIds`).

### Бренды (допуск)

| Метод | Путь | Роль | Примечание |
|---|---|---|---|
| `GET` | `/api/admin/shops?status=` | `ADMIN`, `MODERATOR` | очередь модерации, по умолчанию `PENDING_REVIEW`; элемент — бренд с заявкой и `owner { userId, email }` |
| `GET` | `/api/admin/shops/:id` | `ADMIN`, `MODERATOR` | бренд, заявка и история решений (`events`); свой бренд — `403 OWN_SHOP_MODERATION` |
| `POST` | `/api/admin/shops/:id/decision` | `ADMIN`, `MODERATOR` | `{ action, internalReason?, publicMessage?, reapplyAfterDays? }`: `APPROVE`, `REQUEST_CHANGES`, `REJECT`, `WAITLIST`, `SUSPEND`, `REINSTATE`, `RECHECK`; недопустимый переход — `412 INVALID_STATUS_TRANSITION`; внутренняя причина обязательна для всех действий, кроме `APPROVE` (`422 MODERATION_REASON_REQUIRED`), публичное сообщение — для `REQUEST_CHANGES`, `REJECT`, `WAITLIST`, `SUSPEND`, `RECHECK` (`422 MODERATION_MESSAGE_REQUIRED`). `APPROVE`/`REQUEST_CHANGES`/`REJECT`/`WAITLIST` в той же транзакции двигают стадию заявки, пишут сообщение куратора в переписку и ставят `decisionAt`; `REJECT` — ещё и `reapplyAfter` (срок `reapplyAfterDays`, по умолчанию 90 дней), `WAITLIST` — `waitlistReason` из публичного сообщения. С этапа 3.2 `APPROVE` создаёт онбординг-чек-лист бренда (идемпотентно), а каждое из четырёх решений заявки ставит письмо `application.decision` в outbox |

### Заявки брендов (этап 3.2)

Очередь куратора (`ADM-02`), рассмотрение с чек-листом (`ADM-03`) и Brand 360 (`ADM-05`).
Доступно `ADMIN` и `MODERATOR`; покупатель или продавец без staff-роли получает `403 ROLE_REQUIRED`.

| Метод | Путь | Примечание |
|---|---|---|
| `GET` | `/api/admin/applications?stage=&risk=&curator=` | очередь заявок: по умолчанию стадии `SUBMITTED` и `IN_REVIEW`, давно ожидающие — первыми; `stage` — любая стадия `ApplicationStage`; `risk` — `HIGH\|LOW`; `curator` — `me`, `none` или id сотрудника. Элемент — `{ application, shop, owner { userId, email }, curator { userId, email } \| null, risk, riskFlags, categories }`; `riskFlags` — `RISK_CATEGORY` (категория из `MODERATION_RISK_CATEGORY_SLUGS`) и `REAPPLY` (у бренда была отклонённая заявка); `categories` — `{ id, name, slug, risky }` |
| `GET` | `/api/admin/applications/reasons` | словарь внутренних причин решения (`ADF-02`): `{ id, code, label, action, isActive }`; `action = null` — причина подходит к любому решению |
| `GET` | `/api/admin/applications/:id` | карточка рассмотрения: `{ application (с перепиской), shop, owner, curator, risk, riskFlags, categories, events, notes }`; неизвестная заявка — `404 APPLICATION_NOT_FOUND` |
| `POST` | `/api/admin/applications/:id/assign` | `{ curatorUserId? }`; без поля заявку берёт в работу сам сотрудник (`SUBMITTED → IN_REVIEW`, действие `TAKE`); повторное назначение стадию не меняет; не-staff — `422 ASSIGNEE_NOT_STAFF`, неизвестный аккаунт — `404 ACCOUNT_NOT_FOUND`, стадия вне `SUBMITTED\|IN_REVIEW` — `412 INVALID_STATUS_TRANSITION`; возвращает карточку рассмотрения |
| `POST` | `/api/admin/applications/:id/decision` | `{ action, reasonCode, internalReason?, publicMessage?, reapplyAfterDays?, checklist }`: `action` — `APPROVE`, `REQUEST_CHANGES`, `REJECT`, `WAITLIST`; `checklist` — 8 критериев (`identity`, `authorship`, `imageRights`, `quality`, `assortment`, `categories`, `fulfillment`, `visualQuality`) со значениями `PASS\|FAIL`; `reasonCode` — код из словаря, обязателен всегда; `publicMessage` обязателен для `REQUEST_CHANGES`, `REJECT`, `WAITLIST`; возвращает карточку рассмотрения |

Правила решения: незаполненный чек-лист — `422 CHECKLIST_INCOMPLETE` (`details.missing` — коды
критериев); `APPROVE` при `FAIL` блокирующего критерия — `422 CHECKLIST_BLOCKED`
(`details.criteria`; `visualQuality` не блокирует); причина не из словаря, неактивна или не
подходит к действию — `422 APPLICATION_REASON_UNKNOWN`; нет причины —
`422 MODERATION_REASON_REQUIRED`; нет публичного сообщения — `422 MODERATION_MESSAGE_REQUIRED`;
свой бренд — `403 OWN_SHOP_MODERATION`. Причина и чек-лист сохраняются в событии истории
(`ShopModerationEvent.reasonCode`, `checklist`), публичное сообщение уходит в переписку и в
письмо `application.decision` (шаблон в `notifications."NotificationTemplate"`).

### Brand 360 (этап 3.2)

| Метод | Путь | Примечание |
|---|---|---|
| `GET` | `/api/admin/brands/:id` | `{ shop, owner, application, onboarding, products, orders, decisions, notes }`: `products` — `{ total, published, draft, archived, hidden }` (через kernel-порт `BrandCatalogPort`), `orders` — `{ total, paid, gmvMinor, lastOrderAt }` (через `BrandOrdersPort`), `onboarding` — чек-лист из 9 шагов (`null`, пока заявка не одобрена), `decisions` — история решений с причиной и чек-листом, `notes` — внутренние заметки staff; неизвестный бренд — `404 SHOP_NOT_FOUND` |
| `POST` | `/api/admin/brands/:id/notes` | `{ body }` (1–2000 после trim) → `201`; внутренняя заметка staff (`ADF-03`), бренду не показывается; пустой текст — `422 VALIDATION_ERROR` |

Финансы, здоровье бренда и команда в Brand 360 появятся вместе с этапами 9, 10.3 и 3.4.

### Товары

| Метод | Путь | Роль | Примечание |
|---|---|---|---|
| `GET` | `/api/admin/products?shopId=&q=&hidden=` | `ADMIN`, `MODERATOR` | товары брендов: фильтр по бренду, подстрока названия/адреса, `hidden=true\|false`; элемент — `{ product, shop }` |
| `GET` | `/api/admin/products/:id` | `ADMIN`, `MODERATOR` | карточка для решения `{ product, shop, events }`; свой бренд — `403 OWN_SHOP_MODERATION` |
| `POST` | `/api/admin/products/:id/hide` | `ADMIN`, `MODERATOR` | `{ internalReason, publicMessage }`; оба обязательны (`422 MODERATION_REASON_REQUIRED`, `422 MODERATION_MESSAGE_REQUIRED`) |
| `POST` | `/api/admin/products/:id/restore` | `ADMIN`, `MODERATOR` | `{ internalReason, publicMessage? }`; возвращает товар на витрину |

### Очередь ручной модерации (этап 2.3)

| Метод | Путь | Роль | Примечание |
|---|---|---|---|
| `GET` | `/api/admin/moderation/products?state=&risk=&age=&shopId=` | `ADMIN`, `MODERATOR` | очередь: элементы `{ product, shop, risk }`, сортировка — риск (`HIGH` → `NEW_SHOP` → `LOW`), внутри группы от старых к новым; `age` — товары старше N дней; по умолчанию `PENDING` и `IN_REVIEW` |
| `GET` | `/api/admin/moderation/products/reasons` | `ADMIN`, `MODERATOR` | словарь причин: `{ code, label, field }` |
| `POST` | `/api/admin/moderation/products/:id/take` | `ADMIN`, `MODERATOR` | `PENDING → IN_REVIEW`, ставит срок решения (`reviewDeadlineAt`) |
| `POST` | `/api/admin/moderation/products/:id/approve` | `ADMIN`, `MODERATOR` | `PENDING/IN_REVIEW → AUTO_REVIEW`; публикация остаётся за брендом |
| `POST` | `/api/admin/moderation/products/:id/request-changes` | `ADMIN`, `MODERATOR` | `→ CHANGES_REQUESTED`; причина обязательна (`422 MODERATION_REASON_REQUIRED`), письмо бренду |
| `POST` | `/api/admin/moderation/products/:id/hide` | `ADMIN`, `MODERATOR` | скрывает товар (`moderationHiddenAt`, `moderationNote`), из очереди — в `CHANGES_REQUESTED`; письмо бренду |
| `POST` | `/api/admin/moderation/products/:id/escalate` | `ADMIN`, `MODERATOR` | эскалация в T&S: событие без смены состояния и публикации |

Тело решения: `{ decisionCode?, fieldReasons?, internalReason?, publicMessage? }`. `decisionCode` и
`fieldReasons` (`{ images: ['LOW_QUALITY_PHOTO'], description: ['MISLEADING'] }`) проверяются по
словарю `catalog."ModerationReason"`: неизвестный код — `422 MODERATION_REASON_UNKNOWN`;
недопустимый переход состояния — `412 INVALID_STATUS_TRANSITION`. Каждое решение пишет
`ProductModerationEvent` с `decisionCode`, `fieldReasons`, `scope = 'PRODUCT'`,
`policyVersion = 'v1'` и возвращает карточку `{ product, shop, events }`.

### Категории

| Метод | Путь | Роль | Примечание |
|---|---|---|---|
| `GET` | `/api/admin/categories` | `ADMIN` | дерево со счётчиком товаров: элемент — `{ id, parentId, slug, name, path, depth, position, productCount, children }`; `productCount` — все товары категории (любой статус) |
| `POST` | `/api/admin/categories` | `ADMIN` | `{ name, slug?, parentId?, position?, isActive?, seoTitle?, seoDescription?, heroText? }` → `201`; без `slug` он строится из `name` (транслит, 3–120, при занятости суффикс `-2`, `-3`…); явный занятый `slug` — `409 SLUG_TAKEN`; неизвестный родитель — `404 CATEGORY_NOT_FOUND`; `position` по умолчанию — в конец соседей |
| `PATCH` | `/api/admin/categories/:id` | `ADMIN` | `{ name?, parentId?, position?, isActive?, seoTitle?, seoDescription?, heroText? }`, хотя бы одно поле; `slug` не меняется; `parentId: null` — перенос в корень; перенос в себя или потомка — `409 CATEGORY_CYCLE`; `path` и `depth` всего поддерева пересчитываются одной транзакцией |
| `DELETE` | `/api/admin/categories/:id` | `ADMIN` | `204`; только пустая категория (нет товаров и подкатегорий), иначе `409 CATEGORY_NOT_EMPTY`; неизвестная — `404 CATEGORY_NOT_FOUND` |

После создания, переименования и переноса `catalog` обновляет снимок категорий
(`search.SearchCategory`) и `ProductSearchDoc` товаров категории и её поддерева
(`categoryPath`, `categoryTitle`); после удаления категория убирается из `SearchCategory`.
Ошибки проекции не отменяют CRUD — проекцию восстанавливает `npm run search:rebuild`.
`isActive: false` скрывает раздел и его поддерево из публичных `GET /api/categories` и
`GET /api/taxonomy`; в админ-дереве категория остаётся. Тексты `seoTitle`, `seoDescription`,
`heroText` — для страницы категории (`PUB-03`, отображение — этап 4.1).

### Атрибуты

Словарь характеристик (этап 1.2 программы, `ADM-29`, только `ADMIN`).

| Метод | Путь | Примечание |
|---|---|---|
| `GET` | `/api/admin/attributes?categoryId=` | все определения (включая неактивные) с опциями; `usageCount` — число товаров со значением (у определения и у каждой опции) |
| `POST` | `/api/admin/attributes` | `{ categoryId, code, name, type, help?, unit?, isRequired?, isFilterable?, includeDescendants?, position?, isActive?, options?: [{ value, slug?, synonyms?, position? }] }` → `201` |
| `PATCH` | `/api/admin/attributes/:id` | `{ name?, help?, unit?, isRequired?, isFilterable?, includeDescendants?, position?, isActive? }`; `code`, `type`, `categoryId` не меняются |
| `DELETE` | `/api/admin/attributes/:id` | `204`; есть значения товаров — `409 ATTRIBUTE_IN_USE` (`details.usageCount`) |
| `POST` | `/api/admin/attributes/:id/options` | `{ value, slug?, synonyms?, position?, isActive? }` → `201` |
| `PATCH` | `/api/admin/attributes/:id/options/:optionId` | `{ value?, synonyms?, position?, isActive? }`; `slug` не меняется |
| `DELETE` | `/api/admin/attributes/:id/options/:optionId` | `204`; опция используется — `409 ATTRIBUTE_IN_USE` |

Правила: `code` — латиница/цифры/`-`/`_`, 2–41 символ, уникален в категории
(`409 ATTRIBUTE_CODE_TAKEN`); `unit` обязателен ровно для `NUMBER`/`DIMENSIONS`; опции — только у
`SELECT`/`MULTISELECT` (иначе `422 ATTRIBUTE_DEFINITION_INVALID`). Slug опции строится транслитом
из `value` (`Хлопок` → `hlopok`, при занятости `-2`, `-3`…), явный занятый — `409 SLUG_TAKEN`;
синонимы хранятся в нижнем регистре. Неизвестное определение/опция — `404
ATTRIBUTE_DEFINITION_NOT_FOUND` / `ATTRIBUTE_OPTION_NOT_FOUND`.

## Checkout и заказы

### Checkout-сессия, доставка по брендам, налоги (этап 6.2)

Черновик оформления живёт `CHECKOUT_SESSION_TTL_MINUTES` (60 минут), одна открытая сессия на
покупателя. Шаги `COM-02…COM-05`: контакт → доставка → оплата → проверка.

| Метод | Путь | Примечание |
|---|---|---|
| `POST` | `/api/checkout/session` | открыть или продолжить сессию, `200` |
| `PATCH` | `/api/checkout/session/contact` | `{ contactName, contactPhone, notes? }` |
| `PATCH` | `/api/checkout/session/shipping` | `{ address?, delivery: [{ shopId, methodId, address? }] }` |
| `PATCH` | `/api/checkout/session/payment` | `{ paymentMethod, consents: { offer, privacy } }` |
| `GET` | `/api/checkout/session/review` | сводка: группы, доставка, налог, блокеры, резерв |
| `POST` | `/api/checkout/session/reserve` | резерв остатка на время оплаты (этап 6.3) |
| `DELETE` | `/api/checkout/session` | закрыть сессию и снять резервы, `204` |

`CheckoutSessionView`: `id`, `status`, `step`, `expiresAt`, `contact`, `address`, `paymentMethod`,
`consents`, `groups[]` (бренд, продавец, позиции, `deliveryOptions[]`, `selectedMethodId`,
`deliveryAvailable`, `deliveryError`, `shippingCostMinor`, `minOrderMinor`,
`minOrderShortfallMinor`, `leadTimeDays`, `reservation`), `totals` (`itemsMinor`, `shippingMinor`,
`taxMinor`, `totalMinor`), `tax` (`code`, `rateBps`, `isIncluded`, `taxMinor`, `note`), `blockers[]`
и `canSubmit`.

Доставка считается по профилю бренда (`logistics.ShippingProfile`/`ShippingMethod`): тарифы
`FIX`, `PER_ITEM`, `WEIGHT`, `FREE_FROM`, порог бесплатной доставки, зоны РФ (упрощённый
справочник `ST-16`). Бренд без профиля получает методы `legacy:<shopId>:shipping` и
`legacy:<shopId>:pickup` по старой цене `Shop.shippingPriceMinor`. Налог — по `logistics.TaxRule`
со ставкой `TAX_RATE_BPS` (`D-01`, заглушка `ST-04`): при `PAYMENT_LEGAL_MODEL=brand` НДС включён
в цену, при `operator` — начисляется при оформлении.

Профиль доставки бренда: `GET /api/studio/shipping` (`SELLER`, право `ORDERS:READ`) и
`PUT /api/studio/shipping` (`ORDERS:FULL`) — `{ handlingDays, freeFromMinor?, minOrderMinor?,
methods: [{ code, name, kind, tariffKind, tariffMinor, freeFromMinor?, minDays, maxDays, zones[],
isActive }] }`.

Ошибки сессии: `404 CHECKOUT_SESSION_NOT_FOUND`, `409 CHECKOUT_SESSION_CLOSED`,
`409 CHECKOUT_SESSION_EXPIRED`, `422 DELIVERY_NOT_AVAILABLE` (регион вне зоны),
`422 DELIVERY_ADDRESS_REQUIRED`, `422 DELIVERY_METHOD_NOT_FOUND`, `422 DELIVERY_SHOP_MISMATCH`,
`422 CONSENT_REQUIRED`, `422 TAX_MODEL_UNAVAILABLE`, `422 CONTACT_REQUIRED`.
Блокеры `MIN_ORDER_NOT_REACHED` (мягкая проверка `P2`) и `DELIVERY_NOT_AVAILABLE` показываются в
`blockers[]` и снимаются удалением группы из корзины (`E-03`).

`POST /api/checkout` принимает `{ sessionId }` — контакт, доставка и согласия берутся из сессии;
старый контракт с `contactName`/`contactPhone`/`delivery` сохранён. Резервы сессии передаются
заказам в одной транзакции, сессия закрывается как `COMPLETED`.

### Резервы и гонки (этап 6.3)

`POST /api/checkout/session/reserve` бронирует позиции корзины на `PAYMENT_TTL_MINUTES` (15 минут):
мягкий резерв `SOFT`, для единственного экземпляра (`ONE_OF_A_KIND`) — эксклюзивный `EXCLUSIVE`
(частичный уникальный индекс «не более одной активной эксклюзивной брони на вариант»).
Второй покупатель получает `409 ITEM_RESERVED_BY_OTHER`; статус резерва виден в
`groups[].reservation` (`NONE|ACTIVE|EXPIRED`, `expiresAt`, `conflicts[]`).
Истёкшие сессии закрывает воркер `ReservationSweeper` (флаг `PAYMENT_EXPIRY_WORKER_ENABLED`):
сессия становится `EXPIRED`, резервы — `RELEASED`, `reservedQty` возвращается.

`POST /api/checkout` требует заголовок `Idempotency-Key`.

### Платёжный провайдер: 3DS, вебхуки, split, аннулирование (этап 6.4)

Порт `PaymentProvider` (`orders/domain/ports/payment-provider.port.ts`): `createIntent`, `capture`,
`cancel`, `refund`, `verifyWebhook`; реализация — `FakePaymentProvider` (`ST-02`), реальный адаптер
подключается после `D-09`. Статусы платежа расширены: `AUTHORIZED`, `CAPTURED`,
`PARTIALLY_REFUNDED`, `REFUNDED` (к прежним `CREATED`, `REQUIRES_ACTION`, `SUCCEEDED`, `FAILED`,
`CANCELLED`). `SUCCEEDED` остаётся статусом fake-режима `auto`.

| Метод | Путь | Доступ | Примечание |
|---|---|---|---|
| `POST` | `/api/payments/webhook` | подпись провайдера | `200 { received, processed, duplicate }` |
| `GET` | `/api/payments/:id/status` | покупатель заказа или владелец бренда | статус платежа и доли по заказам |

Вебхук: заголовок `X-Payment-Signature` — hex HMAC-SHA256 сырого тела запроса с секретом
`PAYMENT_WEBHOOK_SECRET`; неверная или отсутствующая подпись — `401 WEBHOOK_SIGNATURE_INVALID`.
Тело события: `{ id, type, paymentId?, orderId? }`, типы — `payment.authorized`,
`payment.captured`, `payment.failed`, `payment.cancelled`, `payment.refunded`. Идемпотентность —
уникальный `payments.PaymentEvent.providerEventId`: повторная доставка возвращает
`{ received: true, processed: false, duplicate: true }` и ничего не меняет.

Применение события: статус платежа и доля заказа (`payments.PaymentSplit`) меняются вместе;
`payment.captured` переводит заказ `PENDING_PAYMENT → PAID` (остаток списывается),
`payment.failed`/`payment.cancelled` — `PENDING_PAYMENT → CANCELLED` (резерв возвращается,
`COM-07`). Аннулирование частичное: у мультибрендового checkout отменяется только заказ своего
бренда, остальные не затрагиваются.

`PaymentSplit` — доля платежа по заказу бренда (`amountMinor = platformFeeMinor +
sellerPayoutMinor`, CHECK в БД), `captureMode`: `ON_ACCEPT` — списание при принятии заказа
брендом (этап 7.1), `IMMEDIATE` — сразу (`MADE_TO_ORDER`/`PREORDER`, `D-08`). Сейчас платёж
создаётся на заказ (одна доля), при переходе на единый intent checkout долей станет N.
`payments.PayoutAccount` — реквизиты выплат бренда (база выплат §5.12, выплаты — этап 9.3).

`GET /api/payments/:id/status` → `{ paymentId, orderId, provider, status, amountMinor,
platformFeeMinor, sellerPayoutMinor, confirmationUrl, paidAt, splits[] }`; чужой платёж —
`404 ORDER_NOT_FOUND`.

### Гостевой checkout и magic-link (этап 6.5)

`POST /api/checkout` доступен без входа (`CRT-06`): корзина берётся по cookie `guest_cart`,
`buyerEmail` обязателен (`422 EMAIL_REQUIRED`), заказ создаётся с `buyerUserId = null` и
`buyerEmailSnapshot`. После оформления на email уходит письмо `order.track_link` со ссылкой
`/track/{token}` (срок — `GUEST_ORDER_LINK_TTL_DAYS`, по умолчанию 14 дней).

| Метод | Путь | Доступ | Примечание |
|---|---|---|---|
| `POST` | `/api/track/orders` | без входа | `{ email, orderNumber }` → письмо со ссылкой, `200 { sent, expiresAt }` |
| `GET` | `/api/track/orders/:token` | по ссылке | заказы группы, таймлайн, трекинг, доступные действия |
| `POST` | `/api/orders/:id/guest-actions` | по ссылке | `{ token, action: 'cancel' \| 'problem', reason? }` |
| `POST` | `/api/auth/claim-orders` | вход | `{ token }` → привязка гостевых заказов к аккаунту |

В БД хранится только SHA-256 хеш токена (`orders.GuestOrderAccess`). Ошибки: `404
ORDER_NOT_FOUND` (номер и email не совпали — ответ одинаков для чужого email и номера),
`404 TRACK_LINK_NOT_FOUND`, `410 LINK_EXPIRED`, `410 LINK_REVOKED`, `403
TRACK_LINK_EMAIL_MISMATCH` (ссылка выдана на другой email).

`GET /api/track/orders/:token` → `{ email, expiresAt, orders[] }`, где заказ — `id`, `number`,
`status`, `shopId`, `shopName`, `itemsTotalMinor`, `shippingCostMinor`, `totalMinor`, `createdAt`,
`paidAt`, `shippedAt`, `completedAt`, `cancelledAt`, `cancelReason`, `isPickup`,
`shippingMethodName`, `carrierName`, `trackingNumber`, `items[]`, `timeline[]` и `actions`
(`canCancel` — только `PENDING_PAYMENT`, `canReportProblem` — кроме `CANCELLED`/`REFUNDED`).

Гостевые действия: `cancel` отменяет неоплаченный заказ и аннулирует платёж без возврата
(`ORD-03`); `problem` пишет запись в историю заказа (`meta.kind = GUEST_PROBLEM`) — тикеты
поддержки появятся в этапе 12.1. `POST /api/auth/claim-orders` требует magic-link, выданный на
тот же email (подтверждения email в продукте ещё нет — `ACCF-02`, этап 13.1): заказы получают
`buyerUserId`, ссылка отзывается (`410 LINK_REVOKED`).

```json
{
  "contactName": "Иван Петров",
  "contactPhone": "+7 900 000-00-00",
  "delivery": [
    { "shopId": "…", "method": "pickup" },
    { "shopId": "…", "method": "shipping", "address": "Город, улица, дом" }
  ],
  "notes": "Пожелания"
}
```

Ответ `201`:

```json
{
  "checkoutId": "…",
  "status": "COMPLETED",
  "totalMinor": 123400,
  "orders": [
    { "id": "…", "number": "HM-2026-000001", "status": "PAID", "paymentStatus": "SUCCEEDED" }
  ]
}
```

Один checkout создаёт один заказ на мастерскую. Позиции и цены перечитываются из каталога:
`409 PRICE_CHANGED`, `409 OUT_OF_STOCK`, `409 CART_ITEM_UNAVAILABLE` блокируют оформление.
Изменение цены, не подтверждённое в корзине (`POST /api/cart/confirm-prices`, этап 6.1), тоже
даёт `409 PRICE_CHANGED` (`E-04`).
Отпуск `HIDE_BUY` (этап 3.6) — `409 SHOP_ON_VACATION`, запрошенное закрытие бренда — `409 SHOP_CLOSING`
(обе ошибки приходят и из корзины при добавлении товара).
Единственный экземпляр (`ONE_OF_A_KIND`) принимается только в количестве 1: и корзина, и checkout
отвечают `422 INVALID_QTY` (этап 2.1).
Повтор с тем же `Idempotency-Key` и телом возвращает сохранённый ответ, другое тело —
`409 IDEMPOTENCY_KEY_REUSED`. Пока у покупателя есть `PENDING_PAYMENT`-заказ с тем же
вариантом, новый checkout (даже с новым ключом) возвращает `409 UNPAID_ORDER_EXISTS` с
`details: { orderId, number }` — после отмены или оплаты повтор проходит.

| Метод | Путь | Доступ |
|---|---|---|
| `GET` | `/api/orders` | свои заказы |
| `GET` | `/api/orders/:id` | покупатель или владелец мастерской |
| `POST` | `/api/orders/:id/pay` | покупатель, только `PAYMENT_FAKE_MODE=manual`, `Idempotency-Key` |
| `POST` | `/api/orders/:id/complete` | покупатель, только `SHIPPED` |
| `POST` | `/api/orders/:id/cancel` | покупатель до оплаты, продавец после оплаты |
| `GET` | `/api/seller/orders` | `SELLER`, только своя мастерская |
| `GET` | `/api/seller/orders/:id` | `SELLER`, только свой заказ |
| `POST` | `/api/seller/orders/:id/ship` | `SELLER`, `PAID`; доставка требует трек |
| `POST` | `/api/seller/orders/:id/cancel` | `SELLER`, `PAID`; возвращает остаток |

Статусы: `PENDING_PAYMENT → PAID → SHIPPED → COMPLETED`; отмена — из `PENDING_PAYMENT`
(покупатель/таймер) и `PAID` (продавец). Резерв остатка и окно оплаты — 15 минут
(`PAYMENT_TTL_MINUTES`): неоплаченный заказ отменяется таймером, остаток возвращается в продажу.
`PAYMENT_PROVIDER=fake`: `auto` подтверждает
сразу, `manual` ждёт `/pay/sbp/:orderId` (`PAYMENT_FAKE_UI=sbp`) или `/dev/pay/:orderId`
(`PAYMENT_FAKE_UI=dev`). В БД провайдер всегда `fake`.

## Медиа (нужен вход; референс визуального поиска — и гостю)

Двухфазная загрузка, файл не идёт через API:

1. `POST /api/media/uploads` `{ contentType, sizeBytes, purpose? }` →
   `{ mediaId, uploadUrl, expiresAt, maxBytes }`; `purpose` — `PRODUCT` (по умолчанию, нужен
   вход) или `SEARCH_REFERENCE` (этап 5.2: приватный референс визуального поиска, доступен
   гостю по cookie `guest_session`);
2. `PUT <uploadUrl>` с файлом и тем же `content-type`;
3. `POST /api/media/:mediaId/complete` →
   `{ id, status: "READY", width, height, urls: { full, card, thumb } }`; у референса
   `SEARCH_REFERENCE` публичных URL нет — ответ `{ id, status, width, height }`;
4. `DELETE /api/media/:mediaId` → `204`. Привязанный к товару файл — `409 MEDIA_IN_USE`:
   сначала уберите его из галереи.

Сервер проверяет реальный формат через `sharp`, перекодирует в webp и удаляет исходник.
Лимиты: 10 МБ, 10 фото на товар, JPEG/PNG/WebP/AVIF. Привязка файлов к товару хранится в
`media.MediaUsage`; `media` не читает `catalog.*`. Производные референсов лежат под
`media/private/*` и публично не раздаются (`GET /api/media/files/*` отдаёт только
`media/public/*`).

Хранилище выбирается `MEDIA_STORAGE=auto|s3|local`: в `auto` — S3, если задан полный набор
`S3_*` и `MEDIA_PUBLIC_BASE_URL`, иначе локальный диск (`MEDIA_LOCAL_DIR`, по умолчанию `.media`
рядом с API). В локальном режиме шаг 2 — `PUT` по ссылке вида
`/api/media/local-upload?key=…&ct=…&exp=…&sig=…` (подпись HMAC, тело — сырые байты, ответ `204`),
а `urls` в шаге 3 указывают на `GET /api/media/files/<key>` (публично, `image/webp`,
`Cache-Control: immutable`). Неверная, просроченная ссылка или другой `content-type` —
`403 MEDIA_UPLOAD_INVALID`; в режиме S3 эти два маршрута отвечают `403`/`404`. Если не настроено
ни S3, ни `APP_PUBLIC_URL` — `503 MEDIA_UNAVAILABLE`. Локальный режим годится для разработки и
одного инстанса, в проде — только S3.

## Реестр кодов ошибок

`VALIDATION_ERROR`, `INVALID_EMAIL`, `INVALID_CURSOR`, `INVALID_QTY`, `EMPTY_RESERVATION`,
`NO_ACTIVE_VARIANTS`, `UNAUTHORIZED`, `INVALID_TOKEN`, `CSRF_TOKEN_INVALID`, `RATE_LIMITED`,
`ROLE_REQUIRED`, `ACCOUNT_BLOCKED`, `CANNOT_REVOKE_OWN_ADMIN`, `CANNOT_BLOCK_SELF`,
`ACCOUNT_DELETED`,
`EMAIL_TAKEN`, `INVALID_CREDENTIALS`,
`SHOP_NOT_FOUND`, `SHOP_NOT_ACTIVE`, `SHOP_ALREADY_EXISTS`, `SLUG_TAKEN`,
`SHOP_SUSPENDED`, `SHOP_ON_VACATION`, `SHOP_CLOSING`, `VACATION_INVALID`,
`CONTRAST_TOO_LOW`, `EXTERNAL_PURCHASE_CALL`, `SPACE_REVISION_NOT_FOUND`,
`APPLICATION_INCOMPLETE`, `APPLICATION_ALREADY_SUBMITTED`, `REAPPLY_TOO_EARLY`,
`APPLICATION_TOKEN_INVALID`, `APPLICATION_NOT_FOUND`,
`PRODUCT_NOT_FOUND`, `PRODUCT_SLUG_TAKEN`, `PRODUCT_GONE`, `PRODUCT_HAS_ORDERS`,
`VARIANT_NOT_FOUND`, `VARIANT_CONFLICT`,
`VARIANT_SKU_TAKEN`, `VARIANT_IMAGE_INVALID`,
`CATEGORY_NOT_FOUND`, `CATEGORY_CYCLE`, `CATEGORY_NOT_EMPTY`,
`ATTRIBUTE_REQUIRED`, `ATTRIBUTE_VALUE_INVALID`, `ATTRIBUTE_DEFINITION_INVALID`,
`ATTRIBUTE_DEFINITION_NOT_FOUND`, `ATTRIBUTE_OPTION_NOT_FOUND`, `ATTRIBUTE_CODE_TAKEN`,
`ATTRIBUTE_IN_USE`,
`PROFILE_NOT_FOUND`, `ACCOUNT_NOT_FOUND`, `ADDRESS_NOT_FOUND`, `ADDRESS_LIMIT`,
`OWN_SHOP_CHECKOUT`, `OWN_SHOP_MODERATION`, `TOO_MANY_IMAGES`,
`CART_ITEM_NOT_FOUND`, `CART_ITEM_UNAVAILABLE`, `CART_EMPTY`, `QTY_EXCEEDS_STOCK`,
`ORDER_NOT_FOUND`, `OUT_OF_STOCK`, `MTO_WITH_ACTIVE_RESERVATIONS`, `STOCK_BELOW_RESERVED`,
`PRICE_CHANGED`, `IDEMPOTENCY_KEY_REQUIRED`,
`IDEMPOTENCY_IN_PROGRESS`, `IDEMPOTENCY_KEY_REUSED`, `UNPAID_ORDER_EXISTS`,
`PICKUP_UNAVAILABLE`, `DELIVERY_ADDRESS_REQUIRED`, `DELIVERY_REQUIRED`,
`DELIVERY_SHOP_MISMATCH`, `DUPLICATE_DELIVERY`, `TRACKING_REQUIRED`,
`PAYMENT_NOT_FOUND`, `PAYMENT_NOT_REQUIRED`, `CHECKOUT_PAYMENT_FAILED`,
`INVALID_STATUS_TRANSITION`, `INVALID_PAYMENT_STATUS`,
`WEBHOOK_SIGNATURE_INVALID`, `EMAIL_REQUIRED`, `TRACK_LINK_NOT_FOUND`, `LINK_EXPIRED`,
`LINK_REVOKED`, `TRACK_LINK_EMAIL_MISMATCH`,
`MODERATION_REASON_REQUIRED`, `MODERATION_MESSAGE_REQUIRED`, `MODERATION_REASON_UNKNOWN`,
`MODERATION_REQUIRED`, `QUALITY_CHANGES_REQUIRED`,
`CHECKLIST_INCOMPLETE`, `CHECKLIST_BLOCKED`, `APPLICATION_REASON_UNKNOWN`, `ASSIGNEE_NOT_STAFF`,
`ONBOARDING_INCOMPLETE`, `ONBOARDING_NOT_STARTED`, `AGREEMENT_VERSION_NOT_FOUND`,
`VERIFICATION_NOT_STARTED`, `VERIFICATION_NOT_REQUIRED`,
`INVITATION_INVALID`, `INVITATION_EXPIRED`, `INVITATION_ALREADY_USED`, `INVITATION_NOT_FOUND`,
`INVITATION_EMAIL_MISMATCH`, `CANNOT_REMOVE_OWNER`, `TEAM_LIMIT_REACHED`, `TEAM_MEMBER_EXISTS`,
`TEAM_MEMBER_NOT_FOUND`,
`MFA_REQUIRED`, `MFA_CODE_INVALID`, `MFA_CHALLENGE_INVALID`, `MFA_ALREADY_ENABLED`,
`MFA_NOT_STARTED`, `MFA_NOT_ENABLED`, `MFA_DISABLE_FORBIDDEN`,
`COLLECTION_NOT_FOUND`, `COLLECTION_SLUG_TAKEN`, `COLLECTION_ITEMS_LIMIT`,
`COLLECTION_PRODUCT_UNAVAILABLE`,
`SELECTION_NOT_FOUND`, `SELECTION_ALREADY_ACTIVE`, `SELECTION_TARGET_UNAVAILABLE`,
`SLOT_SOURCE_INVALID`, `SLOT_TARGET_UNAVAILABLE`, `STOREFRONT_PLACE_NOT_FOUND`,
`USER_COLLECTION_NOT_FOUND`, `USER_COLLECTION_LIMIT`, `USER_COLLECTION_ITEMS_LIMIT`,
`PURCHASE_REQUIRED`, `REVIEW_NOT_FOUND`,
`MEDIA_NOT_FOUND`, `MEDIA_IN_USE`, `MEDIA_UNAVAILABLE`, `MEDIA_TOO_LARGE`,
`MEDIA_INVALID_IMAGE`, `MEDIA_UPLOAD_MISSING`, `MEDIA_UPLOAD_INVALID`, `MEDIA_NOT_READY`,
`IMAGE_REJECTED`, `IMAGE_REFERENCE_NOT_FOUND`, `AI_HISTORY_NOT_FOUND`,
`MAINTENANCE_ACTIVE`, `FLAG_NOT_FOUND`,
`TRANSACTIONAL_TYPE_LOCKED`, `MARKETING_CONSENT_REQUIRED`,
`EMBEDDING_DIMENSIONS_MISMATCH`, `INTERNAL_ERROR`.

Пояснения к отдельным кодам:

- `409 QTY_EXCEEDS_STOCK` (этап 6.1) — количество в корзине больше остатка (`details`: `variantId`,
  `availableQty`, `requestedQty`); `410 PRODUCT_GONE` из корзины — товар скрыт, снят или в архиве;
  `409 PRICE_CHANGED` на checkout — цена изменилась и не подтверждена в корзине (`E-04`);
- `410 PRODUCT_GONE` — товар есть, но недоступен: черновик, скрыт брендом или модератором, в
  архиве (`details`: `productId`, `reason`, `archiveUrl?`, `shop`); `409 PRODUCT_HAS_ORDERS` —
  удаление черновика, у которого есть заказы (этап 2.5);
- `VARIANT_CONFLICT` — два статуса: `409` — fallback БД при дубле названия варианта или втором
  варианте по умолчанию; `422` — дубль комбинации осей, разный набор осей у вариантов или одно
  фото у двух вариантов (этап 2.4). `409 VARIANT_SKU_TAKEN` — SKU уже занят в бренде;
  `422 VARIANT_IMAGE_INVALID` — фото варианта не из галереи товара;
- `CATEGORY_NOT_FOUND` бывает `404` в фильтре листинга, в теле создания товара и в админке
  категорий; `409 CATEGORY_CYCLE` — перенос категории в себя или своего потомка;
  `409 CATEGORY_NOT_EMPTY` — удаление категории с товарами или подкатегориями;
- `422 ATTRIBUTE_REQUIRED` — публикация без обязательных характеристик (`details.missing` — коды);
  `422 ATTRIBUTE_VALUE_INVALID` — форма значения или опция не из справочника (`details.code`,
  при смене категории ещё `reason: CATEGORY_CHANGED`); `422 ATTRIBUTE_DEFINITION_NOT_FOUND` —
  неизвестный код в `attributes` товара (`details.code`), `404` — неизвестное определение в
  админке; `422 ATTRIBUTE_DEFINITION_INVALID` — форма определения (единица измерения, справочник);
  `409 ATTRIBUTE_CODE_TAKEN` — код уже занят в категории; `409 ATTRIBUTE_IN_USE` — удаление
  используемых определения или опции (`details.usageCount`); `404 ATTRIBUTE_OPTION_NOT_FOUND` —
  неизвестное значение справочника;
- `422 VALIDATION_ERROR` на `GET /api/products` с `attr[...]`: `details.attributes` — список
  `{ code, reason }` (`UNKNOWN`, `NOT_FILTERABLE`, `UNSUPPORTED_TYPE`, `VALUE_INVALID`, `EMPTY`,
  `TOO_MANY_VALUES`, `TOO_MANY_FILTERS`);
- `CHECKOUT_PAYMENT_FAILED` сохранён в `IdempotencyRecord`: повтор с тем же ключом вернёт
  ошибку, а не создаст второй checkout;
- `403 PURCHASE_REQUIRED` — отзыв без полученного (`COMPLETED`) заказа с этим товаром;
  `404 REVIEW_NOT_FOUND` — модерация неизвестного отзыва;
- `404 ADDRESS_NOT_FOUND` — чужой или несуществующий адрес (`PATCH` и `DELETE` отвечают
  одинаково); `409 ADDRESS_LIMIT` — одиннадцатый адрес в адресной книге (`details.limit = 10`);
- `404 USER_COLLECTION_NOT_FOUND` — чужая или несуществующая персональная подборка;
  `409 USER_COLLECTION_LIMIT` — 31-я подборка (`details.limit = 30`);
  `409 USER_COLLECTION_ITEMS_LIMIT` — добавление товара в полную подборку (`details.limit = 100`);
- `404 REVIEW_NOT_FOUND` — чужой или несуществующий отзыв в кабинете бренда (ответ на отзыв
  другой мастерской неотличим от отсутствующего); `404 SHOP_NOT_FOUND` — у продавца нет
  мастерской;
- `409 ONBOARDING_INCOMPLETE` — go-live без принятого договора или пройденной верификации
  (`details.missing` — незакрытые обязательные шаги, `details.openSteps` — все незакрытые);
  `404 ONBOARDING_NOT_STARTED` — бренд ещё не одобрен; `404 AGREEMENT_VERSION_NOT_FOUND` —
  неизвестная или неактивная версия договора; `404 VERIFICATION_NOT_STARTED` — `refresh` до
  старта проверки; `409 VERIFICATION_NOT_REQUIRED` — `action` в auto-режиме заглушки KYC;
- `403 ROLE_REQUIRED` в кабинете бренда (этап 3.4) — роль команды не даёт права на действие
  (`details.action`, `details.role`, `details.required`); `404 SHOP_NOT_FOUND` — у аккаунта
  нет бренда (не владелец и не участник); `409 CANNOT_REMOVE_OWNER` — удаление или смена роли
  владельца; `409 TEAM_LIMIT_REACHED` — лимит P0 (владелец + два участника, ожидающие
  приглашения считаются); `409 TEAM_MEMBER_EXISTS` — email уже в команде; `404
  TEAM_MEMBER_NOT_FOUND` — участника нет; `404 INVITATION_INVALID` — неизвестный токен
  приглашения; `410 INVITATION_EXPIRED` — срок 7 дней вышел; `409 INVITATION_ALREADY_USED` —
  приглашение уже принято, отклонено или отозвано (`details.status`); `404
  INVITATION_NOT_FOUND` — чужое или несуществующее приглашение; `403
  INVITATION_EMAIL_MISMATCH` — приглашение выдано на другой email;
- `403 MFA_REQUIRED` (этап 3.5) — роль аккаунта в `MFA_ENFORCED_ROLES`, а 2FA не включена
  (`details.roles` — какие роли требуют проверку); `401 MFA_CODE_INVALID` — неверный код
  приложения или резервный код (в том числе уже использованный); `401 MFA_CHALLENGE_INVALID` —
  токен подтверждения истёк, подменён или не тот; `409 MFA_ALREADY_ENABLED` — `setup`/`verify`
  при включённой 2FA; `409 MFA_NOT_STARTED` — `verify` до `setup`; `409 MFA_NOT_ENABLED` —
  `disable` без включённой 2FA; `409 MFA_DISABLE_FORBIDDEN` — отключение проверки, обязательной
  для роли;
- `410 SHOP_SUSPENDED` (этап 3.6) — бренд приостановлен: витрина и карточка товара отдают
  публичное состояние `SYS-10` (`details`: `shopId`, `slug`, `name`); `409 SHOP_ON_VACATION` —
  покупка в активном отпуске `HIDE_BUY` (`details`: `shopId`, `vacationFrom`, `vacationTo`,
  `message`); `409 SHOP_CLOSING` — бренд запросил закрытие и не принимает новые заказы;
  `422 VACATION_INVALID` — некорректное окно отпуска (даты, режим, длина сообщения);
- `422 CONTRAST_TOO_LOW` (этап 4.4) — контраст текста обложки ниже 4.5:1 (`details`: `ratio`,
  `required`); не блокер: с `acceptContrastWarning: true` контент сохраняется, предупреждение
  остаётся в `warnings`; `422 EXTERNAL_PURCHASE_CALL` — призыв покупать вне ARTIMA в блоке
  Brand Space (`details`: `blockType`, `phrase`); `404 SPACE_REVISION_NOT_FOUND` — правка не
  найдена у бренда; `412 INVALID_STATUS_TRANSITION` — правка уже рассмотрена;
- `409 SELECTION_ALREADY_ACTIVE` (этап 4.5) — у объекта уже есть активная метка «Выбор
  редакции» (`details`: `selectionId`, `expiresAt`); `404 SELECTION_NOT_FOUND` — метки нет;
  `422 SELECTION_TARGET_UNAVAILABLE` — метка на скрытый товар или бренд (`details`:
  `targetType`, `targetId`);
- `422 SLOT_SOURCE_INVALID` (этап 4.6) — источник слота витрины недопустим (`details`:
  `source`): слоты «продвижение» не создаются (`D-14`), `AUTO` — вычисляемый фолбэк;
  `422 SLOT_TARGET_UNAVAILABLE` — объект слота недоступен (`details`: `targetType`,
  `targetId`); `404 STOREFRONT_PLACE_NOT_FOUND` — место витрины не `home` и не `category`;
- `422 IMAGE_REJECTED` (этап 5.2) — фото не подошло для визуального поиска: битый файл,
  меньше 64 px по стороне или пропорции больше 8:1 (`details.reason`: `TOO_SMALL`,
  `ASPECT_RATIO`, `UNSUPPORTED_FORMAT`); сообщение нейтральное, причина не раскрывается;
  `404 IMAGE_REFERENCE_NOT_FOUND` — чужой, истёкший или несуществующий референс;
- `404 AI_HISTORY_NOT_FOUND` (этап 5.4) — элемент истории AI не найден у пользователя
  (чужой запрос или референс неотличим от несуществующего);
- `409 EMAIL_TAKEN` — занятый email при регистрации; `401 INVALID_CREDENTIALS` — неверная
  пара email/пароль; `403 OWN_SHOP_CHECKOUT` — попытка купить у своей мастерской;
  `422 TOO_MANY_IMAGES` — больше 10 фото; `404 PAYMENT_NOT_FOUND` — платёж не найден;
  `403 OWN_SHOP_MODERATION` — попытка модерировать собственный бренд (заявку или товар);
  `409 CANNOT_REVOKE_OWN_ADMIN` — администратор снимает роль `ADMIN` с самого себя;
  `409 CANNOT_BLOCK_SELF` — попытка заблокировать собственный аккаунт;
  `409 ACCOUNT_DELETED` — смена статуса soft-deleted аккаунта (`DELETED` не реактивируется).

## Корзина (гость по cookie `guest_cart` или вход)

| Метод | Путь | Примечание |
|---|---|---|
| `GET` | `/api/cart` | `CartView`; пустая корзина — `200`, не `404`; гостю без cookie — пустой ответ |
| `POST` | `/api/cart/items` | `{ variantId, qty }`, увеличивает существующую позицию; гостю выдаёт cookie `guest_cart` |
| `PATCH` | `/api/cart/items/:itemId` | `{ qty }` — точное количество |
| `DELETE` | `/api/cart/items/:itemId` | удалить позицию |
| `DELETE` | `/api/cart` | очистить, `204` |
| `POST` | `/api/cart/merge` | нужен вход: слияние гостевой корзины (`CRT-05`), cookie снимается |
| `POST` | `/api/cart/confirm-prices` | `{ itemIds? }` — подтверждение новых цен (`E-04`), без `itemIds` — все позиции |

`CartView` (этап 6.1): `currency`, `items[]`, `groups[]` (по брендам: подитог, доставка,
самовывоз, максимальный срок, `isAvailable`, `unavailableReason`), `itemsTotalMinor`,
`hasUnavailable`, `ordersCount`, `ordersWarning` (`CRT-07`, `null` при одном бренде), `changes[]`
(`PRICE_CHANGED`, `PRODUCT_GONE`, `UNAVAILABLE`, `SHOP_ON_VACATION`, `SHOP_CLOSING`,
`SHOP_SUSPENDED`), `requiresPriceConfirmation`.

Позиция несёт `priceMinorAdded` (цена в момент добавления), `priceMinorSnapshot` (текущая),
`priceMinorCurrent`, `priceChanged` и `change`. Валидация (`CRT-03`) идёт на каждом
`GET /api/cart`: снимок цены обновляется по каталогу, старая цена остаётся в `priceMinorAdded`.
Пока покупатель не подтвердит новую цену (`POST /api/cart/confirm-prices`), checkout отвечает
`409 PRICE_CHANGED` (`E-04`).

Гостевая корзина живёт в cookie `guest_cart` (`httpOnly`, `SameSite=Lax`, срок
`GUEST_SESSION_TTL_DAYS`), в БД — только SHA-256 хеш токена (`cart.GuestCart`). После входа
клиент вызывает `POST /api/cart/merge`: дубли суммируются в пределах остатка
(`min(10, остаток, 1 для ONE_OF_A_KIND)`), недоступные позиции не переносятся, гостевая
корзина удаляется.

Корзина не резервирует остатки: бронь появляется только на checkout и живёт 15 минут.
Позиция остаётся в корзине с `isAvailable: false` и `hasUnavailable: true`, если товар скрыли,
сняли с публикации, купили или зарезервировали другие; checkout такую позицию отклонит
(`409 CART_ITEM_UNAVAILABLE`). Если чужой заказ не оплачен за 15 минут, резерв снимается и
позиция снова становится доступной. Снимки названия/цены/обложки — для рендера.

Ошибки корзины: `404 CART_ITEM_NOT_FOUND`, `409 CART_ITEM_UNAVAILABLE`, `409 QTY_EXCEEDS_STOCK`
(больше остатка), `422 INVALID_QTY` (лимит 10 или единственный экземпляр), `410 PRODUCT_GONE`
(товар скрыт, снят или в архиве), `410 SHOP_SUSPENDED`, `409 SHOP_ON_VACATION`, `409 SHOP_CLOSING`.
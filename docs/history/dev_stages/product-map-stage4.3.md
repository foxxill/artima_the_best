# Программа продуктовой карты · цикл 4 · этап 4.3: Карточка товара (PDP)

**Дата:** 2026-12-28.
**План:** [`docs/product/product-map-plan-v1.md`](../../product/product-map-plan-v1.md), §4.6.3.
**Статус:** закрыт — карточка товара до оплаты показывает цену с пометкой о налогах, расчётную
дату и стоимость доставки, условия возврата, продавца (юрлицо), значок «Бренд проверен ARTIMA»,
метку редакции, «Ещё от бренда», share/жалобу и SEO-разметку; галерея управляется с клавиатуры
и умеет zoom.

## 1. Что сделано

### 1.1 API

- **Порт логистики** `shared/kernel/logistics/delivery-estimate.ts` (`DeliveryEstimator`,
  `StubDeliveryEstimator` — заглушка `ST-16`): обработка бренда 1 день + транзит 3–7 дней,
  без регионов и ФИАС. Окно отпуска бренда сдвигает даты: активный отпуск переносит отправку
  на конец окна, запланированный удлиняет срок, который в него попадает. Провайдер
  зарегистрирован в `CatalogModule`; этап 6.2 заменит заглушку профилем доставки.
- **`CatalogService.buildCard`** считает `delivery` (диапазон дат отправки из
  `shipDateRange`: наличие — «сейчас», изготовление на заказ — `productionDaysMin…Max`,
  предзаказ — `preorderShipDate`) и берёт сведения о бренде через `shops.BrandPublicService`.
- **`GET /api/products/:id`** и алиас `GET /api/shops/:shopSlug/products/:slug` дополнительно
  отдают: `delivery { shippingPriceMinor, pickupAvailable, estimate { minDate, maxDate, minDays,
  maxDays } }`, `returns { policy }`, `brand { verified, country, seller { entityType,
  registrationData, country } | null }`, `taxNote`, `shop.productionInfo`.
- **`shops.BrandPublicService`** (`getBrandPublicInfo`): `verified` — `VerificationCase.status =
  VERIFIED` (`BRD-12`), `country` и `seller` — из последней одобренной заявки
  (`ApplicationRepository.findApproved`). Неполный юридический блок и чужая форма payload
  отбрасываются.
- **Пометка о налогах** (`PDP-04`): домен `catalog/domain/tax-note.ts` + конфиг
  `PAYMENT_LEGAL_MODEL=brand|operator` (по умолчанию `brand` — продавец бренд, оператор-агент;
  гипотеза до решения `D-01`, ADR-0009).
- **Метка редакции** (`PDP-22`): `GET /api/collections/product/:productId` →
  `{ collection: { slug, title } | null }` — первая опубликованная подборка с товаром;
  скрытый товар метку не получает (`CollectionRepository.findPublishedByProduct`,
  `EditorialService.getProductLabel`).
- Миграций нет: схема БД не менялась.

### 1.2 Web

- **`ProductGallery`** (`PDP-01`): главное фото с alt «товар — фото N из M», миниатюры-кнопки
  «Фото N» (`aria-pressed`), переключение стрелками ←/→ с клавиатуры, zoom в диалоге
  (`role="dialog"`, `aria-modal`, Esc закрывает, фокус на «Закрыть»), счётчик `aria-live`.
- **`ProductPage`**: цена + `taxNote`; предупреждение для `ONE_OF_A_KIND` «резерв действует
  только во время оплаты» (`PDP-12`); блок «Доставка» — диапазон дат (`formatDeliveryRange`),
  стоимость и самовывоз (`PDP-06`, `PDP-07`); блок «Бренд» — лого, город и страна, «Продавец:
  ИП · ИНН …» (`formatSeller`), значок «Бренд проверен ARTIMA» с пояснением (`BRD-12`),
  условия возврата (`PDP-08`), производство (`PDP-10`), ссылка «Сообщить о проблеме» (`PDP-20`
  → `/report?product=…`, форма — этап 10.1); метка «Выбор редакции · {подборка}» (`PDP-22`);
  «Поделиться» (`PDP-14`, нативное меню или копирование ссылки); «Похожие товары» до 12
  (`PDP-15`); «Ещё от бренда» (`PDP-16`, `listProducts({ shop, limit: 5 })` без текущего).
- **SEO-разметка** (`PDP-25`): `seo.ts` + `ProductJsonLd` — граф `Product` (name, description,
  image, material, brand), `Offer` (price в рублях из копеек, RUB, availability
  `InStock`/`PreOrder`/`OutOfStock`, seller), `BreadcrumbList`.
- `app/paths.ts`: `collectionPath`, `reportProductPath`; `useSimilarProducts` принимает
  необязательный `limit` (PDP просит 12, остальные экраны — серверный дефолт).

## 2. Файлы

Созданы:

- `apps/api/src/shared/kernel/logistics/delivery-estimate.ts` (+ `.spec.ts`);
- `apps/api/src/modules/shops/application/brand-public.service.ts` (+ `.spec.ts`);
- `apps/api/src/modules/catalog/domain/tax-note.ts` (+ `.spec.ts`);
- `apps/web/src/features/product/ProductGallery.tsx`, `ShareButton.tsx`, `ProductJsonLd.tsx`,
  `seo.ts` (+ `seo.test.ts`), `product-format.ts` (+ `product-format.test.ts`), `queries.ts`;
- `docs/history/dev_stages/product-map-stage4.3.md` (этот отчёт).

Изменены: `apps/api/src/shared/kernel/config/index.ts` (`PAYMENT_LEGAL_MODEL`),
`modules/shops/domain/application.repository.ts`, `infrastructure/prisma-application.repository.ts`,
`application/brand-application.service.spec.ts`, `shops.module.ts`, `shops/index.ts`,
`modules/catalog/domain/availability.ts` (`shipDateRange`), `application/catalog.service.ts`
(+ `.spec.ts`), `presentation/catalog.controller.ts`, `catalog.module.ts`,
`modules/editorial/domain/collection.repository.ts`, `infrastructure/prisma-collection.repository.ts`,
`application/editorial.service.ts` (+ `.spec.ts`), `presentation/collections.controller.ts`,
`editorial/index.ts`; `apps/api/test/e2e/catalog-card-by-id.e2e-spec.ts`,
`test/e2e/collections.e2e-spec.ts`; `apps/api/.env.example`;
`apps/web/src/api/types.ts`, `api/collections.ts`, `app/paths.ts`,
`features/search/queries.ts`, `features/product/ProductPage.tsx` (+ `.test.tsx`),
`features/catalog/QuickAddButton.test.tsx`; документация: `docs/API.md`,
`docs/ARCHITECTURE.md`, `docs/DEPLOYMENT.md`, `docs/DEMO.md`, `docs/STATUS.md`,
`docs/product/product-map-plan-v1.md`, `docs/history/dev_stages/README.md`,
`apps/web/README.md`.

## 3. Решения

- **Доставка — порт в kernel, а не модуль `logistics`.** Модуль появится на этапе 6.2 (профиль
  доставки, регионы, налоги); до него `DeliveryEstimator` живёт в `shared/kernel/logistics` по
  образцу `schedule/vacation.ts`, провайдер — `StubDeliveryEstimator` (`ST-16`). Смена
  реализации — замена провайдера в `CatalogModule`, домен и контракт не меняются.
- **Активный отпуск сдвигает отправку на конец окна.** `shiftDateOverVacation` не двигает дату
  «сейчас» (она не позже якоря), поэтому для активного окна дата отправки переносится на
  `vacationTo`; запланированное окно работает через общий `shiftDateOverVacation`.
- **Юрлицо продавца и страна — из одобренной заявки, без новой колонки.** `Shop` не хранит
  юридические данные, они уже есть в `BrandApplication.submittedPayload` (`legal`, `brand`);
  `BrandPublicService` читает последнюю `APPROVED`-заявку и `VerificationCase`. Миграция не
  понадобилась; при смене модели заявки источник меняется в одном сервисе.
- **Метка редакции — через публичный эндпоинт `editorial`.** `catalog` не может импортировать
  `editorial` (цикл `editorial → catalog`), поэтому метку отдаёт `GET /api/collections/product/:id`.
  До этапа 4.5 (`EditorialSelection` со сроком и ротацией) метка = членство в опубликованной
  подборке ARTIMA SELECTS; скрытый товар метку не получает.
- **`PAYMENT_LEGAL_MODEL` — значения из плана (`brand`/`operator`).** Дефолт `brand` — гипотеза
  «оператор-агент, документы от имени бренда» (ADR-0009); пометка о налогах — «НДС включён в
  цену» / «НДС рассчитывается при оформлении». Переменная перенесена из карты будущих (§3.1
  `DEPLOYMENT.md`) в §3.
- **Ответ метки — всегда объект `{ collection }`.** `null` в теле Nest отдаёт пустым ответом;
  объект с `collection: null` одинаково читается web-клиентом и тестами.

## 4. Заглушки

- `ST-16` (регионы и адреса РФ) — `StubDeliveryEstimator`: обработка 1 день, транзит 3–7 дней,
  без ФИАС и API перевозчиков; заменяется профилем доставки бренда на этапе 6.2.
- `D-01` (юридическая модель) — `PAYMENT_LEGAL_MODEL=brand` по умолчанию; смена решения —
  смена значения конфига.
- Видео в галерее (`PDP-01`) не поддержано: в модели товара нет видео-поля (`imageUrls` —
  только изображения); появится вместе с медиа-видео.
- Форма жалобы (`PDP-20`) — ссылка на `/report?product=…`; сама форма и очередь — этап 10.1.
- OG-превью ссылки (`PDP-14`) и canonical/`noindex` — этап 4.7; метка редакции со сроком и
  ротацией (`D-17`) — этап 4.5.

## 5. Проверки

- `npm run api:check` — зелёный (код 0): eslint, depcruise, tsc (+ test tsconfig), unit
  96 файлов / 932 теста, e2e/integration 54 файла / 373 теста (включая
  `catalog-card-by-id.e2e-spec.ts` — 7 тестов, `collections.e2e-spec.ts` — 7 тестов).
- `npm run web:check` — зелёный: eslint, tsc, vitest 95 файлов / 444 теста (включая
  `ProductPage.test.tsx` — 26 тестов, `seo.test.ts`, `product-format.test.ts`).
- Миграций нет: `prisma:validate` и `prisma:generate` не требовались (схема не менялась).

## 6. Ограничения и риски

- Расчётная доставка — константы `ST-16`: адрес покупателя не учитывается, транзит одинаков
  для всех городов; до этапа 6.2 это ориентир, а не тариф.
- Юрлицо продавца показывается только у брендов с одобренной заявкой v2; у старых мастерских
  без заявки блок «Продавец» скрыт.
- Метка «Выбор редакции» = членство в опубликованной подборке: отдельного срока и ротации
  (`EditorialSelection`, `D-17`) до этапа 4.5 нет.
- Видео в галерее не поддержано моделью товара; zoom — увеличение изображения в диалоге, без
  панорамирования.
- Ручной сценарий `DEMO.md` §4.1 п. 3 автоматикой не заменяется — в браузере не прогонялся.

## 7. Следующий шаг

Этап 4.4 плана — «Brand Space и редактор блоков» (цикл 4 «Витрина и discovery»).

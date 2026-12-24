# Демо v1 — этап 5 (Пространства брендов)

**Статус:** закрыт · **Дата:** 24.12.2026 · **Основа:** `docs/product/demo-v1-plan.md`, раздел
«Этап 5. Пространства брендов». Коммиты: 5a — `926877b` (API и данные), 5b — этот (web, тексты,
seed, отчёт).

## Цель

У бренда появляется публичная страница-пространство: обложка, логотип, история, специализация,
производство, условия и ссылки. Покупатель видит список брендов `/brands` и условия возврата
со сроком изготовления до оплаты; в интерфейсе продавец называется «Бренд».

## Что сделано — часть 5a (API, коммит `926877b`)

- **Схема и миграция `20261224112319_brand_space`**: в `Shop` поля `story`, `specialization`,
  `productionInfo`, `productionTerms`, `websiteUrl`, `coverUrl`, `logoMediaId`, `coverMediaId`
  (все `String?`) и `socialLinks String[] @default([])`. SQL: только `ADD COLUMN`, без `DROP`.
- **Медиа без миграции**: `MediaOwnerType = 'PRODUCT' | 'SHOP'`; `MediaService.syncShopMedia`
  (`assertAttachable` + `syncUsages(owner, 'SHOP', shopId, ids)`), текст `409 MEDIA_IN_USE`
  теперь «Файл используется» (без «в товаре»).
- **`shops`**: entity/repository/DTO. `PATCH /shops/me`: при переданных `logoMediaId`/
  `coverMediaId` файлы проверяются (`assertAttachable`), публичные URL берутся из
  `getPublicUrls` (`full`; `422 MEDIA_NOT_READY`, если файл не готов) и приоритетнее переданных
  `logoUrl`/`coverUrl`; после сохранения `MediaUsage` синхронизируется по сохранённому набору
  `[logoMediaId, coverMediaId]`, сбой синхронизации только пишется в лог. `socialLinks` заменяет
  список целиком. Новые поля валидируются: тексты — как `description`, ссылки — `z.httpUrl()`
  (соцсети до 10).
- **Публичные ответы**: `PublicShop` расширен (`story`, `specialization`, `productionInfo`,
  `productionTerms`, `websiteUrl`, `coverUrl`, `socialLinks`), `*MediaId` не отдаются.
  `ShopRepository.findPublic` + `ShopsService.listPublicShops` + `GET /api/shops` (только `ACTIVE`
  и не скрытые, сортировка по имени; маршрут объявлен до `@Get(':slug')`).
- **Условия до оплаты**: в `ProductCardResponse.shop` добавлены `returnPolicy`, `productionTerms`;
  в `CartItemView` — `leadTimeDays` (`variant.leadTimeDays ?? product.leadTimeDays`) и
  `shopReturnPolicy`.
- **Тексты `DomainError`** (коды не менялись): `shops`, `shop-moderation`, `product-moderation`,
  `checkout` — «Бренд не найден / не создан / уже создан», «Бренд недоступен», «Бренд не из
  корзины», «Нельзя купить у своего бренда».
- **Тесты**: unit — новые проверки в `shops.service.spec.ts` (публичный список; логотип из media
  и синхронизация; чужой файл не сохраняет настройки; сбой `syncShopMedia` не отменяет
  сохранение), `shop.dto.spec.ts` (ссылки и лимит соцсетей), `cart.service.spec.ts` (срок и
  условия возврата); фикстуры `Shop` в 7 спеках. E2E `brand-space.e2e-spec.ts` (4 теста): PATCH
  с media-файлами, `MediaUsage` с `ownerType = SHOP`, `DELETE /api/media/:id` → `409 MEDIA_IN_USE`;
  витрина и `/api/shops` без служебных полей; 422 на ссылки и 404 на чужой файл; карточка товара и
  корзина отдают условия и срок.

## Что сделано — часть 5b (web, тексты, seed)

- **Web-типы и клиенты**: поля пространства в `Shop`/`PublicShop`/`UpdateShopInput`, `ProductCard.shop`
  (`returnPolicy`, `productionTerms`), `CartItemView` (`leadTimeDays`, `shopReturnPolicy`);
  `listShops()` (`GET /shops`).
- **Кабинет бренда**: `ImageField` — одиночная загрузка файла через существующий `uploadImage`
  (presigned PUT), превью и отмена выбора; `ShopSettingsForm` получил специализацию, историю,
  производство, условия производства, сайт, соцсети (построчно), логотип и обложку; ссылки
  проверяются на `http(s)` до отправки, `logoMediaId`/`coverMediaId` уходят только для новых файлов.
- **Витрина**: `ShopPage` показывает обложку, специализацию, историю, производство, условия
  производства и возврата, ссылки (`target="_blank" rel="noopener noreferrer"`), пустые блоки
  скрыты. Новая `BrandsPage` на `/brands` (карточки с обложкой, логотипом, специализацией) и
  ссылки «Бренды» в шапке и подвале.
- **До оплаты**: `ProductPage` — блок «Бренд» с условиями возврата (фолбэк «Бренд не указал
  условия возврата») и условиями производства; `CheckoutPage` — срок изготовления (максимум по
  позициям бренда) и условия возврата на группу бренда.
- **Словарь «Бренд»**: заменены интерфейсные тексты и комментарии — `AppLayout` («Брендам»),
  `AccountNav`/`ProfilePage`/`SellerNav` («Кабинет бренда», «Стать брендом»), `SellerPage`,
  `ShopCreateForm` (плюс префикс `/shops/` и убранное упоминание роли SELLER), `ShopSettingsForm`,
  `ShopPage`, `ProductPage`, `CheckoutPage`, `CartPage`, `OrderListPage`, `SellerOrdersPage`,
  `LoginPage`, `RegisterPage`, `PromoBanners` («Стать брендом»), placeholder юрлица в
  `BrandApplicationForm`, комментарии `ProductTile`/`styles.css`/`queries.ts`/`api/shops.ts`.
  `git grep -n "астерск" -- apps/web/src` находит только тестовые данные.
- **Тесты web**: фикстуры `CartItemView` (`CartPage.test.tsx` — 2 позиции, `CheckoutPage.test.tsx` —
  1), `ProductCard.shop` (`ProductPage.test.tsx`, `QuickAddButton.test.tsx`). Новые проверки: условия
  и срок в `CheckoutPage.test.tsx` и `ProductPage.test.tsx`, новый `BrandsPage.test.tsx`; обновлены
  тексты в `HomePage.test.tsx`, `ProfilePage.test.tsx`, `QuickAddButton.test.tsx`.
- **Seed**: `seed-demo.mjs` — карта `DEMO_SPACES` (6 брендов: специализация, история, производство,
  условия, сайт, соцсеть) и `ensureBrandSpace`, который заполняет только пустые поля.

## Проверки

| Прогон | Результат |
|---|---|
| `api:check` — unit | 43 файла / 268 тестов |
| `api:check` — e2e + integration | 21 файл / 142 теста |
| `web:check` — eslint, tsc, vitest | 24 файла / 73 теста |
| `api:build`, `web:build` | код выхода 0 |
| `npm run seed:demo` дважды (API на 3200, dev-БД) | оба — код 0; 6 брендов / 58 товаров; в БД у 6 брендов заполнены `story` и ссылка, второй прогон обновлений не делает |
| `node --check` для `seed-demo.mjs` | код выхода 0 |

## Замечания

- **Удаление логотипа и обложки.** В этапе только загрузка и замена: «Отменить» в форме
  сбрасывает ещё не сохранённый файл. При переданном `logoMediaId`/`coverMediaId` сервер всегда
  берёт URL из `media` и игнорирует одноимённый URL из тела запроса.
- **Синхронизация `MediaUsage`.** `syncShopMedia` получает актуальный набор
  `[logoMediaId, coverMediaId]` из сохранённого магазина, поэтому замена одного файла не снимает
  использование другого; при сбое синхронизации настройки всё равно сохраняются (предупреждение в
  лог), а воркер очистки сможет удалить файл только после повторной синхронизации.
- **`MEDIA_IN_USE`.** Текст ответа стал общим — «Файл используется»: он одинаково верен для
  галереи товара и для логотипа/обложки бренда.
- **Сортировка `/api/shops`.** Порядок задаёт БД (`ORDER BY name`); e2e проверяет относительный
  порядок двух брендов с общим префиксом имени.
- **Документация.** Новых кодов ошибок нет; маршрут `GET /shops`, поля `PublicShop` и `PATCH /shops/me`
  вносятся в `docs/API.md` в этапе 10 по плану. Новых таблиц миграция не добавила, поэтому
  `TRUNCATE` в `global-setup` не менялся.
- **Окружение.** Старый процесс API на порту 3100 со сборкой до этапа 5 остался запущенным;
  перед ручной проверкой нужно перезапустить `npm run api:start` (и `npm run web:dev`). В браузере
  глазами не смотрели: интерфейс проверен тестами, `web:check` и `web:build`.
# apps/web — витрина ARTIMA

SPA на Vite 8 + React 19 + TypeScript + Tailwind 4. Без SSR: важнее скорость и простая
cookie-авторизация.

## Дизайн-система

Визуальное направление — «Editorial Culture × Artistic Avant-garde»
(`docs/main_spec/ARTIMA_Product_and_Brand_Strategy_v1.0.md`, §10, и ADR
`docs/decisions/0002-frontend-visual-system.md`): плотная журнальная типографика, крупные
заголовки прописными, тёплая бумага и один сигнальный акцент.

Токены объявлены в `src/styles.css` через Tailwind 4 `@theme`:

| Токен | Значение | Где применяется |
|---|---|---|
| `paper` | `#F4F1EA` | фон страниц |
| `card` | `#E9E5DC` | подложки фото и плиток |
| `ink` | `#111110` | текст, основные кнопки |
| `muted` | `#6F6A61` | вторичный текст |
| `line` | `#D3CDC0` | границы и разделители |
| `signal` | `#E8320C` | красный акцент: точка логотипа, бейдж корзины, точка в hero, бейдж `NEW` |
| `lime` | `#C9F200` | только баннер «Стать автором» |

Шрифты: `Inter Tight` (700–900) — заголовки (`font-display`), `Inter` (400–700) — текст;
подключены в `index.html`. Радиусы: `rounded-card` (10px), `rounded-btn` (6px).

Язык интерфейса — русский, цены — рубли (API хранит копейки, `src/lib/money.ts`).
По-английски остаются только бренд-константы: `ARTIMA.`, слоган `NOT FOR EVERYONE.`,
`Independent design. Individual identity.`, акценты `NEW IN`, `ARTIMA SELECTS`, `JOIN ARTIMA`.

## Демо-ассеты

`public/design/` — статика-плейсхолдер для демо-стенда (не контент ARTIMA, происхождение
и лицензии — в `public/design/CREDITS.md`, все файлы под Unsplash License):

| Что | Файлы | Где используется |
|---|---|---|
| Hero | `design/hero.jpg` (1400×1050) | `features/home/Hero.tsx` |
| Обложки корневых категорий | `design/categories/{odezhda,dom,personalizaciya,kollektsionnoe}.jpg` (600×450); `povsednevnost.jpg` не используется (категория упразднена) | `features/home/CategoryStrip.tsx` через `features/home/categoryCovers.ts`; для `aksessuary`/`art-print` — обложка первого товара |
| Баннеры | `design/banner-selects.jpg` (1000×700), `design/banner-join-chair.jpg` (700×900) | `features/home/PromoBanners.tsx` |
| Пул товаров | `design/products/*.jpg` (800×800, 42 файла) | `apps/api/scripts/seed-demo.mjs` → `imageUrls` товаров |

Как устроено:

- обложки корневых категорий берутся из `categoryCovers.ts` по `slug`; для остальных
  категорий и при отсутствии файла — откат на первый товар категории
  (`GET /api/products?category=…&limit=1`), затем на типографскую плитку;
- товары демо-сида ссылаются на `design/products/*.jpg` абсолютными URL от
  `WEB_PUBLIC_URL` (по умолчанию `http://localhost:5173`) — API принимает только
  `http(s)`-ссылки, поэтому web должен быть доступен по этому адресу;
- замена: положить свои файлы с теми же именами (или поправить `PRODUCT_IMAGES`) и
  повторить `npm run seed:demo` — сид обновит галереи существующих товаров;
- перед продакшеном эти файлы заменяются собственной съёмкой или галереями авторов
  (медиа-пайплайн API: `POST /api/media/uploads`).

## Запуск

```powershell
npm run web:dev      # Vite на http://localhost:5173 (из корня репозитория)
npm run web:build    # tsc --noEmit + vite build → apps/web/dist
npm run web:check    # eslint + tsc + vitest
```

Нужен запущенный API (`npm run api:dev`) и демо-данные (`npm run seed:demo`). Запросы идут на
`/api` через прокси Vite; цель меняется `VITE_API_PROXY_TARGET` в `apps/web/.env.local`
(по умолчанию `http://localhost:3000`).

## Структура

```
src/
├── api/        # fetch-клиент, типы контрактов, модули эндпоинтов
├── app/        # роутинг, layout, сессия, query-client, RequireAuth
├── features/   # home, catalog, product, search, selects, cart, orders, seller, shop,
│               # profile, community, reviews, recommendations, auth, admin, taxonomy, not-found
├── lib/        # деньги (копейки ↔ рубли), даты (isNewProduct)
├── ui/         # Container, Button, icons, Logo, Chip, Badge, PageState
└── test/       # setup для Testing Library
```

## Маршруты

| Путь | Страница | Основные API |
|---|---|---|
| `/` | главная (`PUB-01`, этап 4.6): hero `NOT FOR EVERYONE.`, плитки категорий с обложками, слоты редакции из админки (`ADM-27`) в заданном порядке — подборка, товар, бренд, раздел; если слотов нет — фолбэк: «Новое» (`NEW IN`), «Новые бренды» (`NEW NAMES`), баннеры подборок и «Стать брендом»; «Для вас»; «Недавно просмотренные» (`NAV-10`, только `localStorage`, с очисткой) | `GET /api/home`, `/api/categories`, `/api/recommendations` |
| `/categories` | все категории (`PUB-02`, этап 4.1): корни карты и их подкатегории ссылками | `GET /api/categories` |
| `/c/:category`, `/c/:category/:sub` | листинг категории и подкатегории (`PUB-03`/`PUB-04`, этапы 4.1–4.2): канонический адрес всегда с корнем в первом сегменте (slug подкатегории без корня заменяется редиректом); `ListingPage` — панель фильтров (цена, наличие, срок отправки, бренд, город, характеристики) с фасетами и счётчиками, чипы активных фильтров, сортировки `Рекомендуем`/`Свежее`/цена/`Быстрая отправка`, счётчик «N товаров» (`aria-live`), подсказки ослабления фильтров при нуле результатов (`CAT-06`), сохранение позиции при возврате; всё состояние — в query (`sort`, `minRub`, `maxRub`, `availability`, `brand`, `city`, `maxLeadDays`, `attr[<код>]`, `tags`, `inStock`); неизвестная категория — системный экран 404 (`404 CATEGORY_NOT_FOUND` от API) | `GET /api/listings`, `/api/categories` |
| `/tag/:tag` | листинг по метке (`PUB-04`): метка — часть адреса, чипы меток скрыты | `GET /api/listings?tags=` |
| `/search?q=` | выдача поиска (`PUB-05`, этап 5.1): поиск по смыслу, чипы «AI понял так» со снятием через `?skip=`, подсказка ослабления при нулевой выдаче, секции «Бренды» и «Подборки и материалы», плашка `degraded`; обратная связь «Выдача полезной?» — «Полезно / Не то» с причиной (`AI-F10`, этап 5.3); пустой `q` — подсказка, панель «Поиск по фото» (`VisualSearchPanel`: файл или Ctrl+V) и ссылка на категории; автодополнение строки поиска в шапке (`SearchBox`) | `GET /api/search`, `/api/search/suggest`, `/api/search/meta`, `POST /api/search/feedback` |
| `/search?image={refId}` | визуальный поиск (`AI-F05`, `AI-03`, этап 5.2): признаки кадра чипами «предположительно» (цвет, тон, насыщенность, форма кадра), сетка похожих товаров, плашка `degraded`, «Удалить фото» (`DELETE /api/search/image/:refId`); референс принадлежит гостевой сессии или аккаунту | `POST /api/search/image`, `GET/DELETE /api/search/image/:refId`, `POST /api/media/uploads` (`purpose: SEARCH_REFERENCE`) |
| `/new` | новинки (`PUB-13`, `CAT-13`, этап 4.5): `ListingPage` с `newOnly` — товары, опубликованные за 30 дней, сортировка по умолчанию «Свежее», фильтры и фасеты как у листинга | `GET /api/new` |
| `/new-brands` | «Новые бренды» (`PUB-14`, `CAT-14`, этап 4.5): бренды, допущенные за 90 дней, с мини-витринами работ и значком проверки | `GET /api/new-brands` |
| `/selects`, `/selects/:slug` | подборки редакции ARTIMA SELECTS (`PUB-15`/`PUB-16`, этап 4.5): обложки подборок, фильтр по категории, подпись куратора; карточка — куратор, дата, товары, блок «Бренды подборки», метка «Партнёрский материал» | `GET /api/collections?category=`, `/api/collections/:slug` |
| `/brands` | директория брендов (`PUB-07`, `CAT-15`, этап 4.5): A–Z, поиск, фильтры по категории, городу и «только новые» в адресе, фасеты, карточки с мини-витринами и значком «Бренд проверен ARTIMA» | `GET /api/brands` |
| `/b/:brand`, `/b/:brand/about`, `/b/:brand/terms` | Brand Space (`PUB-08`, этап 4.4): обложка с цветами, лого, название, специализация, значок «Бренд проверен ARTIMA» (`BRD-12`), плашка отпуска (`BRD-13`), блоки редактора (история, процесс, команда, мастерская, материалы, лукбук, внешние ссылки с пометкой `BRD-07`), товары бренда; «О бренде и процессе» (`PUB-10`) — только блоки о бренде; условия (`PUB-11`) — доставка, самовывоз, возврат, производство и юрлицо продавца (`BRD-06`); `410 SHOP_SUSPENDED` — `SYS-10`, `404 SHOP_NOT_FOUND` — системная 404 | `GET /api/brands/:slug`, `/api/brands/:slug/about`, `/api/brands/:slug/terms`, `/api/products?shop=` |
| `/p/:slugAndId`, `/p/:slugAndId/similar` | карточка товара (`PUB-06`, этап 4.1) и «Похожие» (`AI-04`): `id` — UUID в хвосте `{slug}-{id}` (чужой slug заменяется редиректом на канонический адрес); галерея с zoom и клавиатурой (`PDP-01`), варианты, наличие и сроки (`PDP-05`), характеристики (`PDP-09`), отпуск бренда (этап 3.6), отзывы; этап 4.3 — расчётная доставка и стоимость (`PDP-06`, `PDP-07`), условия возврата (`PDP-08`), продавец и значок «Бренд проверен ARTIMA» (`PDP-02`, `BRD-12`), пометка о налогах (`PDP-04`), метка редакции (`PDP-22`), «Поделиться» (`PDP-14`), жалоба (`PDP-20`), «Ещё от бренда» (`PDP-16`), JSON-LD `Product/Offer/Brand/Breadcrumb` (`PDP-25`); `410 PRODUCT_GONE` — `SYS-02` с похожими, брендом и ссылкой на архив (этап 2.5), `410 SHOP_SUSPENDED` — `SYS-10`, `404 PRODUCT_NOT_FOUND` — системная 404; блок «Похожие товары» (до 12) ведёт на страницу похожих | `GET /api/products/:id`, `/api/products/:id/similar`, `/api/products/:id/reviews*`, `/api/collections/product/:productId`, `/api/products?shop=` |
| `/archive/:slugAndId` | архивная страница `PUB-30` (этап 2.5): «Продано» или «Больше не продаётся», фото, бренд с подпиской, похожие товары; `id` товара — UUID в хвосте адреса | `GET /api/archive/:id`, `/api/products/:id/similar` |
| `/about`, `/how-we-curate`, `/ai`, `/for-brands`, `/for-brands/terms`, `/for-brands/apply`, `/help/*`, `/legal/*`, `/report`, `/report/ip`, `/track` | информационные разделы sitemap (этап 4.1): `SectionPage` — что работает сейчас, со ссылками и сноской, на каком этапе появится остальное | — |
| `/status` | статус сервиса (`HLP-11`, этап 4.1): идёт ли обслуживание и его сообщение из `GET /api/system/status`; история инцидентов — этап 14.4 | `GET /api/system/status` |
| `/for-brands/application/:token` | публичный статус заявки бренда `PUB-26` (этап 3.1, без входа): стадия, сообщение куратора, лист ожидания, срок повторной подачи и переписка; неизвестный токен — понятное сообщение вместо ошибки | `GET /api/applications/:token` |
| `/login`, `/register` | вход и регистрация по email+паролю; при включённой 2FA вход идёт вторым шагом — экран «Двухфакторная проверка» с кодом приложения или резервным кодом (`AUTH-06`, этап 3.5) | `POST /api/auth/login`, `/api/auth/2fa/challenge`, `/api/auth/register` |
| `/2fa` | двухфакторная проверка аккаунта (`AUTH-06`, `ACCF-04`, этап 3.5): подключение приложения по `otpauth://`-ссылке и секрету, подтверждение кода, показ 10 резервных кодов один раз, отключение по коду; для обязательной роли отключение закрыто | `POST /api/auth/2fa/setup`, `/api/auth/2fa/verify`, `/api/auth/2fa/disable`, `GET /api/auth/me` |
| `/cart` | корзина (этап 6.1, доступна и гостю): группы по брендам с подитогами, доставкой и сроком, предупреждение о разделении заказа (`CRT-07`), блок «Что изменилось» (цена, наличие, отпуск, приостановка) со старой и новой ценой и кнопкой «Подтвердить новые цены» (`E-04`), «в избранное» у позиции; вход нужен только на checkout | `GET/POST/PATCH/DELETE /api/cart*`, `POST /api/cart/confirm-prices`, `POST /api/cart/merge` |
| `/checkout` | checkout-сессия (этап 6.2): шаги «Контакт → Доставка → Оплата → Проверка», метод доставки по каждому бренду из профиля, адресная книга, обязательные согласия (`CRT-15`), сводка с продавцом, налогом и сроком | `POST/PATCH/GET/DELETE /api/checkout/session*`, `POST /api/checkout` (`Idempotency-Key`, `sessionId`), `GET /api/me/addresses` |
| `/orders/:id` | заказ: история, действия покупателя | `GET /api/orders/:id`, `POST .../complete`, `.../cancel` |
| `/account`, `/account/profile`, `/account/security`, `/account/notifications`, `/account/addresses`, `/account/collections`, `/account/collections/:id`, `/account/orders`, `/account/favorites`, `/account/brands`, `/account/reviews`, `/account/ai-history` | личный кабинет покупателя (этапы 1–4 «Кабинеты v1»): вкладки профиля, безопасности аккаунта (состояние 2FA и переход к `/2fa`, `ACC-19`, этап 3.5), ленты уведомлений (события за 30 дней, отметка просмотра, переключатели типов, счётчик в колокольчике шапки), адресной книги (создание, правка, «сделать основным», удаление с подтверждением), персональных подборок (создание, переименование, удаление товара и коллекции), заказов («Текущие» и «Завершённые»), избранного, любимых брендов и своих отзывов (включая скрытые), истории ARTIMA AI (`AI-F17`, `ACC-22`, этап 5.4: запросы и фото поиска, «Повторить поиск», удаление элемента и всей истории, согласие на обучение моделей — по умолчанию выключено); `/account` открывает профиль | `GET/PATCH /api/profile`, `GET /api/auth/me`, `GET /api/me/notifications`, `POST /api/me/notifications/seen`, `PATCH /api/me/notifications/preferences`, `GET/POST/PATCH/DELETE /api/me/addresses*`, `GET/POST/PATCH/DELETE /api/me/collections*`, `GET /api/orders`, `/api/me/favorites`, `/api/me/follows`, `/api/me/reviews`, `GET/DELETE /api/me/ai-history*`, `PATCH /api/me/privacy/ai-training` |
| `/maintenance` | страница обслуживания (`SYS-06`, этап 0.3): сообщение и время окончания из `GET /api/system/status`; сюда уводит событие `artima:maintenance` при `503` | `GET /api/system/status` |
| `/seller`, `/seller/onboarding`, `/seller/verification`, `/seller/documents`, `/seller/orders`, `/seller/reviews`, `/seller/team`, `/seller/vacation`, `/seller/space`, `/invite/:token` | кабинет бренда: навигация, сводка, мастер заявки бренда (10 шагов, автосохранение) и статус с перепиской (этап 3.1), запуск бренда — чек-лист из 9 шагов с прогрессом, блокерами и кнопкой «Отправить на запуск» (этап 3.3, `STU-02`), верификация KYC/KYB со статусом, документами и тестовым решением заглушки (`STU-03`), документы — версии договора продавца с принятием (`STU-33`), команда бренда — участники, роли, приглашения и лимит P0 (этап 3.4, `STU-29`), отпуск и закрытие бренда — окно дат, режим «скрыть покупку» / «увеличенный срок», сообщение покупателям и запрос закрытия (этап 3.6, `STU-21`), редактор Brand Space — блоки с порядком, медиа и alt-текстами, внешние ссылки, цвета обложки, название и логотип на модерацию, черновик/публикация и превью desktop/mobile (этап 4.4, `STU-04/05`), страница приглашения `/invite/:token` с принятием (вход или регистрация) и отказом (`AUTH-07`), товары с правкой галереи и категории, массовые действия, копирование и отложенная публикация товара (этапы 6–7), удаление черновика с подтверждением (этап 2.5), заказы с деталями и сроками изготовления позиций, отправкой и отменой, отзывы с ответом (этап 8 «Кабинеты v1»), счётчик новых событий бренда в шапке (этап 4); разделы `SellerNav` скрываются по правам из `GET /api/studio/access` | `/api/shops/me`, `/api/shops/me/application*`, `/api/studio/onboarding`, `POST /api/studio/documents/:version/accept`, `POST /api/studio/verification/start|refresh`, `POST /api/studio/go-live`, `POST /api/studio/vacation`, `POST /api/studio/close-request`, `GET/PUT /api/studio/space`, `POST /api/studio/space/publish`, `GET /api/studio/space/preview`, `GET /api/studio/access`, `/api/studio/team*`, `GET /api/auth/invitations/:token`, `POST /api/auth/invitations/:token/accept|decline`, `/api/seller/products*`, `POST /api/seller/products/bulk`, `POST /api/seller/products/:id/duplicate`, `POST|DELETE /api/seller/products/:id/schedule`, `DELETE /api/seller/products/:id`, `/api/seller/orders*`, `/api/seller/reviews*`, `GET /api/me/notifications`, `DELETE /api/media/:id` |
| `/pay/sbp/:orderId`, `/dev/pay/:orderId` | демо-оплата (`PAYMENT_FAKE_UI=sbp\|dev`) | `POST /api/orders/:id/pay` |
| `/admin`, `/admin/applications`, `/admin/applications/:id`, `/admin/brands/:id`, `/admin/products`, `/admin/reviews`, `/admin/buyers`, `/admin/orders`, `/admin/categories`, `/admin/taxonomy`, `/admin/collections`, `/admin/selections`, `/admin/storefronts`, `/admin/search-quality`, `/admin/staff` | админка команды: очередь заявок брендов и рассмотрение с чек-листом, Brand 360, модерация товаров, отзывы (скрытые и возврат), покупатели (поиск, карточка, блокировка), заказы (поиск по номеру, карточка, read-only), категории (дерево, перенос, порядок, витринные поля), словарь характеристик (дерево категорий, определения и справочники значений), подборки ARTIMA SELECTS (автор-куратор), метки «Выбор редакции» (`ADM-26`, этап 4.5: постановка на товар или бренд, срок, снятие), витрина (`ADM-27`, этап 4.6: слоты главной и категорий — объект, заголовок, период, порядок ↑/↓, сохранение), качество поиска (`ADM-33`, `AI-A04`, этап 5.3: метрики за 7/30/90 дней, топ-запросы, показы брендов, причины «не то», golden set с разметкой и срез с `NDCG@10`, словарь синонимов), роли сотрудников; вкладки и действия зависят от роли (`ADMIN`, `MODERATOR`, `EDITOR`); без включённой 2FA при обязательной роли показывает баннер «Включить 2FA», а API отвечает `403 MFA_REQUIRED` (этап 3.5) | `/api/admin/*`, `/api/taxonomy` |

Старые пути `/profile`, `/orders`, `/favorites`, `/following` перенаправляют на `/account/profile`,
`/account/orders`, `/account/favorites`, `/account/brands` — закладки и внешние ссылки работают.

Старые адреса витрины живут алиасами (`D-07`, этап 4.1): `/catalog` (в том числе `?q=`,
`?category=`, `?tags=`, фильтры) и `/shops/:shopSlug` заменяются каноническими клиентским
редиректом `replace` (`app/LegacyRedirects.tsx`), `/shops/:shopSlug/products/:productSlug`
открывает карточку и после загрузки заменяет адрес на `/p/{slug}-{id}`. Серверный `301`
невозможен без запроса к БД: старый адрес товара не содержит его `id`.

## Что важно помнить

- mini-cart (`features/cart/MiniCartDrawer.tsx`, `NAV-04`, этап 6.1) открывается кнопкой корзины
  в шапке: группы по брендам, подитоги, предупреждение `CRT-07`, «Перейти в корзину» и
  «Оформить заказ» (недоступно при `hasUnavailable` или `requiresPriceConfirmation`); `Escape`
  закрывает, `Tab` зациклен, фокус возвращается на кнопку;
- корзина работает без входа: гость получает cookie `guest_cart`, а после входа
  `useAuthMutation` вызывает `POST /api/cart/merge` — дубли суммируются в пределах остатка;
- листинг витрины (`ListingPage`, этап 4.2) — один компонент для `/c/…`, `/tag/…` и `/new`:
  `CatalogPage` оставлен тонкой обёрткой; фильтры и сортировка читаются из query и пишутся
  в него (`CAT-01`), панель `ListingFilters` работает на нативных полях формы, фасеты и
  счётчик приходят с `GET /api/listings`; подгрузка следующих страниц идёт курсором и адрес
  не меняет; позиция прокрутки запоминается в `sessionStorage` по адресу с фильтрами;
- мега-меню категорий (`MegaMenu`, `NAV-01`) — в шапке вместо ссылки «Каталог»: дерево из
  `GET /api/categories`, пустые подкатегории скрываются по счётчикам `GET /api/listings`
  (`facets.categories`), закрытие по Escape, клику вне панели и переходу по ссылке;
- публичные адреса витрины собраны в `app/paths.ts` (`D-07`, этап 4.1): `/c/{category}[/{sub}]`,
  `/tag/{tag}`, `/search?q=`, `/p/{slug}-{id}`, `/b/{brand}`, `/archive/{slug}-{id}` — ссылки
  строятся только через helpers, а `legacyCatalogTarget` описывает карту старого `/catalog`
  (поиск → `/search?q=`, категория → `/c/…`, одна метка → `/tag/…`, остальное → `/new`);
- старые адреса `/?category=…`, `/?q=…` и любые другие `/?…` `HomePage` перенаправляет тем же
  `legacyCatalogTarget` — внешние ссылки не ломаются;
- системные состояния (`SYS-01…SYS-08`) — `ui/SystemPage`: коды `403/404/410/429/500/503/offline`,
  `systemCodeFor` подбирает код по ответу API (`0` — офлайн, `5xx` — `500`); полностраничный сбой
  показывает `features/system/SystemErrorPage` (кнопка «Повторить»), локальные ошибки форм —
  прежний `ErrorBox`; `RequireRole` при нехватке роли отдаёт `403`, а не уводит на главную;
- офлайн-плашка (`ui/OfflineNotice`) в `AppLayout` слушает события `online`/`offline`;
  `CookieConsent` (`NAV-06`) хранит выбор в `localStorage` (`artima.cookieConsent`), аналитика
  включается только явным согласием; `SkipLink` (`NAV-09`) и `Breadcrumbs` (`NAV-07`, `aria-current`
  у текущей страницы) — общие компоненты;
- информационные страницы sitemap (`/about`, `/how-we-curate`, `/ai`, `/for-brands*`, `/help/*`,
  `/legal/*`, `/report*`, `/track`) — `features/static/SectionPage` с текстом из
  `sections.ts`: описывают только то, что работает, а будущее помечено этапом в сноске;
- метка «Выбор редакции» (`CAT-08`, этап 4.5) приходит в плитке листинга полем
  `editorialLabel` (`ProductTile` показывает бейдж), а на PDP — блоком `selection` из
  `GET /api/collections/product/:productId` (ссылка на подборку и срок «до дд.мм.гггг»);
  метка не продаётся и на сортировку не влияет;
- плитка товара (`features/catalog/ProductTile.tsx`) несёт кнопку быстрого «В корзину»
  (`QuickAddButton.tsx`): она запрашивает карточку товара и добавляет вариант по умолчанию
  (или первый доступный с остатком), гостя отправляет на `/login` с возвратом; выбор
  конкретного варианта — на странице товара;
- обложка плитки категории — сначала курированный файл из `features/home/categoryCovers.ts`
  (только корневые категории), иначе первый товар категории (`GET /api/products?category=…&limit=1`):
  отдельного поля картинки у категории нет, при пустой категории — типографская плитка;
- «Best Sellers» из ранних макетов не реализован осознанно: сортировки по продажам нет,
  а публикация товара не равна редакционному отбору ARTIMA (§6C спецификации), поэтому на
  главной блок «Новое» (`sort=new`);
- сердечки избранного (этап 8) — сосед ссылки в `ProductTile` (`FavoriteButton`), поэтому
  плитка получила `relative`, а кнопка — `absolute right-2 top-2`; состояние берётся из
  общего кэша `['favorites']` (гость запросов не делает, клик уводит на `/login` с
  возвратом); подписка на бренд — `FollowButton` в шапке витрины и в `/account/brands`, лента
  любимых брендов — до 24 новинок;
- «В коллекцию» на странице товара (`features/product/AddToCollectionButton.tsx`, этап 3
  «Кабинеты v1»): поповер с чекбоксами личных подборок; членство приходит одним запросом
  `GET /api/me/collections?product=<id>` (`hasProduct`), поэтому нет N+1; создание новой
  подборки сразу добавляет в неё товар; гость уходит на `/login` с возвратом;
- ответ бренда на отзыв (этап 8 «Кабинеты v1»): `/seller/reviews` (`SellerReviewsPage`, вкладка
  «Отзывы» в `SellerNav`) — фильтр «Все / Видимые / Скрытые», форма ответа 2–2000 символов;
  на карточке товара `ReviewsBlock` показывает блок «Ответ бренда» у видимых отзывов, гостю он
  тоже виден;
- уведомления (этап 4 «Кабинеты v1»): колокольчик в шапке (`AppLayout`) со счётчиком
  `unseenCount` (запрос только для вошедшего, `staleTime` 60 с), страница `/account/notifications`
  (`NotificationsPage`) с лентой за 30 дней, автопометкой `POST .../seen` при открытии и
  переключателями типов; `newOrder` показывается только роли `SELLER`; в кабинете бренда
  `SellerPage` — ссылка «Новых событий: N»;
- массовые действия и копирование (этап 6 «Кабинеты v1»): в `SellerProducts` чекбоксы у товаров
  и панель (`BulkPanel`) с публикацией, скрытием, архивом, сроком изготовления и категорией;
  частичные ошибки приходят списком кодов из `failed`; «Копировать» создаёт черновик без
  остатка, после успеха список обновляется;
- отложенная публикация (этап 7 «Кабинеты v1»): в `ProductEditForm` у черновика секция
  «Отложенная публикация» (`datetime-local` → ISO, «Запланировать», «Снять расписание»,
  строка «Запланировано: …»), в `SellerProducts` — бейдж «Запланирован»; исполняет воркер API;
- отзывы (этап 9) — `ReviewsBlock` на странице товара: средняя оценка и только видимые
  отзывы, форма доступна покупателю с полученным заказом (`eligibility`), свой скрытый отзыв
  виден автору с пометкой; `ADMIN`/`MODERATOR` скрывают отзыв с обязательной внутренней
  причиной; ключи кэша избранного, подписок и `eligibility` включают `userId` — после выхода
  чужое состояние не показывается;
- раздел «Отзывы» (`/admin/reviews`, роли `ADMIN`/`MODERATOR`, этап 3 «Демо v2»): фильтр
  «Скрытые»/«Видимые», карточка (автор, товар, бренд, оценка, текст, последнее решение
  модератора) и возврат с обязательной внутренней причиной; после возврата инвалидируются
  `['admin-reviews']`, `reviews` и `review-eligibility`, поэтому страница товара и средняя
  оценка обновляются без перезагрузки;
- раздел «Категории» (`/admin/categories`, роль `ADMIN`, этап 4 «Демо v2»): дерево с путями и
  числом товаров, создание (`name`, необязательный `slug`, родитель), переименование и перенос
  (select родителя исключает саму категорию и её поддерево), порядок «Вверх/Вниз» (выравнивает
  `position` соседей) и удаление пустой категории с показом `409 CATEGORY_NOT_EMPTY`; после
  успеха инвалидируются `['admin-categories']`, `categories`, `products` и `search`;
- витринные поля категории (этап 1.4, `PUB-03`/`ADM-29`): в создании и правке — флажок
  «Показывать на витрине» (`isActive`, скрытая категория получает бейдж «скрыта», а её поддерево
  исчезает с витрины) и тексты `seoTitle`/`seoDescription`/`heroText`; пустое поле правки
  очищает значение (`null`), меняются только тронутые поля;
- словарь характеристик (`/admin/taxonomy`, роль `ADMIN`, этап 1.4): слева дерево категорий
  (скрытые — с бейджем), справа определения выбранной категории (`type`, `unit`, обязательность,
  фильтруемость, подкатегории, позиция, `usageCount`) и значения справочника; создание с опциями
  строками `значение | slug | синонимы`, правка без `code`/`type`, удаление через `ConfirmDialog`
  (`409 ATTRIBUTE_IN_USE`); `ATTRIBUTE_CODE_TAKEN`/`ATTRIBUTE_DEFINITION_INVALID` объясняются
  человекочитаемо; после мутаций инвалидируются `['admin-attributes']`, `taxonomy` и `product`;
- характеристики в редакторе товара (этап 1.4): `ProductAttributesFields` строит контрол по типу
  (справочник, мультиселект, число с единицей, текст, флажок, габариты), звёздочкой отмечает
  обязательные и подсказывает «Для публикации заполните: …»; применимые определения считает
  `features/taxonomy/applicable.ts` (зеркало серверного правила), черновики — `draft.ts`;
  создание отправляет только заполненные коды, правка — полную замену, при смене категории
  несовместимые значения сбрасываются; `422 ATTRIBUTE_REQUIRED` в `SellerProducts` показывает
  названия из `details.missing`;
- блок «Характеристики» на карточке (`PDP-09`, этап 1.4) — после описания: «название — значение»,
  `NUMBER` с единицей, габариты `Д × Ш × В`, флаги «Да/Нет»; подписи, порядок и значения приходят
  с сервера (`attributes[]`), пустой список скрывает секцию целиком;
- карточка товара (этап 4.3): `ProductGallery` — главное фото с alt «товар — фото N из M»,
  миниатюры-кнопки, стрелки ←/→ с клавиатуры, zoom в диалоге (`role="dialog"`, Esc закрывает);
  `ShareButton` — нативное меню или копирование ссылки; `ProductJsonLd` + `seo.ts` — граф
  `Product/Offer/Brand/BreadcrumbList`; `product-format.ts` — подписи продавца и диапазона дат;
  `queries.ts` — «Ещё от бренда» (`listProducts({ shop, limit: 5 })` без текущего товара) и метка
  редакции (`GET /api/collections/product/:productId`); блоки «Доставка» и «Бренд» показывают
  диапазон дат, стоимость, самовывоз, юрлицо, страну, значок проверки с пояснением, возврат и
  производство; для `ONE_OF_A_KIND` — предупреждение «резерв действует только во время оплаты»;
  ложной срочности нет: остаток только реальный (`§3.3`);
- режимы наличия (этап 2.1): `ProductAvailabilityFields` — select режима и поля только его
  (дни изготовления, дата предзаказа, тираж); `features/seller/availability.ts` валидирует их
  до запроса и строит бейдж плитки («под заказ 5–7 дн.», «предзаказ», «1 из 1», «тираж»);
  на карточке подпись и дата отправки приходят с сервера (`availability`), кнопка «В корзину»
  блокируется при `canBuyNow = false`;
- раздел «Покупатели» (`/admin/buyers`, роли `ADMIN`/`MODERATOR`, этап 5 «Демо v2»): поиск по
  email, фильтры статуса и роли, список с keyset-пагинацией, карточка (профиль, роли,
  последний вход) и блокировка/разблокировка через `ConfirmDialog` (кнопка только у `ADMIN`;
  модератор видит карточку без действия); ошибки `CANNOT_BLOCK_SELF`/`ACCOUNT_DELETED`
  показываются в диалоге, после смены статуса инвалидируются `['admin-accounts']` и
  `['admin-account', id]`;
- раздел «Заказы» (`/admin/orders`, роль `ADMIN`, этап 6 «Демо v2», только чтение): поиск по
  номеру, фильтры статуса и бренда (select из активных брендов), покупатель из query-параметра
  `buyerUserId` (ссылка «Заказы покупателя →» из карточки покупателя), список с
  keyset-пагинацией, карточка с позициями, суммами, доставкой/треком, историей и ссылками на
  бренд и покупателей; статус — через общий `OrderStatusBadge`, мутаций статусов и денег нет;
- подборки ARTIMA SELECTS собираются вручную в админке `/admin/collections` (вкладка
  «Подборки», роли `ADMIN`/`EDITOR`): поиск товаров, порядок, публикация; на главной баннер
  `ARTIMA SELECTS` показывается только при наличии опубликованных подборок, а чипы каталога
  «Метки» — это теги товаров, не подборки;
- `slug` товара генерирует сервер из названия (транслит, `-2` при занятости) — в форме создания
  поля нет, а `CreateProductInput.slug` необязателен;
- заявка бренда v2 (этап 3.1): `BrandApplicationForm` — мастер из 10 шагов (`ApplicationSteps`)
  с автосохранением черновика (`PUT /api/shops/me/application/draft`, пауза 1.5 с) и загрузкой
  фото портфолио; `422 APPLICATION_INCOMPLETE` открывает шаг с незаполненным полем и подсвечивает
  его; `ApplicationStatus` показывает стадию, сообщение куратора, лист ожидания, срок повторной
  подачи, переписку, отправку сообщения и отзыв заявки; `SellerPage` выбирает статус и мастер по
  стадии (`canEditApplication`); публичная страница `/for-brands/application/:token`
  (`PublicApplicationPage`, PUB-26) открывается без входа;
- очередь заявок и Brand 360 (этап 3.2): `/admin/applications` (`ApplicationQueuePage`, ADM-02) —
  фильтры этапа, риска и куратора, возраст заявки, категории, риск-бейджи и «Взять в работу»;
  `/admin/applications/:id` (`BrandReviewPage`, ADM-03) — блоки заявки (`ApplicationDetails`),
  переписка, чек-лист из 8 критериев, причина из словаря, шаблоны сообщения
  (`applicationTemplates.ts`), срок повторной подачи, история решений (`BrandEventItem`) и
  внутренние заметки (`BrandNotesSection`); `/admin/brands/:id` (`Brand360Page`, ADM-05) — профиль,
  заявка, онбординг-чек-лист, сводка товаров и заказов, история решений, заметки и действия
  жизненного цикла (`SUSPEND`/`REINSTATE`/`RECHECK`); `/admin/brands` ведёт на очередь заявок;
- обратная связь (этап 1 «Демо v2»): успех — тост из `ui/Toaster` (`useToast`, `role="status"`,
  `aria-live="polite"`), ошибки — `ErrorBox` (`role="alert"`); локальные «saved»-блоки не добавляем;
- статусные цвета заказов, предупреждений и успеха — только токены `--color-status-*` из
  `styles.css`; сырые `amber-*`/`emerald-*`/`red-*` в разметке не используем;
- заголовки страниц: `label-micro` + `font-display text-3xl font-extrabold tracking-[-0.03em]`
  (эталон — `AccountProfilePage`, `AccountOrdersPage`), действия — `ui/Button`, контент — внутри
  `ui/Container`; в `AppLayout` есть skip-link к `<main id="main">`;
- поля форм: `label htmlFor`, `autoComplete`, `type="tel"`/`"url"`, inline-ошибка рядом с полем
  (`aria-invalid` + `aria-describedby`), фокус на первой ошибке (эталон — `CheckoutPage`,
  `AccountProfilePage`); у `<img>` — `width`/`height` и `loading="lazy"` для CLS;
- типы ответов синхронизируются с бэкендом **вручную** (`src/api/*-types.ts`), OpenAPI в MVP нет;
- ошибки приходят конвертом `{ code, message, details?, requestId }` → `ApiError`
  (`src/api/client.ts`); полный контракт — `docs/API.md`;
- деньги — только копейки (`*Minor`), форматирование — `src/lib/money.ts`;
- вход — `httpOnly` cookie `access_token`; в dev cookie same-origin за счёт прокси, в проде
  фронт и API должны жить на одном сайте за reverse proxy;
- после создания мастерской сервер перевыпускает cookie с ролью `SELLER`, интерфейс
  инвалидирует `/api/auth/me`.

## SEO, OG и доступность (этап 4.7)

- `lib/seo.ts` — чистые правила: `pageTitle` («{название} — ARTIMA»), `truncateDescription`
  (схлопывает пробелы, режет по слову до 160 символов), `absoluteUrl`, `buildSeoHead`
  (`title`, `description`, `canonical`, `robots`, Open Graph, Twitter Card);
- `ui/Seo.tsx` — компонент-невидимка: применяет теги к `<head>` (обновляет существующие из
  `index.html`, а не дублирует), при размонтировании возвращает прежние значения. Используется
  на главной, листинге (`ListingPage`), карточке товара, бренде, подборке, поиске, директории,
  новинках, категориях, «похожих», архиве, информационных разделах и системных экранах;
- canonical: у раздела — адрес без фильтров (`location.pathname`), у товара — `/p/{slug}-{id}`,
  у бренда — `/b/{slug}`, у подборки — `/selects/{slug}`; у поиска и системных экранов canonical
  не ставится;
- `noindex, follow` — низкоценные страницы: листинг с любым фильтром, сортировкой или меткой,
  `/brands` и `/selects` с фильтрами, `/search`, `/tag/{tag}`, `/p/{slug}-{id}/similar`, архив,
  системные экраны (404/410/403/429/500/503/офлайн);
- OG-превью: `og:title`, `og:description`, `og:image` (первое фото товара/обложка бренда/первое
  фото подборки), `og:type` (`product` у карточки), `og:url`, `og:site_name`, `twitter:card`
  (`summary_large_image` с картинкой). Теги формируются на клиенте: соцсети без JS увидят
  только `index.html` — серверный пререндер остаётся этапу 15.3;
- `sitemap.xml` и `robots.txt` отдаёт API (`GET /api/sitemap.xml`, `/api/robots.txt`), на стенде
  их проксирует reverse proxy (`docs/DEPLOYMENT.md` §5);
- `prefers-reduced-motion: reduce` в `styles.css` отключает анимации, переходы и плавную
  прокрутку целиком (бегущая строка, тосты, hover-зум плиток);
- контраст: `--color-signal-strong` (`#c22a08`) — AA-вариант сигнального красного для текста
  на бумаге (5.1:1) и белого текста на красной плашке (5.8:1); `--color-signal` (`#e8320c`,
  ADR-0002) остаётся для декоративных заливок — точка логотипа, овал hero, полоса тоста;
- доступность: skip-link первой остановкой `Tab`, земли `header`/`nav`/`main#main`/`footer`,
  `aria-current="page"` у активного раздела и подкатегории, `aria-label` с количеством у корзины,
  `role="status"` у сообщений об успехе, скрытый `h2` перед плитками листинга/поиска/подборки
  (плитки — `h3`), ловушка `Tab` и возврат фокуса в zoom галереи. Чек-лист аудита —
  `docs/DEMO.md` §8.22.

## Чего в UI пока нет

- реальной оплаты: `/pay/sbp` и `/dev/pay` — заглушки, деньги не списываются;
- Journal, страницы помощи с статьями и правовые тексты — соответствующих API нет: маршруты
  открывают информационные `SectionPage` (этапы 11.1, 12.2, 12.3);
- аналитики магазина в кабинете бренда — этап 5 «Кабинетов v1» отложен решением 2026-12-27;
- раздела «Возвраты» в заказах: `REFUNDED` пока не достигается, деньги и возвраты — вне текущего цикла.

Текущее состояние и активный этап — [`docs/STATUS.md`](../../docs/STATUS.md);
активный план — [`docs/product/product-map-plan-v1.md`](../../docs/product/product-map-plan-v1.md).

## Этапы переделки дизайна

Этап 1 (сделан): дизайн-токены, UI-кит, новый `AppLayout`, главная `/`, каталог на `/catalog`,
новые плитки товара и быстрый «В корзину».
Этап 1.1 (сделан): фото-плейсхолдеры в `public/design/` (hero, обложки категорий, баннеры,
пул товаров) и подключение их в hero/баннеры/плитки; демо-сид переведён с `picsum.photos`
на локальные файлы.
Центр аккаунта (`/account/*`), кабинет бренда (`/seller`, `/seller/orders`) и
пространства брендов (`/brands`, `/shops/:slug`) переведены на новую визуальную систему.
Дальнейшая разработка идёт по плану «Кабинеты v1» (`docs/product/cabinets-v1-plan.md`).

## Тесты

`vitest` + `jsdom` (Testing Library): деньги и конверт ошибок, query string листинга,
SEO и OG (`lib/seo.test.ts`, `ui/Seo.test.tsx`, canonical и `noindex` в `CategoryPage.test.tsx`
и `ProductPage.test.tsx`), доступность каркаса (`AppLayout.a11y.test.tsx`) и галереи
(`ProductGallery.test.tsx`),
главная (`HomePage`), быстрый add-to-cart (`QuickAddButton`), страницы каталога, товара,
корзины, checkout, редактирование товара, личный кабинет (`AccountLayout`, `AccountProfilePage`,
`AccountOrdersPage`, `AccountReviewsPage`) и роли, действия жизненного цикла товара,
избранное и подписки (`FavoriteButton`, `FollowButton`, `AccountFavoritesPage`,
`AccountBrandsPage`),
отзывы (`ReviewsBlock`, `ReviewsPage`), категории (`CategoriesPage`), покупатели (`BuyersPage`), заказы (`AdminOrdersPage`), диалог подтверждения (`ConfirmDialog`), рекомендации, адреса (`AddressesPage`), подборки (`AddToCollectionButton`), уведомления (`NotificationsPage`), таксономия (`TaxonomyPage`, `taxonomy.test.ts`, `applicable.test.ts`, `draft.test.ts`), наличие и характеристики (`availability.test.ts`, `ProductAttributesFields`), ответы бренда (`SellerReviewsPage`), системные состояния (`SystemFlagsProvider`, `SystemPage`, `systemCodeFor`, `SystemErrorPage`), `CookieConsent`, `Breadcrumbs`/`SkipLink`, публичные адреса и редиректы (`paths.test.ts`, `LegacyRedirects`, `slugId`), страницы категории, поиска и условий бренда, `shortCategoryName`, `isNewProduct`. Запросы подменяются через `vi.mock`
модулей `src/api` (MSW не используется).


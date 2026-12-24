# «Демо v2» · Этап 1 — UI-фундамент: стиль, уведомления, доступность

**Дата:** 2026-12-24. **Статус:** закрыт по коду и автоматическим проверкам; ручной браузерный
прогон (375 px, клавиатура) — по чек-листу `docs/DEMO.md` §4.8.
**План:** [`docs/product/demo-v2-plan.md`](../../product/demo-v2-plan.md), раздел «Этап 1».

## Что сделано

1. **Единый слой уведомлений.** Новый `apps/web/src/ui/Toaster.tsx`: `ToastProvider` + `useToast`
   (`success`/`info`), `role="status"`, `aria-live="polite"`, автоскрытие 4 с, не больше трёх
   одновременно, кнопка закрытия, `prefers-reduced-motion` отключает выезд. Провайдер подключён
   в `App.tsx` (роуты вынесены в `AppRoutes`). Вне провайдера (изолированные тесты) `useToast`
   возвращает no-op и не роняет рендер. Локальные «saved»-блоки заменены тостами в
   `ProductForm`, `ProfilePage`, `StaffPage`, `CollectionsPage`, `ShopSettingsForm`,
   `ProductEditForm`.
2. **Типографика и кнопки.** `CartPage`, `CheckoutPage`, `OrderPage`, `SellerOrdersPage`,
   `ProductPage`, `ShopPage`, `SbpPayPage`, `DevPayPage` приведены к масштабу
   `label-micro` + `font-display text-3xl font-extrabold tracking-[-0.03em]`; самописные кнопки
   заменены на `ui/Button`/`buttonClass`; цены и номера — `tabular-nums`. В `AppLayout`
   `<main>` переведён на `ui/Container`, добавлен skip-link к `<main id="main">`.
3. **Статусные цвета в токены.** В `styles.css` добавлены
   `--color-status-{pending,info,progress,success,muted}-{bg,border,text}`. На них переведены
   `orders/status.ts`, плашки недоступных товаров (`CartPage`, `CheckoutPage`), degraded-поиск
   (`CatalogPage`), баннер оплаты (`OrderPage`, `SbpPayPage`), ошибка загрузки (`ImageUploader` —
   `text-signal`), сообщение «Товар в корзине» (`ProductPage`).
4. **Изображения без CLS.** `width`/`height` и `decoding="async"` добавлены в `ProductTile`,
   `CategoryStrip`, `Hero`, `ShopPage`, `BrandsPage`, `CartPage`, `OrderPage`, `OrderListPage`,
   `ProductPage`, `ImageUploader`.
5. **Доступность форм.** `CheckoutPage` переведён на react-hook-form + zod: `autocomplete`,
   `type="tel"`, inline-ошибки с `aria-invalid`/`aria-describedby`, фокус на первой ошибке
   (контакты и адрес доставки). `ProfilePage` — zod-схема, зеркальная `update-profile.dto.ts`,
   inline-ошибки и фокус. `BrandApplicationForm` — inline-ошибки по полям, фокус на первой,
   `autocomplete`/`spellCheck`. `ShopSettingsForm` — `type="url"`, `type="tel"`, `autocomplete`.
6. **Состояния «Похожие товары».** В `ProductPage` блок всегда рендерит заголовок и показывает
   `ProductGridLoading` → `ErrorBox` / `EmptyState` / сетку (по образцу `FeaturedProducts`).
7. **Тесты.** Новый `ui/Toaster.test.tsx` (4 теста); `ProductPage.test.tsx` (+2: пустое состояние
   и ошибка похожих); `CheckoutPage.test.tsx` (+1: inline-ошибка имени, фокус, API не вызван);
   `ProfilePage.test.tsx` (+1: inline-ошибка телефона, `type=tel`, `autocomplete=tel`).
8. **Документация.** В `apps/web/README.md` зафиксированы правила: тост vs `ErrorBox`, статусные
   токены, масштаб заголовков, `Container`/skip-link, правила полей форм и изображений.

## Файлы

Созданы:
- `apps/web/src/ui/Toaster.tsx`
- `apps/web/src/ui/Toaster.test.tsx`
- `docs/history/dev_stages/demo-v2-stage1.md` (этот отчёт)

Изменены (web):
- `app/App.tsx`, `app/AppLayout.tsx`, `styles.css`
- `features/cart/CartPage.tsx`
- `features/orders/CheckoutPage.tsx`, `OrderPage.tsx`, `OrderListPage.tsx`,
  `SellerOrdersPage.tsx`, `SbpPayPage.tsx`, `DevPayPage.tsx`, `status.ts`
- `features/product/ProductPage.tsx`
- `features/shop/ShopPage.tsx`, `BrandsPage.tsx`
- `features/home/Hero.tsx`, `CategoryStrip.tsx`
- `features/catalog/CatalogPage.tsx`, `ProductTile.tsx`
- `features/profile/ProfilePage.tsx`
- `features/seller/ProductForm.tsx`, `ProductEditForm.tsx`, `ShopSettingsForm.tsx`,
  `BrandApplicationForm.tsx`, `ImageUploader.tsx`
- `features/admin/StaffPage.tsx`, `CollectionsPage.tsx`
- тесты: `features/product/ProductPage.test.tsx`, `features/orders/CheckoutPage.test.tsx`,
  `features/profile/ProfilePage.test.tsx`

Документация: `apps/web/README.md`, `docs/product/demo-v2-plan.md`,
`docs/history/dev_stages/README.md`.

## Решения

- **`useToast` без провайдера — no-op.** Страницы рендерятся в тестах изолированно; бросать
  исключение значило бы обернуть все существующие тесты. Провайдер гарантирован в `App`.
- **Имена токенов** `--color-status-<tone>-{bg,border,text}`: Tailwind 4 генерирует
  `bg-status-*`, `border-status-*`, `text-status-*` без новых зависимостей.
- **`AppRoutes`** вынесен отдельной функцией, чтобы не переиндентировать 150 строк роутов.
- **Фокус на адресе доставки** — через `id` поля и `focus()` в обработчике (не в рендере):
  поля доставки управляются локальным состоянием по брендам, а не RHF.
- **`ProfilePage` не блокирует отправку пустых полей** (они означают «очистить»), проверяются
  только формат телефона и URL — как в API-DTO.

## Проверки

- Baseline-прогон `npm run check:all`, запущенный в начале этапа, пересекся с правками и
  упал на промежуточном состоянии (`useToast` ещё не был использован) — как «чистый baseline»
  не показателен; итоговые прогоны ниже.
- `npm run check:all` — **exit 0** (api:check: eslint → depcruise → tsc → unit → e2e/integration;
  web:check: eslint → tsc → vitest).
- После финальной правки `App.tsx` (вынос `AppRoutes`):
  - `npm run web:check` — зелёный: **33 test files / 110 tests passed**;
  - `npm run web:build` — успешно; предупреждение Vite о чанке > 500 kB (616.83 kB / 174.81 kB
    gzip) — существовавшее ограничение сборки, не ошибка;
  - `npm run api:build` — exit 0;
  - статусные токены присутствуют в собранном CSS (`apps/web/dist/assets/*.css`).

## Ограничения и риски

- ручной браузерный прогон 375 px / клавиатура в этом окружении не выполнялся: чек-лист
  `docs/DEMO.md` §4.8 нужно пройти на живом стенде;
- тосты показываются поверх контента (`z-50`), на мобильном занимают всю ширину низа экрана —
  при длинных сообщениях проверить перекрытие ключевых кнопок вручную;
- `CheckoutPage`: подстановка контактов из профиля происходит один раз (первый ответ профиля) и
  не затирает введённое; при смене аккаунта без перезагрузки страница перемонтируется роутером;
- этап 2 (кабинет бренда: галерея, медиа, seller-заказы) не начат.

## Следующий шаг

Этап 2 — «Кабинет бренда: медиа, категория и заказы продавца»
(`docs/product/demo-v2-plan.md`, раздел «Этап 2»).

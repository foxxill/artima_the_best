# «Кабинеты v1» — этап 7: планирование публикаций

**Дата:** 2026-12-27.
**План:** [`docs/product/cabinets-v1-plan.md`](../../product/cabinets-v1-plan.md), этап 7.
**Статус:** закрыт — миграция применена, unit + e2e + web-проверки зелёные.

## 1. Что сделано

- `catalog.Product.scheduledPublishAt` + индекс `(status, scheduledPublishAt)`
  (миграция `20261227140000_product_publish_schedule`);
- домен: `ProductWithVariants.scheduledPublishAt`, порты
  `setScheduledPublishAt(shopId, productId, date|null)` и `listScheduledDue(now, limit)`;
- `SellerCatalogService.scheduleProduct`: активный бренд (`412 SHOP_NOT_ACTIVE`), только
  `DRAFT` (`412 INVALID_STATUS_TRANSITION`), дата в будущем и ≤ 90 дней
  (`422 VALIDATION_ERROR`); `cancelSchedule` идемпотентен, чужой/неизвестный товар — `404`;
- `SellerCatalogService.publishScheduled(now, limit)`: очередь ≤ 50, бренд `ACTIVE` и не
  скрыт, `priceFromMinor` по активным вариантам, публикация через тот же `publish` в
  транзакции + `applySearch`; ошибка по товару логируется и не обрывает пачку, неактивный
  бренд оставляет дату для следующего тика;
- `ProductPublishWorker`: `setInterval` 60 с, `unref()`, флаг
  `PRODUCT_PUBLISH_WORKER_ENABLED` (по умолчанию `true`), метод `runOnce()` для тестов;
- API: `POST /api/seller/products/:id/schedule` (`201`, тело `{ publishAt }`) и
  `DELETE /api/seller/products/:id/schedule` (`204`);
- публикация (`publish`) и любая смена статуса (`setStatus`) обнуляют `scheduledPublishAt`:
  расписание не «висит» на опубликованном или архивном товаре;
- web: `api/seller.ts` (`scheduleProductPublish`, `cancelProductSchedule`), хуки
  `useScheduleProduct`/`useCancelProductSchedule`, блок «Отложенная публикация» в
  `ProductEditForm` (только черновик) с `datetime-local`, кнопкой снятия и строкой
  «Запланировано: …», бейдж «Запланирован» в `SellerProducts`.

## 2. Файлы

Созданы:

- `apps/api/prisma/migrations/20261227140000_product_publish_schedule/migration.sql`;
- `apps/api/src/modules/catalog/application/dto/schedule-product.dto.ts`;
- `apps/api/src/modules/catalog/application/product-publish.worker.ts` (+ `.spec.ts`);
- `apps/api/test/e2e/product-schedule.e2e-spec.ts`.

Изменены:

- `apps/api/prisma/schema/catalog.prisma`, `apps/api/src/modules/catalog/domain/product.entity.ts`,
  `domain/product.repository.ts`, `infrastructure/prisma-product.repository.ts`,
  `application/seller-catalog.service.ts` (+ spec), `presentation/seller-catalog.controller.ts`,
  `catalog.module.ts`;
- `apps/api/src/shared/kernel/config/index.ts`, `apps/api/.env.example`, `apps/api/test/env.ts`,
  `.github/workflows/ci.yml`;
- `apps/web/src/api/types.ts`, `apps/web/src/api/seller.ts`,
  `apps/web/src/features/seller/queries.ts`, `ProductEditForm.tsx` (+ test),
  `SellerProducts.tsx` (+ test), фикстуры в `AdminProductsPage.test.tsx`,
  `ProductForm.test.tsx`;
- `docs/API.md`, `apps/web/README.md`.

## 3. Решения

- **Логика публикации — в сервисе, а не в воркере.** Воркер остаётся тонким (таймер,
  логирование), правила берутся из того же `publish` + `applySearch`, что и у ручной
  публикации: иначе две реализации расчёта `priceFromMinor` разъехались бы.
- **Неактивный бренд не снимает дату.** Публикация возобновится сама после возврата
  `ACTIVE`; иначе бренд терял бы расписание из-за приостановки.
- **`scheduledPublishAt` не отдаётся публично.** Карточка и листинг формируют ответ явно,
  поэтому поле не утекло в витрину; в e2e проверяется только ответ кабинета.
- **Снятие любой сменой статуса.** Отмена/архив/ручная публикация обнуляют дату в
  репозитории, а не в сервисе: правило одно для всех путей.
- **UI — отдельная секция формы.** Планирование не входит в PATCH товара: иначе
  сохранение формы перезаписывало бы дату и валидация даты смешивалась бы с полями.

## 4. Проверки

- API unit: `seller-catalog.service.spec.ts` +7 (расписание, окно 90 дней, не черновик,
  неактивный бренд, снятие, чужой товар, тик с активным/неактивным брендом и без вариантов),
  `product-publish.worker.spec.ts` — 3 (тик, ошибка сервиса, выключенный флаг);
- e2e `product-schedule.e2e-spec.ts` — 8 сценариев (401/403, постановка и перезапись даты,
  идемпотентное снятие, 422 на прошлое/91 день/мусор, снятие при публикации, 412 на
  опубликованном, 404 на чужом и несуществующем, 412 при `SUSPENDED`);
- web: `ProductEditForm.test.tsx` +3 (планирование, показ и снятие, отсутствие блока у
  опубликованного); `SellerProducts.test.tsx` — бейдж;
- `npm run check -w art-shop-backend` и `npm run web:check` — зелёные.

## 5. Ограничения

- Планирование доступно только для черновика; «переопубликовать в дату» для снятого с
  публикации товара не поддерживается (нужен отдельный продуктовый вопрос).
- Воркер не распределён: несколько инстансов API могут взять один и тот же товар, но
  `publish` идемпотентен по статусу (повторная публикация даёт тот же результат и цену).
- Часовой пояс UI — локальный браузера; сервер сравнивает момент времени.
- Уведомление бренду о состоявшейся отложенной публикации не отправляется
  (в `notifications` нет такого типа — кандидат в следующий цикл).

## 6. Следующий шаг

Этап «Кабинеты v1» закрыт, кроме отложенной аналитики (этап 5, решение от 2026-12-27).
Далее — цикл 2 программы продуктовой карты (листинг: новый листинг, сортировка, фильтры) по
[`docs/product/product-map-plan-v1.md`](../../product/product-map-plan-v1.md).

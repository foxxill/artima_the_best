# Программа продуктовой карты · цикл 5 · этап 5.4: приватность AI и история

**Дата:** 2026-12-29.
**План:** [`docs/product/product-map-plan-v1.md`](../../product/product-map-plan-v1.md), §4.7.4.
**Статус:** закрыт — вошедший видит и удаляет свою историю AI (запросы и референсы),
удаление уносит файл и производный вектор; согласие на обучение моделей — opt-in и по
умолчанию выключено; гостю история недоступна, бренды референсы не видят.

## 1. Что сделано

### 1.1 Данные

- Миграция `ai_quality_privacy` (общая с этапом 5.3): `ai.SearchQuery.userId` (владелец
  истории, индекс), `identity.Account.aiTrainingOptIn` (`NULL` — выбор не сделан, действует
  значение из конфига).

### 1.2 API

- **`GET /api/me/ai-history`** (`AI-F17`, `ACC-22`, §6.4): `{ items, aiTrainingOptIn,
  retentionDays }` — запросы (`kind: QUERY`: `query`, `normalized`, `intent`) и референсы
  (`kind: IMAGE`: `refId`, признаки кадра) свежими первыми, до 50 элементов; только для
  вошедшего (гостю `401 UNAUTHORIZED`).
- **`DELETE /api/me/ai-history`** → `204`: удаляет запросы пользователя и все его референсы
  вместе с вектором, привязкой `media.MediaUsage` и файлом `media/private/*`.
- **`DELETE /api/me/ai-history/:id`** → `204`: один элемент (запрос или референс); чужой или
  неизвестный — `404 AI_HISTORY_NOT_FOUND` (неотличимо от несуществующего).
- **`PATCH /api/me/privacy/ai-training`** `{ optIn: boolean }` → `{ aiTrainingOptIn }`:
  согласие на обучение моделей (`ACC-20`), по умолчанию выключено.
- **Атрибуция запросов**: `GET /api/search` под `OptionalAuthGuard` — вошедшему запрос
  пишется с `userId` и TTL `AI_HISTORY_TTL_DAYS` (180 дней), гостю — без владельца и с
  `AI_SEARCH_QUERY_TTL_DAYS` (30). Референс вошедшего живёт `AI_HISTORY_TTL_DAYS`, гостя —
  `AI_IMAGE_REFERENCE_TTL_DAYS` (30).
- **Сервис**: `AiHistoryService` (`getHistory`, `deleteAll`, `deleteItem`, `setTrainingOptIn`);
  `AuthService.getAiTrainingOptIn` / `setAiTrainingOptIn` (identity, публичный контракт);
  репозиторий: `findUserSearchQueries`, `deleteUserSearchQueries`, `deleteUserSearchQuery`,
  `findUserImageReferences`.
- **Конфиг**: `AI_HISTORY_TTL_DAYS` (180), `AI_TRAINING_OPT_IN_DEFAULT` (`false`) — `D-15`.

### 1.3 Web

- `api/ai-history.ts`: `getAiHistory`, `deleteAiHistory`, `deleteAiHistoryItem`,
  `setAiTrainingOptIn`, типы `AiHistoryView`/`AiHistoryItem`.
- `/account/ai-history` (`AiHistoryPage`): запросы и фото поиска, «Повторить поиск»,
  «Открыть выдачу», «Удалить» у элемента, «Удалить всю историю», переключатель согласия на
  обучение (по умолчанию выключен), сроки хранения; вкладка «История AI» в `AccountLayout`.

## 2. Файлы

Созданы:

- `apps/api/src/modules/search/application/ai-history.service.ts` (+ `.spec.ts`),
  `application/dto/ai-history.dto.ts`;
- `apps/api/src/modules/search/presentation/me-ai-history.controller.ts`;
- `apps/api/test/e2e/ai-history.e2e-spec.ts`;
- `apps/web/src/api/ai-history.ts`, `features/account/AiHistoryPage.tsx` (+ `.test.tsx`);
- `docs/history/dev_stages/product-map-c5-s4.md` (этот отчёт).

Изменены: `apps/api/prisma/schema/{ai,identity}.prisma`;
`identity/{index.ts,application/auth.service.ts,domain/account.repository.ts,
infrastructure/prisma-account.repository.ts}`;
`search/{index.ts,search.module.ts,application/search.service.ts,application/visual-search.service.ts,
application/visual-search.service.spec.ts,domain/search.repository.ts,
infrastructure/prisma-search.repository.ts,presentation/search.controller.ts}`;
`shared/kernel/config/index.ts`; `apps/api/.env.example`;
`apps/web/src/api/search-types.ts`, `apps/web/src/app/App.tsx`,
`apps/web/src/features/account/AccountLayout.tsx`;
документация: `docs/API.md`, `docs/DATA-MODEL.md`, `docs/ARCHITECTURE.md`, `docs/DEPLOYMENT.md`,
`docs/TESTING.md`, `docs/DEMO.md`, `apps/web/README.md`, `docs/STATUS.md`,
`docs/product/product-map-plan-v1.md`, `docs/history/dev_stages/README.md`,
`.cline/skills/artima-development/references/artima-repo-facts.md`.

## 3. Решения

- **История — это `ai.SearchQuery` и `ai.ImageReference` с `userId`.** Отдельной таблицы
  истории нет: запросы и референсы уже хранятся с TTL, добавлена только привязка к владельцу.
  Гость истории не имеет — его запросы и референсы живут по гостевым TTL и без `userId`.
- **Согласие на обучение — `NULL` = «не выбирал».** `Account.aiTrainingOptIn` допускает
  `NULL`, и тогда действует `AI_TRAINING_OPT_IN_DEFAULT` (`false`): значение по умолчанию
  меняется конфигом без миграции, а явный выбор пользователя всегда перекрывает конфиг.
- **Удаление — через `MediaService`.** `AiHistoryService` не трогает файлы сам: строка
  референса (с вектором), привязка `media.MediaUsage` и файл удаляются теми же вызовами, что
  и в визуальном поиске (`deleteImageReference`, `detachReferenceMedia`, `deleteReference`).
- **Чужой референс — `404`.** `DELETE /api/me/ai-history/:id` и `GET /api/search/image/:refId`
  не раскрывают существование чужого референса; бренды референсы не видят по построению
  (владелец проверяется в сервисе, а не в SQL).

## 4. Заглушки

- `D-15` (сроки и согласие): TTL истории вошедшего 180 дней и opt-in по умолчанию выключен —
  гипотеза до юридического решения (`LEG-03` — текст политики, этап 12.3).
- Обучение моделей на данных пользователя не реализовано: согласие только фиксируется
  (`ACC-20`), пайплайна обучения нет.

## 5. Проверки

- `npm run prisma:validate` — схема валидна; миграция `ai_quality_privacy` применена к
  `art_shop` и к `art_shop_test`.
- `npm run test:unit -w art-shop-backend -- src/modules/search` — 21 файл / 130 тестов зелёные
  (включая `ai-history.service.spec.ts` — 7).
- `npm run test:e2e -w art-shop-backend -- test/e2e/ai-history.e2e-spec.ts` — 6 тестов зелёные.
- `npm run web:check` — зелёный: eslint, tsc, vitest (включая `AiHistoryPage.test.tsx` — 3).
- `npm run api:check` — зелёный (eslint, depcruise, tsc, unit, e2e/integration).

## 6. Ограничения и риски

- История запросов ограничена 50 последними элементами в ответе (`GET /api/me/ai-history`);
  пагинации нет — для обзора и удаления этого достаточно.
- Обратная связь (`ai.SearchFeedback`) при удалении истории не удаляется: это агрегированные
  метрики качества, а не история поиска; при необходимости удаления по субъекту — этап 13.2.
- Гость не может посмотреть историю даже текущей сессии: референсы доступны только по
  `refId` из адреса (`/search?image={refId}`), запросы — нет.
- Ручной сценарий `DEMO.md` §8.25 добавлен; визуальная проверка — на стенде.

## 7. Следующий шаг

Цикл 5 «ARTIMA AI» закрыт. Следующий — цикл 6 «Корзина, checkout, платёж», этап 6.1
«Гостевая корзина, mini-cart, валидация».

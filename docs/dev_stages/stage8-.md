# Демо поднято и проверено

> **Исторический снимок до Gate 0.** Парольный вход и демо-СБП описаны в `stage9.md`;
> утверждение «пароля нет» ниже больше не актуально.

## Что сейчас работает

| Компонент | Адрес / состояние |
|---|---|
| Postgres 18 + pgvector | `art_shop_pg`, порт `5433` |
| API | `http://localhost:3000`, `/api/health/ready` = `ok` |
| Web | `http://localhost:5173` |
| S3 | `http://localhost:9000` — fallback `s3rver` |
| Данные | 3 мастерских, **30 товаров** |
| Векторы | **30 документов / 30 векторов / 30 `DONE`** |

### Почему S3 — s3rver, а не MinIO

Docker Hub и Quay в этом окружении не отдают MinIO-образ:

- `minio/minio` → `pull access denied`;
- `quay.io/minio/minio` → `401`;
- `dl.min.io` → `410`.

Поэтому для локального демо поднят S3-совместимый `s3rver` вне репозитория. Он уже запущен, бакет `art-shop` и CORS настроены. Подробности и команда перезапуска — в `docs/DEMO.md`.

Если появится доступ к реестру, `docker-compose.yml` уже содержит MinIO; в `.env` нужно будет вернуть креды `art-shop` / `art-shop-secret`.

## Что проверено вживую

- `npm run seed:demo` → 30 товаров;
- `npm run embeddings:backfill` → 30/30 `DONE`;
- `npm run media:init` → бакет и CORS созданы, `PutBucketPolicy` для эмулятора пропущен;
- загрузка фото: `intent → PUT → complete` → `READY`, `full/thumb` отдаются как `image/webp` (`200`);
- привязка media к товару через `PATCH /api/seller/products/:id` работает;
- тестовый товар после проверки возвращён к исходным `picsum`-изображениям;
- Vite-прокси `/api` работает, `dev-login` через `:5173` выставляет cookie;
- сквозной заказ:
  - checkout → `COMPLETED`;
  - заказ `HM-2026-000001` → `PAID`;
  - повтор с тем же `Idempotency-Key` вернул тот же заказ;
  - seller ship → `SHIPPED`;
  - buyer complete → `COMPLETED`;
- `npm run smoke:stage1` и `npm run smoke:stage2` — зелёные;
- `npm run check:all` — **OK**: 174 unit, 90 e2e/integration, 24 web.

## Аккаунты для демо

| Роль | Email |
|---|---|
| Покупатель | любой новый, например `demo.buyer@example.com` |
| Керамика | `demo.keramika@example.com` |
| Текстиль | `demo.tkachestvo@example.com` |
| Свечи | `demo.svechi@example.com` |

Пароля нет — это `AUTH_MODE=dev`.

## Что изменено в репозитории

Добавлен `docs/DEMO.md` — runbook на 10–15 минут: запуск, аккаунты, маршрут показа, проверка медиа, reset и fallback-сценарии.

Также обновлены:

- `README.md` — ссылка на demo-runbook;
- `docs/DEPLOYMENT.md` — fallback при недоступном Docker-реестре;
- `docs/TROUBLESHOOTING.md` — ошибка `pull access denied`/`401` для MinIO;
- `apps/api/scripts/media-init.mjs` — `S3_EMULATOR=true` не роняет `media:init` на `PutBucketPolicy`;
- `apps/api/.env.example` — комментарий про S3-эмулятор;
- `docker-compose.yml` — MinIO через `quay.io/minio/minio`.

Предыдущий аудит уже в коммите `fde6ebe`; последние demo-правки — **не закоммичены**.

## Демо-маршрут

Открыть `http://localhost:5173`:

1. каталог и фильтры;
2. поиск;
3. карточка → «похожие» → корзина;
4. checkout;
5. заказ;
6. вход мастером → `/seller` (редактирование товара, настройки, загрузка фото);
7. `/seller/orders` → отправка;
8. покупатель → `/orders` → получение.

Ограничения, которые не нужно обещать на демо: редактирование галереи после создания, снятие с публикации/архив, реальные платежи и production-авторизация. Они зафиксированы в `docs/ROADMAP.md`.
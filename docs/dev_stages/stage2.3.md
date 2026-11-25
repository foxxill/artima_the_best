Этап 2.3 (медиа) готов: фото товара грузится напрямую в S3/MinIO по presigned URL, сервер
проверяет реальный формат, перекодирует в webp и хранит галерею в `ProductImage`. Фронт умеет
загружать файлы в кабинете мастера. Проверено на живой БД и `sharp`: **108 unit**, **43 e2e/integration**,
`web:check` — 11 тестов.

## Что создано

```
prisma/schema/media.prisma
prisma/schema/catalog.prisma                      # + ProductImage
prisma/migrations/20261125025709_media_assets_product_images/migration.sql
scripts/media-init.mjs                            # бакет, CORS, публичное чтение производных

src/shared/kernel/storage/object-storage.ts       # порт хранилища
src/shared/storage/s3-object-storage.ts           # S3/MinIO адаптер (ленивый клиент)

src/modules/media/
  domain/{media.entity,media.repository,storage-key}.ts
  domain/ports/image-processor.port.ts
  application/{media.service}.ts + dto/upload-intent.dto.ts
  infrastructure/{prisma-media.repository,sharp-image-processor}.ts
  presentation/media.controller.ts
  media.module.ts  index.ts

apps/web/src/api/media.ts                         # intent → PUT → complete
apps/web/src/features/seller/ImageUploader.tsx    # превью, порядок, обложка, удаление
test/support/in-memory-object-storage.ts          # S3-заменитель для тестов
test/e2e/media.e2e-spec.ts
```

## DoD этапа 2.3

| Требование | Результат |
|---|---|
| Файл не идёт через API | ✅ `POST /api/media/uploads` → `uploadUrl`, браузер делает `PUT` в S3, затем `POST /api/media/:id/complete` |
| Формат проверяется по содержимому | ✅ `sharp.metadata()`; JPEG/PNG/WebP/AVIF; SVG и мусор → `422 MEDIA_INVALID_IMAGE` |
| Производные и приватность | ✅ `full` ≤ 2000 px, `card` 800, `thumb` 320 в webp; исходник удаляется после `READY` (EXIF не раздаётся) |
| Товар принимает загруженные фото | ✅ `imageMediaIds` + `imageUrls`, порядок = галерея, первый — обложка; `Product.imageUrls` — проекция |
| Чужой/неготовый файл отклоняется | ✅ `404 MEDIA_NOT_FOUND`, `422 MEDIA_NOT_READY`; товар не создаётся |
| Лимиты | ✅ 10 МБ (`413 MEDIA_TOO_LARGE`), 10 фото, TTL presigned `600` с |
| Существующие товары не сломаны | ✅ backfill: 18 строк `ProductImage` из 9 демо-товаров; `imageUrls`-ссылки работают как legacy |

## Решения, принятые при реализации

1. **Presigned upload, а не `multipart` через API.** Фото не идёт через Nest и не упирается в лимит
   тела; API выдаёт подпись (`content-type` входит в неё) и подтверждает файл.
2. **`media` — отдельный модуль.** Он не знает про товары; связь хранит `catalog.ProductImage`
   (`mediaId` без `@relation`). `catalog` не читает `media.*`: URL приходят через
   `MediaService.getPublicUrls` (MVP §4).
3. **`Product.imageUrls` остался проекцией.** Листинг не джойнит `media`, веб и seed-demo не
   переписаны; источник истины — `ProductImage`. Внешние ссылки сохранены как legacy, иначе
   сломались бы уже созданные товары и e2e.
4. **Формат — по содержимому, без `file-type`.** `sharp.metadata()` и так читает реальный формат;
   лишняя зависимость не нужна. CHECK в БД: ровно одно из `mediaId`/`externalUrl`, одна обложка
   на товар (частичный уникальный индекс).
5. **Исходник удаляется после `READY`.** В хранилище остаются только webp-производные: EXIF,
   ICC и полиглоты не раздаются. Ключи разделены: `media/source/*` приватно, `media/public/*`
   публично.
6. **Ленивый S3-клиент.** Без `S3_*` приложение стартует, медиа-эндпоинты отвечают
   `503 MEDIA_UNAVAILABLE`; e2e и `api:check` не зависят от Docker (в тестах
   `InMemoryObjectStorage`).
7. **CORS — часть `media:init`.** Без правила `PUT` с `http://localhost:5173` браузерная загрузка
   падает молча; скрипт ставит CORS, бакет и публичную политику на `media/public/*`.

## Ограничения этапа

- Нет `DELETE /api/media/:id` и очистки «сирот» (`PENDING` старше часа): удаление и TTL-очистка —
  следующий подэтап (baseline §16.4 `SEARCH_QUERY`).
- Лимит размера проверяется на `complete` (`head` объекта): presigned `PUT` не ограничивает
  `content-length`. Для прода — bucket policy/размер объекта, здесь защита от последствий.
- `MediaPurpose` только `PRODUCT`: аватары и временные загрузки для поиска по фото — позже.
- Фронт: загрузка есть в создании товара; редактирование галереи в UI появится вместе с
  редактированием товара (API `PATCH` уже принимает `imageMediaIds`).
- Реальный MinIO в этом окружении поднять не удалось (registry запрещает pull): S3-адаптер
  проверен unit-тестом подписи presigned URL и path-style, сквозной сценарий — на in-memory
  хранилище. Перед продом нужен прогон `media:init` + загрузки на реальном бакете.
- `npm audit`: 3 high в `effect` через `@prisma/config` (CLI Prisma), не в новых зависимостях;
  «фикс» откатывает Prisma до 6.12 — не применяем.

## Проверки

| Проверка | Результат |
|---|---|
| `npm run api:check` | ✅ lint + depcruise (**156 модулей**, 0 нарушений) + `tsc` (src/test) + **108 unit** + **43 e2e/integration** |
| `npm run api:build` | ✅ Prisma generate + `tsc` |
| `npm run web:check` | ✅ ESLint + `tsc` + **11 тестов** (включая 3 шага загрузки) |
| Миграция | ✅ `20261125025709_media_assets_product_images`, backfill 18 строк, CHECK и частичный индекс на месте |
| Живой прогон | ✅ `node dist/main.js` без S3: `/api/health` = 200, логин = 200, `POST /api/media/uploads` = `503 MEDIA_UNAVAILABLE` (ленивый клиент, DI не падает) |

## Как пользоваться

```bash
docker run -d --name art_shop_minio -p 9000:9000 -p 9001:9001 \
  -e MINIO_ROOT_USER=art-shop -e MINIO_ROOT_PASSWORD=art-shop-secret \
  minio/minio server /data --console-address :9001
npm run media:init      # бакет + CORS + публичное чтение media/public/*
npm run dev             # кабинет мастера → «+ Загрузить фото»
```

Проверка контракта:

```bash
POST /api/media/uploads        { contentType, sizeBytes } → { mediaId, uploadUrl, expiresAt, maxBytes }
PUT  <uploadUrl>               body: файл, заголовок content-type из подписи
POST /api/media/:id/complete   → { id, status: "READY", width, height, urls: { full, card, thumb } }
POST /api/seller/products      { ..., imageMediaIds: ["<id>"], imageUrls: ["<legacy>"] }
```


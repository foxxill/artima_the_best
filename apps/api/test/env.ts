import 'dotenv/config';

/** Отдельная база: e2e не должны видеть данные из `art_shop` (dev). */
const DEFAULT_TEST_DATABASE_URL =
  'postgresql://postgres:postgres@localhost:5433/art_shop_test?schema=public';

process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? DEFAULT_TEST_DATABASE_URL;

/**
 * Медиа в тестах: адаптер подменяется на `InMemoryObjectStorage`, но конфиг должен
 * считать хранилище настроенным — иначе эндпоинты ответят `503 MEDIA_UNAVAILABLE`.
 */
process.env.S3_BUCKET ??= 'art-shop-test';
process.env.S3_ACCESS_KEY_ID ??= 'test-key';
process.env.S3_SECRET_ACCESS_KEY ??= 'test-secret';
process.env.MEDIA_PUBLIC_BASE_URL ??= 'https://media.test';


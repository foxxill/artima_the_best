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

/**
 * Тесты не ходят в сеть и не тратят токены: `.env` может содержать настоящий ключ
 * AITunnel, поэтому AI-переменные удаляются, воркер выключается, а провайдер
 * подменяется `FakeEmbeddingProvider` (MVP §11.2).
 */
delete process.env.AI_API_KEY;
delete process.env.AI_BASE_URL;
process.env.EMBEDDING_WORKER_ENABLED = 'false';

/** Заглушка оплаты в тестах подтверждает сразу, таймер не должен мешать прогону. */
process.env.PAYMENT_FAKE_MODE ??= 'auto';
process.env.PAYMENT_EXPIRY_WORKER_ENABLED = 'false';


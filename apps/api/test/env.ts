import 'dotenv/config';

/** Отдельная база: e2e не должны видеть данные из `art_shop` (dev). */
const DEFAULT_TEST_DATABASE_URL =
  'postgresql://postgres:postgres@localhost:5433/art_shop_test?schema=public';

process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? DEFAULT_TEST_DATABASE_URL;

/** .env может ещё содержать старый AUTH_DEV_JWT_SECRET — конфиг его понимает. */
process.env.JWT_ACCESS_SECRET ??=
  process.env.AUTH_DEV_JWT_SECRET ?? 'art-shop-test-jwt-secret-0123456789';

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

/**
 * Требование 2FA по ролям (этап 3.5) в тестах по умолчанию выключено: существующие
 * e2e админки и бренда не заводят 2FA каждому аккаунту. Спека этапа включает его
 * через `overrideProvider(APP_CONFIG)` со своим списком ролей.
 */
process.env.MFA_ENFORCED_ROLES = '';

/**
 * Заглушка оплаты в тестах подтверждает сразу, таймер не должен мешать прогону.
 * Явно перекрываем `.env` (там для демо может стоять manual/sbp).
 */
process.env.PAYMENT_PROVIDER = 'fake';
process.env.PAYMENT_FAKE_MODE = 'auto';
process.env.PAYMENT_FAKE_UI = 'dev';
process.env.PAYMENT_EXPIRY_WORKER_ENABLED = 'false';
/** Заглушка KYC (этап 3.3): в тестах подтверждает сразу; ручной режим включает свой файл. */
process.env.VERIFICATION_PROVIDER = 'fake';
process.env.VERIFICATION_FAKE_MODE = 'auto';
process.env.MEDIA_CLEANUP_WORKER_ENABLED = 'false';
process.env.SEARCH_MAINTENANCE_WORKER_ENABLED = 'false';
process.env.ORDER_MAINTENANCE_WORKER_ENABLED = 'false';
process.env.PRODUCT_PUBLISH_WORKER_ENABLED = 'false';
process.env.PLATFORM_WORKER_ENABLED = 'false';

/**
 * Письма в тестах: воркер выключен (e2e вызывает `runOnce` руками), а файловый транспорт
 * пишет в отдельный каталог `.mail-test` — он чистится в `globalSetup` и не попадает в git.
 */
process.env.MAIL_TRANSPORT = 'file';
process.env.MAIL_FROM = 'no-reply@artima.test';
process.env.MAIL_OUTBOX_DIR = '.mail-test';
process.env.NOTIFICATION_WORKER_ENABLED = 'false';


import { describe, expect, it } from 'vitest';
import { loadConfig } from './index.js';

const baseEnv = {
  NODE_ENV: 'test',
  APP_PUBLIC_URL: 'http://localhost:3000',
  DATABASE_URL: 'postgresql://localhost:5432/test',
  JWT_ACCESS_SECRET: 'a'.repeat(32),
} satisfies NodeJS.ProcessEnv;

describe('loadConfig', () => {
  it('подставляет значения по умолчанию', () => {
    const config = loadConfig({ ...baseEnv });

    expect(config.JWT_ACCESS_TTL).toBe('15m');
    expect(config.JWT_REFRESH_TTL).toBe('30d');
    expect(config.RATE_LIMIT_ENABLED).toBe(true);
    expect(config.RATE_LIMIT_LOGIN_PER_MINUTE).toBe(20);
    expect(config.PAYMENT_PROVIDER).toBe('fake');
    expect(config.PAYMENT_FAKE_MODE).toBe('auto');
    expect(config.PAYMENT_FAKE_UI).toBe('dev');
    expect(config.VERIFICATION_PROVIDER).toBe('fake');
    expect(config.VERIFICATION_FAKE_MODE).toBe('auto');
    expect(config.PAYMENT_EXPIRY_WORKER_ENABLED).toBe(true);
    expect(config.PAYMENT_TTL_MINUTES).toBe(15);
    expect(config.COMMISSION_RATE_BPS).toBe(1000);
    expect(config.COOKIE_SECURE).toBe(false);
    expect(config.isProduction).toBe(false);
    expect(config.CORS_ORIGINS).toEqual(['http://localhost:3000']);
  });

  it('разбирает список origin-ов через запятую', () => {
    const config = loadConfig({
      ...baseEnv,
      CORS_ORIGINS: 'http://localhost:5173, http://localhost:3000',
    });

    expect(config.CORS_ORIGINS).toEqual(['http://localhost:5173', 'http://localhost:3000']);
  });

  it('не стартует в production с fake-оплатой', () => {
    expect(() => loadConfig({ ...baseEnv, NODE_ENV: 'production' })).toThrow(
      'FAKE_PAYMENTS_FORBIDDEN_IN_PRODUCTION',
    );
  });

  it('отклоняет короткий секрет и неверный TTL', () => {
    expect(() => loadConfig({ ...baseEnv, JWT_ACCESS_SECRET: 'short' })).toThrow(/INVALID_CONFIG/);
    expect(() => loadConfig({ ...baseEnv, JWT_ACCESS_TTL: 'week' })).toThrow(/INVALID_CONFIG/);
  });

  it('читает сроки сессии и лимиты запросов', () => {
    const config = loadConfig({
      ...baseEnv,
      JWT_ACCESS_TTL: '10m',
      JWT_REFRESH_TTL: '1d',
      RATE_LIMIT_ENABLED: 'false',
      RATE_LIMIT_LOGIN_PER_MINUTE: '3',
      RATE_LIMIT_REGISTER_PER_HOUR: '5',
    });

    expect(config.JWT_ACCESS_TTL).toBe('10m');
    expect(config.JWT_REFRESH_TTL).toBe('1d');
    expect(config.RATE_LIMIT_ENABLED).toBe(false);
    expect(config.RATE_LIMIT_LOGIN_PER_MINUTE).toBe(3);
    expect(config.RATE_LIMIT_REGISTER_PER_HOUR).toBe(5);
  });

  it('читает старые AUTH_DEV_* как fallback и требует новый секрет', () => {
    const legacy = loadConfig({
      ...baseEnv,
      JWT_ACCESS_SECRET: undefined,
      AUTH_DEV_JWT_SECRET: 'b'.repeat(32),
      AUTH_ACCESS_TTL: '1h',
    });

    expect(legacy.JWT_ACCESS_SECRET).toBe('b'.repeat(32));
    expect(legacy.JWT_ACCESS_TTL).toBe('1h');
    expect(() => loadConfig({ ...baseEnv, JWT_ACCESS_SECRET: undefined })).toThrow(
      /INVALID_CONFIG: JWT_ACCESS_SECRET/,
    );
  });

  it('разбирает ручной режим оплаты и выключенный воркер', () => {
    const config = loadConfig({
      ...baseEnv,
      PAYMENT_FAKE_MODE: 'manual',
      PAYMENT_EXPIRY_WORKER_ENABLED: 'false',
      PAYMENT_TTL_MINUTES: '45',
    });

    expect(config.PAYMENT_FAKE_MODE).toBe('manual');
    expect(config.PAYMENT_EXPIRY_WORKER_ENABLED).toBe(false);
    expect(config.PAYMENT_TTL_MINUTES).toBe(45);
  });

  it('разбирает ручной режим верификации бренда (этап 3.3)', () => {
    const config = loadConfig({ ...baseEnv, VERIFICATION_FAKE_MODE: 'manual' });

    expect(config.VERIFICATION_FAKE_MODE).toBe('manual');
    expect(() => loadConfig({ ...baseEnv, VERIFICATION_FAKE_MODE: 'auto ' })).toThrow(
      /INVALID_CONFIG/,
    );
  });

  it('берёт явный COOKIE_SECURE вместо вычисленного', () => {
    expect(loadConfig({ ...baseEnv, COOKIE_SECURE: 'true' }).COOKIE_SECURE).toBe(true);
    expect(loadConfig({ ...baseEnv, COOKIE_SECURE: 'false' }).COOKIE_SECURE).toBe(false);
  });

  it('по умолчанию без S3 включается локальное хранилище', () => {
    const config = loadConfig({ ...baseEnv });

    expect(config.mediaStorage).toBe('local');
    expect(config.isMediaConfigured).toBe(true);
    expect(config.MEDIA_LOCAL_DIR).toBe('.media');
    expect(config.S3_REGION).toBe('us-east-1');
    expect(config.S3_FORCE_PATH_STYLE).toBe(true);
    expect(config.MEDIA_MAX_BYTES).toBe(10 * 1024 * 1024);
    expect(config.MEDIA_UPLOAD_TTL_SECONDS).toBe(600);
  });

  it('без S3 и без APP_PUBLIC_URL медиа выключено', () => {
    const config = loadConfig({ ...baseEnv, APP_PUBLIC_URL: undefined });

    expect(config.mediaStorage).toBeNull();
    expect(config.isMediaConfigured).toBe(false);
  });

  it('включает медиа при полном наборе S3-переменных', () => {
    const config = loadConfig({
      ...baseEnv,
      S3_ENDPOINT: 'http://localhost:9000',
      S3_BUCKET: 'art-shop',
      S3_ACCESS_KEY_ID: 'key',
      S3_SECRET_ACCESS_KEY: 'secret',
      S3_FORCE_PATH_STYLE: 'false',
      MEDIA_PUBLIC_BASE_URL: 'http://localhost:9000/art-shop',
      MEDIA_MAX_BYTES: '1048576',
      MEDIA_UPLOAD_TTL_SECONDS: '120',
    });

    expect(config.mediaStorage).toBe('s3');
    expect(config.isMediaConfigured).toBe(true);
    expect(config.S3_FORCE_PATH_STYLE).toBe(false);
    expect(config.MEDIA_MAX_BYTES).toBe(1_048_576);
    expect(config.MEDIA_UPLOAD_TTL_SECONDS).toBe(120);
  });

  it('режим s3 не включается без публичного адреса производных', () => {
    const config = loadConfig({
      ...baseEnv,
      MEDIA_STORAGE: 's3',
      S3_BUCKET: 'art-shop',
      S3_ACCESS_KEY_ID: 'key',
      S3_SECRET_ACCESS_KEY: 'secret',
    });

    expect(config.mediaStorage).toBeNull();
    expect(config.isMediaConfigured).toBe(false);
  });

  it('явный режим local важнее настроенного S3', () => {
    const config = loadConfig({
      ...baseEnv,
      MEDIA_STORAGE: 'local',
      MEDIA_LOCAL_DIR: '/tmp/art-shop-media',
      S3_BUCKET: 'art-shop',
      S3_ACCESS_KEY_ID: 'key',
      S3_SECRET_ACCESS_KEY: 'secret',
      MEDIA_PUBLIC_BASE_URL: 'http://localhost:9000/art-shop',
    });

    expect(config.mediaStorage).toBe('local');
    expect(config.MEDIA_LOCAL_DIR).toBe('/tmp/art-shop-media');
  });

  it('режим local не включается без APP_PUBLIC_URL', () => {
    const config = loadConfig({
      ...baseEnv,
      APP_PUBLIC_URL: undefined,
      MEDIA_STORAGE: 'local',
    });

    expect(config.mediaStorage).toBeNull();
    expect(config.isMediaConfigured).toBe(false);
  });

  it('по умолчанию векторы выключены: воркер не стартует без AI', () => {
    const config = loadConfig({ ...baseEnv });

    expect(config.isEmbeddingConfigured).toBe(false);
    expect(config.EMBEDDING_DIMENSIONS).toBe(1024);
    expect(config.EMBEDDING_WORKER_ENABLED).toBe(true);
  });

  it('включает эмбеддинги при полном наборе AI-переменных', () => {
    const config = loadConfig({
      ...baseEnv,
      AI_BASE_URL: 'https://api.aitunnel.ru/v1',
      AI_API_KEY: 'key',
      EMBEDDING_MODEL: 'embed-5-fast',
      EMBEDDING_DIMENSIONS: '1024',
      EMBEDDING_WORKER_ENABLED: 'false',
    });

    expect(config.isEmbeddingConfigured).toBe(true);
    expect(config.EMBEDDING_WORKER_ENABLED).toBe(false);
    expect(config.EMBEDDING_DIMENSIONS).toBe(1024);
  });

  it('не включает эмбеддинги без ключа и отклоняет нечисловую размерность', () => {
    const config = loadConfig({
      ...baseEnv,
      AI_BASE_URL: 'https://api.aitunnel.ru/v1',
      EMBEDDING_MODEL: 'embed-5-fast',
    });

    expect(config.isEmbeddingConfigured).toBe(false);
    expect(() => loadConfig({ ...baseEnv, EMBEDDING_DIMENSIONS: 'big' })).toThrow(/INVALID_CONFIG/);
  });
});

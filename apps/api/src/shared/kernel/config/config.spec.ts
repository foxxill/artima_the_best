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

    expect(config.JWT_ACCESS_TTL).toBe('7d');
    expect(config.PAYMENT_PROVIDER).toBe('fake');
    expect(config.PAYMENT_FAKE_MODE).toBe('auto');
    expect(config.PAYMENT_FAKE_UI).toBe('dev');
    expect(config.PAYMENT_EXPIRY_WORKER_ENABLED).toBe(true);
    expect(config.PAYMENT_TTL_MINUTES).toBe(30);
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

  it('берёт явный COOKIE_SECURE вместо вычисленного', () => {
    expect(loadConfig({ ...baseEnv, COOKIE_SECURE: 'true' }).COOKIE_SECURE).toBe(true);
    expect(loadConfig({ ...baseEnv, COOKIE_SECURE: 'false' }).COOKIE_SECURE).toBe(false);
  });

  it('по умолчанию медиа выключено: приложение стартует без хранилища', () => {
    const config = loadConfig({ ...baseEnv });

    expect(config.isMediaConfigured).toBe(false);
    expect(config.S3_REGION).toBe('us-east-1');
    expect(config.S3_FORCE_PATH_STYLE).toBe(true);
    expect(config.MEDIA_MAX_BYTES).toBe(10 * 1024 * 1024);
    expect(config.MEDIA_UPLOAD_TTL_SECONDS).toBe(600);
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

    expect(config.isMediaConfigured).toBe(true);
    expect(config.S3_FORCE_PATH_STYLE).toBe(false);
    expect(config.MEDIA_MAX_BYTES).toBe(1_048_576);
    expect(config.MEDIA_UPLOAD_TTL_SECONDS).toBe(120);
  });

  it('не включает медиа, если не задан публичный адрес', () => {
    const config = loadConfig({
      ...baseEnv,
      S3_BUCKET: 'art-shop',
      S3_ACCESS_KEY_ID: 'key',
      S3_SECRET_ACCESS_KEY: 'secret',
    });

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

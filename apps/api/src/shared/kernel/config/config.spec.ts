import { describe, expect, it } from 'vitest';
import { loadConfig } from './index.js';

const baseEnv = {
  NODE_ENV: 'test',
  APP_PUBLIC_URL: 'http://localhost:3000',
  DATABASE_URL: 'postgresql://localhost:5432/test',
  AUTH_DEV_JWT_SECRET: 'a'.repeat(32),
} satisfies NodeJS.ProcessEnv;

describe('loadConfig', () => {
  it('подставляет значения по умолчанию', () => {
    const config = loadConfig({ ...baseEnv });

    expect(config.AUTH_MODE).toBe('dev');
    expect(config.AUTH_ACCESS_TTL).toBe('7d');
    expect(config.PAYMENT_PROVIDER).toBe('fake');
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

  it('не стартует в production с входом-заглушкой', () => {
    expect(() => loadConfig({ ...baseEnv, NODE_ENV: 'production' })).toThrow(
      'DEV_AUTH_FORBIDDEN_IN_PRODUCTION',
    );
  });

  it('отклоняет короткий секрет и неверный TTL', () => {
    expect(() => loadConfig({ ...baseEnv, AUTH_DEV_JWT_SECRET: 'short' })).toThrow(/INVALID_CONFIG/);
    expect(() => loadConfig({ ...baseEnv, AUTH_ACCESS_TTL: 'week' })).toThrow(/INVALID_CONFIG/);
  });

  it('берёт явный COOKIE_SECURE вместо вычисленного', () => {
    expect(loadConfig({ ...baseEnv, COOKIE_SECURE: 'true' }).COOKIE_SECURE).toBe(true);
    expect(loadConfig({ ...baseEnv, COOKIE_SECURE: 'false' }).COOKIE_SECURE).toBe(false);
  });
});

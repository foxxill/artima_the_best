import { Global, Module } from '@nestjs/common';
import { z } from 'zod';

/** TTL формата `7d`, `12h`, `30m`: значение уходит прямо в `setExpirationTime` jose. */
const ACCESS_TTL_PATTERN = /^[1-9]\d*[smhd]$/;

const corsOrigins = z
  .string()
  .default('http://localhost:3000')
  .transform((value) =>
    value
      .split(',')
      .map((origin) => origin.trim())
      .filter((origin) => origin.length > 0),
  );

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  API_PREFIX: z.string().min(1).default('api'),
  APP_PUBLIC_URL: z.url(),
  DATABASE_URL: z.string().min(1),

  // MVP: единственное значение. Добавление `password` — осознанная правка схемы (§5 MVP).
  AUTH_MODE: z.enum(['dev']).default('dev'),
  AUTH_DEV_JWT_SECRET: z.string().min(32),
  AUTH_ACCESS_TTL: z.string().regex(ACCESS_TTL_PATTERN).default('7d'),

  COOKIE_DOMAIN: z.string().min(1).optional(),
  COOKIE_SECURE: z.enum(['true', 'false']).optional(),
  CORS_ORIGINS: corsOrigins,

  PAYMENT_PROVIDER: z.enum(['fake']).default('fake'),
  COMMISSION_RATE_BPS: z.coerce.number().int().min(0).max(10000).default(1000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),

  AI_BASE_URL: z.url().optional(),
  AI_API_KEY: z.string().min(1).optional(),
  EMBEDDING_MODEL: z.string().min(1).optional(),
});

type ParsedConfig = z.infer<typeof schema>;

/**
 * `COOKIE_SECURE` в env — строка, в конфиге — boolean: иначе `"false"` читался бы как `true`.
 * `isProduction` считается один раз при загрузке, а не в каждом месте использования.
 */
export interface AppConfig extends Omit<ParsedConfig, 'COOKIE_SECURE'> {
  readonly COOKIE_SECURE: boolean;
  readonly isProduction: boolean;
}

export const APP_CONFIG = Symbol('APP_CONFIG');

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = schema.safeParse(env);
  if (!parsed.success) {
    const keys = parsed.error.issues.map((issue) => issue.path.join('.')).join(', ');
    throw new Error(`INVALID_CONFIG: ${keys}`);
  }

  const config = parsed.data;
  const isProduction = config.NODE_ENV === 'production';

  // Заглушки не стартуют в проде: падение на старте дешевле, чем забытый режим.
  if (isProduction && config.AUTH_MODE === 'dev') {
    throw new Error('DEV_AUTH_FORBIDDEN_IN_PRODUCTION');
  }
  if (isProduction && config.PAYMENT_PROVIDER === 'fake') {
    throw new Error('FAKE_PAYMENTS_FORBIDDEN_IN_PRODUCTION');
  }

  return {
    ...config,
    COOKIE_SECURE: config.COOKIE_SECURE === undefined ? isProduction : config.COOKIE_SECURE === 'true',
    isProduction,
  };
}

@Global()
@Module({
  providers: [{ provide: APP_CONFIG, useFactory: () => loadConfig() }],
  exports: [APP_CONFIG],
})
export class AppConfigModule {}

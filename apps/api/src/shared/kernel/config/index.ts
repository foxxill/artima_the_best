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

/** Список слагов через запятую: риск-категории модерации (этап 2.3, `AI-A02`). */
const slugList = (fallback: string) =>
  z
    .string()
    .default(fallback)
    .transform((value) =>
      value
        .split(',')
        .map((slug) => slug.trim().toLowerCase())
        .filter((slug) => slug.length > 0),
    );

/** Роли через запятую в верхнем регистре: код роли API или команды бренда (этап 3.5). */
const roleList = (fallback: string) =>
  z
    .string()
    .default(fallback)
    .transform((value) =>
      value
        .split(',')
        .map((role) => role.trim().toUpperCase())
        .filter((role) => role.length > 0),
    );

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  API_PREFIX: z.string().min(1).default('api'),
  /** Публичный URL API: из него строятся ссылки локального хранилища медиа (загрузка и раздача производных). */
  APP_PUBLIC_URL: z.url().optional(),
  /** Адрес web-приложения: нужен для ссылки подтверждения fake-оплаты. */
  WEB_PUBLIC_URL: z.url().default('http://localhost:5173'),
  DATABASE_URL: z.string().min(1),

  // Gate 0: парольный вход. Старые AUTH_DEV_* читаются как fallback и будут
  // удалены после перехода окружений на JWT_ACCESS_* (см. docs/ROADMAP.md).
  JWT_ACCESS_SECRET: z.string().min(32).optional(),
  AUTH_DEV_JWT_SECRET: z.string().min(32).optional(),
  JWT_ACCESS_TTL: z.string().regex(ACCESS_TTL_PATTERN).optional(),
  AUTH_ACCESS_TTL: z.string().regex(ACCESS_TTL_PATTERN).optional(),
  /** Refresh-токен непрозрачный (не JWT), поэтому секрет не нужен — только срок жизни. */
  JWT_REFRESH_TTL: z.string().regex(ACCESS_TTL_PATTERN).default('30d'),

  // Rate limit (Gate 2): счётчики в памяти процесса, на каждый инстанс свои.
  RATE_LIMIT_ENABLED: z.enum(['true', 'false']).default('true'),
  RATE_LIMIT_GLOBAL_PER_MINUTE: z.coerce.number().int().positive().max(100_000).default(600),
  RATE_LIMIT_LOGIN_PER_MINUTE: z.coerce.number().int().positive().max(10_000).default(20),
  RATE_LIMIT_REGISTER_PER_HOUR: z.coerce.number().int().positive().max(10_000).default(20),
  RATE_LIMIT_MEDIA_PER_MINUTE: z.coerce.number().int().positive().max(10_000).default(30),
  RATE_LIMIT_SEARCH_PER_MINUTE: z.coerce.number().int().positive().max(10_000).default(120),

  /**
   * Роли, которым 2FA обязательна (этап 3.5, `ACCF-04`, гипотеза до решения `D-16`):
   * staff (`ADMIN`/`MODERATOR`/`EDITOR`) и владелец/финансы бренда. Пустое значение
   * выключает требование целиком.
   */
  MFA_ENFORCED_ROLES: roleList('ADMIN,MODERATOR,EDITOR,SHOP_OWNER,SHOP_FINANCE'),
  /** Ключ AES-256-GCM для TOTP-секретов; без него ключ выводится из `JWT_ACCESS_SECRET`. */
  MFA_SECRET_KEY: z.string().min(32).optional(),

  COOKIE_DOMAIN: z.string().min(1).optional(),
  COOKIE_SECURE: z.enum(['true', 'false']).optional(),
  CORS_ORIGINS: corsOrigins,

  PAYMENT_PROVIDER: z.enum(['fake']).default('fake'),
  /**
   * Юридическая модель продаж (`D-01`, гипотеза до решения, ADR-0009): `brand` —
   * продавец бренд (оператор-агент, документы от имени бренда); `operator` — продавец
   * оператор. Влияет на пометку о налогах в карточке (`PDP-04`).
   */
  PAYMENT_LEGAL_MODEL: z.enum(['brand', 'operator']).default('brand'),
  /** Верификация бренда KYC/KYB (этап 3.3, `STF-04`): провайдер пока один — заглушка `ST-03`. */
  VERIFICATION_PROVIDER: z.enum(['fake']).default('fake'),
  /** `auto` — заглушка сразу подтверждает проверку; `manual` — ждёт решения в кабинете. */
  VERIFICATION_FAKE_MODE: z.enum(['auto', 'manual']).default('auto'),
  /** `auto` — заглушка сразу подтверждает оплату; `manual` — ждёт страницу подтверждения. */
  PAYMENT_FAKE_MODE: z.enum(['auto', 'manual']).default('auto'),
  /** `dev` — отладочная страница `/dev/pay/:id`; `sbp` — демо-экран СБП `/pay/sbp/:id`. */
  PAYMENT_FAKE_UI: z.enum(['dev', 'sbp']).default('dev'),
  /**
   * Секрет подписи вебхуков провайдера (этап 6.4): HMAC-SHA256 по сырому телу
   * запроса, заголовок `X-Payment-Signature`. Заглушка `ST-02` — свой секрет.
   */
  PAYMENT_WEBHOOK_SECRET: z.string().min(8).default('fake-webhook-secret'),
  PAYMENT_EXPIRY_WORKER_ENABLED: z.enum(['true', 'false']).default('true'),
  /** Окно оплаты и срок резерва остатка после checkout — 15 минут. */
  PAYMENT_TTL_MINUTES: z.coerce.number().int().positive().max(24 * 60).default(15),
  /**
   * Срок жизни checkout-сессии (этап 6.2): черновик оформления живёт час,
   * после чего воркер помечает его `EXPIRED` и снимает резервы.
   */
  CHECKOUT_SESSION_TTL_MINUTES: z.coerce.number().int().positive().max(24 * 60).default(60),
  /**
   * Ставка налога по умолчанию в базисных пунктах (этап 6.2, `D-01`, заглушка `ST-04`):
   * 2000 = 20 % НДС. Правило с этой ставкой ищется в `logistics.TaxRule`.
   */
  TAX_RATE_BPS: z.coerce.number().int().min(0).max(10000).default(2000),
  COMMISSION_RATE_BPS: z.coerce.number().int().min(0).max(10000).default(1000),
  /** Зарезервировано под структурированные логи; сейчас Nest Logger уровнем не управляет. */
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),

  AI_BASE_URL: z.url().optional(),
  AI_API_KEY: z.string().min(1).optional(),
  EMBEDDING_MODEL: z.string().min(1).optional(),
  /** Должно совпадать с `vector(N)` в схеме; расхождение ловит проверка на старте (§10 MVP). */
  EMBEDDING_DIMENSIONS: z.coerce.number().int().positive().max(16_000).default(1024),
  EMBEDDING_WORKER_ENABLED: z.enum(['true', 'false']).default('true'),
  /** TTL разобранного запроса `ai.SearchQuery` (этап 5.1, `D-15`): старше — удаляет воркер. */
  AI_SEARCH_QUERY_TTL_DAYS: z.coerce.number().int().positive().max(3650).default(30),
  /** Порог сходства триграмм для исправления опечаток (`AI-F08`, этап 5.1). */
  AI_SEARCH_TYPO_THRESHOLD: z.coerce.number().min(0).max(1).default(0.4),
  /**
   * TTL референса визуального поиска `ai.ImageReference` (этап 5.2, `D-15`):
   * гипотеза из карты §6.4 — 30 дней для гостя и для вошедшего без истории.
   */
  AI_IMAGE_REFERENCE_TTL_DAYS: z.coerce.number().int().positive().max(3650).default(30),
  /** Сколько референсов удаляет один проход maintenance-воркера. */
  AI_IMAGE_CLEANUP_BATCH: z.coerce.number().int().positive().max(500).default(50),
  /**
   * TTL истории AI вошедшего пользователя (этап 5.4, `ACC-22`, `D-15`): запросы
   * `ai.SearchQuery` и референсы `ai.ImageReference` живут дольше гостевых и удаляются
   * пользователем раньше срока. У гостя сроки прежние (`AI_IMAGE_REFERENCE_TTL_DAYS`).
   */
  AI_HISTORY_TTL_DAYS: z.coerce.number().int().positive().max(3650).default(180),
  /**
   * Согласие на обучение моделей по умолчанию (этап 5.4, §6.4, `D-15`): opt-in
   * выключен, пока пользователь не включил его в кабинете (`ACC-20`).
   */
  AI_TRAINING_OPT_IN_DEFAULT: z.enum(['true', 'false']).default('false'),
  /** Срок жизни cookie гостевой сессии (этап 5.2): анонимный визуальный поиск. */
  GUEST_SESSION_TTL_DAYS: z.coerce.number().int().positive().max(3650).default(30),
  /**
   * Срок жизни magic-link гостевого заказа (этап 6.5, `ORD-05`): ссылка из письма
   * открывает трекинг и действия по заказу, после срока — `410 LINK_EXPIRED`.
   */
  GUEST_ORDER_LINK_TTL_DAYS: z.coerce.number().int().positive().max(3650).default(14),

  // Медиа: файлы грузятся напрямую в S3/MinIO по presigned URL. Группа опциональна,
  // чтобы приложение стартовало без хранилища (тесты, окружения без картинок).
  // `auto` — S3, если он настроен, иначе локальный диск (демо работает без MinIO).
  MEDIA_STORAGE: z.enum(['auto', 's3', 'local']).default('auto'),
  /** Корень локального хранилища (режим `local`): файлы лежат рядом с API. */
  MEDIA_LOCAL_DIR: z.string().min(1).default('.media'),
  /** Секрет подписи ссылок локальной загрузки; без него берётся `JWT_ACCESS_SECRET`. */
  MEDIA_LOCAL_SECRET: z.string().min(32).optional(),
  S3_ENDPOINT: z.url().optional(),
  S3_REGION: z.string().min(1).default('us-east-1'),
  S3_BUCKET: z.string().min(1).optional(),
  S3_ACCESS_KEY_ID: z.string().min(1).optional(),
  S3_SECRET_ACCESS_KEY: z.string().min(1).optional(),
  S3_FORCE_PATH_STYLE: z.enum(['true', 'false']).default('true'),
  MEDIA_PUBLIC_BASE_URL: z.url().optional(),
  MEDIA_MAX_BYTES: z.coerce.number().int().positive().max(50_000_000).default(10 * 1024 * 1024),
  MEDIA_UPLOAD_TTL_SECONDS: z.coerce.number().int().positive().max(3600).default(600),
  MEDIA_CLEANUP_WORKER_ENABLED: z.enum(['true', 'false']).default('true'),
  /** Отложенная публикация товаров (этап 7 «Кабинеты v1»). */
  PRODUCT_PUBLISH_WORKER_ENABLED: z.enum(['true', 'false']).default('true'),
  /** Риск-категории модерации (этап 2.3, `AI-A02`): слаг в пути категории → ручная проверка. */
  MODERATION_RISK_CATEGORY_SLUGS: slugList('ukrasheniya,svechi,kollektsionnoe'),
  /** Сколько первых проверенных товаров бренда идут через ручную модерацию (`TS-03`); 0 — выключено. */
  MODERATION_NEW_SHOP_LIMIT: z.coerce.number().int().min(0).max(1000).default(10),
  /** Срок решения модератора по товару в очереди, часов. */
  MODERATION_REVIEW_DEADLINE_HOURS: z.coerce.number().int().positive().max(720).default(24),
  MEDIA_CLEANUP_INTERVAL_MINUTES: z.coerce.number().int().positive().max(24 * 60).default(60),
  MEDIA_PENDING_RETENTION_MINUTES: z.coerce.number().int().positive().max(7 * 24 * 60).default(60),
  MEDIA_READY_ORPHAN_RETENTION_HOURS: z.coerce.number().int().positive().max(30 * 24).default(168),

  // Maintenance: у каждого модуля свой воркер, чтобы вынос в сервис не менял код.
  MAINTENANCE_INTERVAL_MINUTES: z.coerce.number().int().positive().max(24 * 60).default(60),
  SEARCH_MAINTENANCE_WORKER_ENABLED: z.enum(['true', 'false']).default('true'),
  ORDER_MAINTENANCE_WORKER_ENABLED: z.enum(['true', 'false']).default('true'),
  /** Платформенный воркер (обслуживание и housekeeping окон), этап 0.3 программы. */
  PLATFORM_WORKER_ENABLED: z.enum(['true', 'false']).default('true'),
  /**
   * Срок метки «Выбор редакции» в днях (этап 4.5, `CAT-08`, гипотеза до решения `D-17`):
   * по истечении срока метку снимает воркер редакции.
   */
  EDITORIAL_SELECTION_TTL_DAYS: z.coerce.number().int().min(1).max(365).default(60),
  /** Воркер редакции (этап 4.5): автоснятие меток по сроку и автоскрытие товаров из подборок. */
  EDITORIAL_WORKER_ENABLED: z.enum(['true', 'false']).default('true'),

  // Транзакционные письма (этап 0.4, ADR-0010). Провайдер ещё не выбран (`D-09`),
  // поэтому транспорт один — файловый: `.mail/*.eml` в dev и тестах (`ST-01`).
  MAIL_TRANSPORT: z.enum(['file']).default('file'),
  /** Адрес отправителя: обязателен в заголовке `From`, провайдер подставит свой при `D-09`. */
  MAIL_FROM: z.string().min(3).default('no-reply@artima.local'),
  /** Каталог файлового транспорта: относительный путь считается от рабочей папки API. */
  MAIL_OUTBOX_DIR: z.string().min(1).default('.mail'),
  NOTIFICATION_WORKER_ENABLED: z.enum(['true', 'false']).default('true'),
  /** Пачка захвата outbox: письма не срочные, большая пачка не нужна. */
  NOTIFICATION_BATCH_SIZE: z.coerce.number().int().positive().max(500).default(20),
  NOTIFICATION_MAX_ATTEMPTS: z.coerce.number().int().positive().max(50).default(5),
  /** База экспоненциальной задержки: 60 → 1, 2, 4, 8 минут между попытками. */
  NOTIFICATION_RETRY_BASE_SECONDS: z.coerce.number().int().positive().max(86_400).default(60),

  USER_INTERACTION_RETENTION_DAYS: z.coerce.number().int().positive().max(3650).default(180),
  EMBEDDING_JOB_RETENTION_DAYS: z.coerce.number().int().positive().max(3650).default(30),
  CHECKOUT_RETENTION_DAYS: z.coerce.number().int().positive().max(3650).default(30),
});

type ParsedConfig = z.infer<typeof schema>;

/**
 * `COOKIE_SECURE`, `S3_FORCE_PATH_STYLE` и `*_WORKER_ENABLED` в env — строки,
 * в конфиге — boolean: иначе `"false"` читался бы как `true`. `isProduction`,
 * `isMediaConfigured` и `isEmbeddingConfigured` считаются один раз при загрузке.
 */
export interface AppConfig
  extends Omit<
    ParsedConfig,
    | 'COOKIE_SECURE'
    | 'MEDIA_STORAGE'
    | 'S3_FORCE_PATH_STYLE'
    | 'EMBEDDING_WORKER_ENABLED'
    | 'PAYMENT_EXPIRY_WORKER_ENABLED'
    | 'MEDIA_CLEANUP_WORKER_ENABLED'
    | 'SEARCH_MAINTENANCE_WORKER_ENABLED'
    | 'ORDER_MAINTENANCE_WORKER_ENABLED'
    | 'PRODUCT_PUBLISH_WORKER_ENABLED'
    | 'PLATFORM_WORKER_ENABLED'
    | 'EDITORIAL_WORKER_ENABLED'
    | 'NOTIFICATION_WORKER_ENABLED'
    | 'AI_TRAINING_OPT_IN_DEFAULT'
    | 'JWT_ACCESS_SECRET'
    | 'JWT_ACCESS_TTL'
    | 'AUTH_DEV_JWT_SECRET'
    | 'AUTH_ACCESS_TTL'
    | 'RATE_LIMIT_ENABLED'
  > {
  readonly JWT_ACCESS_SECRET: string;
  readonly JWT_ACCESS_TTL: string;
  readonly RATE_LIMIT_ENABLED: boolean;
  readonly COOKIE_SECURE: boolean;
  readonly S3_FORCE_PATH_STYLE: boolean;
  readonly EMBEDDING_WORKER_ENABLED: boolean;
  readonly PAYMENT_EXPIRY_WORKER_ENABLED: boolean;
  readonly MEDIA_CLEANUP_WORKER_ENABLED: boolean;
  readonly SEARCH_MAINTENANCE_WORKER_ENABLED: boolean;
  readonly ORDER_MAINTENANCE_WORKER_ENABLED: boolean;
  readonly PRODUCT_PUBLISH_WORKER_ENABLED: boolean;
  readonly PLATFORM_WORKER_ENABLED: boolean;
  readonly EDITORIAL_WORKER_ENABLED: boolean;
  readonly NOTIFICATION_WORKER_ENABLED: boolean;
  /** Согласие на обучение моделей по умолчанию (этап 5.4): `false` — opt-in выключен. */
  readonly AI_TRAINING_OPT_IN_DEFAULT: boolean;
  /** Какое хранилище выбрано: `s3`, `local` или `null` (медиа выключено, эндпоинты дают `503`). */
  readonly mediaStorage: 's3' | 'local' | null;
  /** Хранилище готово принимать файлы: без него медиа-эндпоинты отвечают `503 MEDIA_UNAVAILABLE`. */
  readonly isMediaConfigured: boolean;
  /** AI настроен: без него воркер не стартует, а задачи остаются `PENDING`. */
  readonly isEmbeddingConfigured: boolean;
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

  const accessSecret = config.JWT_ACCESS_SECRET ?? config.AUTH_DEV_JWT_SECRET;
  if (!accessSecret) {
    throw new Error('INVALID_CONFIG: JWT_ACCESS_SECRET');
  }
  const accessTtl = config.JWT_ACCESS_TTL ?? config.AUTH_ACCESS_TTL ?? '15m';

  // Заглушки не стартуют в проде: падение на старте дешевле, чем забытый режим.
  if (isProduction && config.PAYMENT_PROVIDER === 'fake') {
    throw new Error('FAKE_PAYMENTS_FORBIDDEN_IN_PRODUCTION');
  }
  // Fake-KYC подтверждает проверку без документов: в проде это открыло бы go-live без верификации.
  if (isProduction && config.VERIFICATION_PROVIDER === 'fake') {
    throw new Error('FAKE_VERIFICATION_FORBIDDEN_IN_PRODUCTION');
  }

  const mediaStorage = resolveMediaStorage(config);

  return {
    ...config,
    JWT_ACCESS_SECRET: accessSecret,
    JWT_ACCESS_TTL: accessTtl,
    RATE_LIMIT_ENABLED: config.RATE_LIMIT_ENABLED === 'true',
    COOKIE_SECURE: config.COOKIE_SECURE === undefined ? isProduction : config.COOKIE_SECURE === 'true',
    S3_FORCE_PATH_STYLE: config.S3_FORCE_PATH_STYLE === 'true',
    EMBEDDING_WORKER_ENABLED: config.EMBEDDING_WORKER_ENABLED === 'true',
    PAYMENT_EXPIRY_WORKER_ENABLED: config.PAYMENT_EXPIRY_WORKER_ENABLED === 'true',
    MEDIA_CLEANUP_WORKER_ENABLED: config.MEDIA_CLEANUP_WORKER_ENABLED === 'true',
    SEARCH_MAINTENANCE_WORKER_ENABLED: config.SEARCH_MAINTENANCE_WORKER_ENABLED === 'true',
    ORDER_MAINTENANCE_WORKER_ENABLED: config.ORDER_MAINTENANCE_WORKER_ENABLED === 'true',
    PRODUCT_PUBLISH_WORKER_ENABLED: config.PRODUCT_PUBLISH_WORKER_ENABLED === 'true',
    PLATFORM_WORKER_ENABLED: config.PLATFORM_WORKER_ENABLED === 'true',
    EDITORIAL_WORKER_ENABLED: config.EDITORIAL_WORKER_ENABLED === 'true',
    NOTIFICATION_WORKER_ENABLED: config.NOTIFICATION_WORKER_ENABLED === 'true',
    AI_TRAINING_OPT_IN_DEFAULT: config.AI_TRAINING_OPT_IN_DEFAULT === 'true',
    mediaStorage,
    isMediaConfigured: mediaStorage !== null,
    isEmbeddingConfigured:
      config.AI_BASE_URL !== undefined &&
      config.AI_API_KEY !== undefined &&
      config.EMBEDDING_MODEL !== undefined,
    isProduction,
  };
}

/**
 * Выбор хранилища медиа: `s3` требует полного набора S3-переменных и публичного адреса
 * производных, `local` — только `APP_PUBLIC_URL` (по нему строятся ссылки загрузки и раздачи).
 */
function resolveMediaStorage(config: ParsedConfig): 's3' | 'local' | null {
  const s3Ready =
    config.S3_BUCKET !== undefined &&
    config.S3_ACCESS_KEY_ID !== undefined &&
    config.S3_SECRET_ACCESS_KEY !== undefined &&
    config.MEDIA_PUBLIC_BASE_URL !== undefined;
  const localReady = config.APP_PUBLIC_URL !== undefined;

  if (config.MEDIA_STORAGE === 's3') {
    return s3Ready ? 's3' : null;
  }
  if (config.MEDIA_STORAGE === 'local') {
    return localReady ? 'local' : null;
  }
  return s3Ready ? 's3' : localReady ? 'local' : null;
}

@Global()
@Module({
  providers: [{ provide: APP_CONFIG, useFactory: () => loadConfig() }],
  exports: [APP_CONFIG],
})
export class AppConfigModule {}

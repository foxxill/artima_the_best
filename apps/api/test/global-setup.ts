import { execSync } from 'node:child_process';
import { rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import pg from 'pg';
import './env.js';

/**
 * Тестовая БД создаётся и мигрирует один раз на прогон: e2e проверяют настоящий SQL,
 * включая CHECK-ограничения, поэтому моки Prisma не используются (MVP §11.2).
 */
export default async function setup(): Promise<void> {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error('DATABASE_URL не задан для e2e');
  }

  await ensureDatabase(databaseUrl);
  execSync('npx prisma migrate deploy', { stdio: 'inherit', env: process.env });
  await clearVolatileTables(databaseUrl);
  await clearMailOutbox();
}

/**
 * Каталог файлового транспорта: письма прошлых прогонов не должны попадать в проверки
 * «регистрация → письмо». Шаблоны приходят миграцией и не чистятся.
 */
async function clearMailOutbox(): Promise<void> {
  const dir = process.env.MAIL_OUTBOX_DIR;
  if (dir) {
    await rm(resolve(dir), { recursive: true, force: true });
  }
}


/**
 * `search.EmbeddingJob` переживает удаление товара: воркер в тестах выключен.
 * `cart.Cart` не имеет FK на товар, поэтому позиции прошлых прогонов тоже
 * чистятся перед запуском. Без этого тесты видят чужие корзины.
 */
async function clearVolatileTables(databaseUrl: string): Promise<void> {
  const client = new pg.Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    await client.query(
      'TRUNCATE TABLE "orders"."OrderStatusHistory", "orders"."OrderItem", ' +
        '"orders"."Order", "orders"."Checkout", "orders"."GuestOrderAccess", ' +
        '"payments"."PaymentEvent", "payments"."PaymentSplit", "payments"."Payment", ' +
        '"payments"."PaymentDeal", "platform"."IdempotencyRecord", ' +
        '"cart"."CartItem", "cart"."Cart", ' +
        '"cart"."GuestCartItem", "cart"."GuestCart", "identity"."Session", ' +
        '"identity"."RoleChangeEvent", ' +
        '"catalog"."ProductModerationEvent", ' +
        '"shops"."ShopModerationEvent", "shops"."ApplicationMessage", ' +
        '"shops"."BrandApplication", "shops"."BrandNote", "shops"."OnboardingChecklist", ' +
        '"editorial"."EditorialSelection", "editorial"."StorefrontSlot", ' +
        '"editorial"."CollectionItem", "editorial"."Collection", ' +
        '"community"."Favorite", "community"."BrandFollow", ' +
        '"reviews"."ReviewReply", "reviews"."ReviewModerationEvent", "reviews"."Review", ' +
        '"search"."UserInteraction", "search"."EmbeddingJob", ' +
        '"search"."ProductEmbedding", "search"."ProductSearchDoc", ' +
        '"search"."UserProductSignal", "search"."SearchCategory", ' +
        '"notifications"."NotificationOutbox", "notifications"."NotificationLog", ' +
        '"notifications"."NotificationPreference"',
    );
  } finally {
    await client.end();
  }
}

async function ensureDatabase(databaseUrl: string): Promise<void> {
  const parsed = new URL(databaseUrl);
  const database = parsed.pathname.replace(/^\//, '');
  parsed.pathname = '/postgres';

  const client = new pg.Client({ connectionString: parsed.toString() });
  await client.connect();
  try {
    const existing = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [database]);
    if (existing.rowCount === 0) {
      await client.query(`CREATE DATABASE "${database}"`);
    }
  } finally {
    await client.end();
  }
}

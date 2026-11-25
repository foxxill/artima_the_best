/**
 * Backfill: ставит задачи всем опубликованным товарам. Хеши не считаются здесь —
 * воркер сравнит `sourceHash` и не позовёт модель, если документ не изменился (MVP §7.3).
 *
 * Запуск: npm run embeddings:backfill
 */
import 'dotenv/config';
import pg from 'pg';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error('Нужен DATABASE_URL в .env');
  process.exit(1);
}

const client = new pg.Client({ connectionString: databaseUrl });
await client.connect();

try {
  const { rows } = await client.query(`
    INSERT INTO "search"."EmbeddingJob"
      ("id", "dedupeKey", "productId", "status", "attempts", "runAfter", "createdAt", "updatedAt")
    SELECT gen_random_uuid()::text, 'text:' || p."id", p."id", 'PENDING', 0, now(), now(), now()
      FROM "catalog"."Product" p
     WHERE p."status" = 'PUBLISHED'
    ON CONFLICT ("dedupeKey") DO UPDATE
       SET "status" = 'PENDING',
           "runAfter" = now(),
           "attempts" = 0,
           "lastError" = NULL,
           "updatedAt" = now()
    RETURNING 1
  `);

  console.log(`Задачи поставлены: ${rows.length}`);
  console.log('Воркер обработает их в течение нескольких секунд; проверка: npm run embeddings:status');
} finally {
  await client.end();
}

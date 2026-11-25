/**
 * Состояние векторов: задачи по статусам, последние ошибки, число документов и векторов.
 *
 * Запуск: npm run embeddings:status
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
  const jobs = await client.query(`
    SELECT "status"::text AS "status", count(*)::int AS "count"
      FROM "search"."EmbeddingJob"
     GROUP BY 1
     ORDER BY 1
  `);
  const docs = await client.query('SELECT count(*)::int AS "count" FROM "search"."ProductSearchDoc"');
  const vectors = await client.query('SELECT count(*)::int AS "count" FROM "search"."ProductEmbedding"');
  const dims = await client.query(`
    SELECT atttypmod AS "dims"
      FROM pg_attribute
     WHERE attrelid = '"search"."ProductEmbedding"'::regclass
       AND attname = 'embedding'
  `);
  const failed = await client.query(`
    SELECT "productId", "attempts", "lastError", "updatedAt"
      FROM "search"."EmbeddingJob"
     WHERE "status" = 'FAILED'
     ORDER BY "updatedAt" DESC
     LIMIT 10
  `);

  console.log(`model:    ${process.env.EMBEDDING_MODEL ?? '(не задана)'}`);
  console.log(`dims:     ${dims.rows[0]?.dims ?? '(нет колонки)'} в БД, ` +
    `${process.env.EMBEDDING_DIMENSIONS ?? '1024'} в конфиге`);
  console.log(`docs:     ${docs.rows[0].count}`);
  console.log(`vectors:  ${vectors.rows[0].count}`);
  console.log('');
  console.log('jobs:');
  if (jobs.rows.length === 0) {
    console.log('  (пусто)');
  }
  for (const row of jobs.rows) {
    console.log(`  ${row.status.padEnd(8)} ${row.count}`);
  }

  if (failed.rows.length > 0) {
    console.log('');
    console.log('failed:');
    for (const row of failed.rows) {
      console.log(`  ${row.productId}  attempts=${row.attempts}  ${row.lastError ?? ''}`);
    }
  }
} finally {
  await client.end();
}

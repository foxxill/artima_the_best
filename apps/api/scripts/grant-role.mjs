/**
 * Выдача staff-ролей из командной строки: нужна, когда в системе ещё нет администратора
 * и назначить его через админку некому. Runtime-код роли так не меняет.
 *
 * Запуск: npm run staff:grant -w art-shop-backend -- <email> <ROLE> [ROLE ...]
 */
import 'dotenv/config';
import pg from 'pg';

const STAFF_ROLES = ['ADMIN', 'MODERATOR', 'EDITOR'];

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error('Нужен DATABASE_URL в .env');
  process.exit(1);
}

const [email, ...roles] = process.argv.slice(2);
if (!email || roles.length === 0) {
  console.error('Запуск: npm run staff:grant -- <email> <ROLE> [ROLE ...]');
  process.exit(1);
}
const unknown = roles.filter((role) => !STAFF_ROLES.includes(role));
if (unknown.length > 0) {
  console.error(`Неизвестная роль: ${unknown.join(', ')}. Допустимо: ${STAFF_ROLES.join(', ')}`);
  process.exit(1);
}

const client = new pg.Client({ connectionString: databaseUrl });
await client.connect();
try {
  for (const role of roles) {
    const result = await client.query(
      `INSERT INTO "identity"."AccountRole" ("accountId", "role", "grantedAt")
       SELECT "id", $2::"identity"."Role", now()
         FROM "identity"."Account"
        WHERE "email" = $1
       ON CONFLICT ("accountId", "role") DO NOTHING`,
      [email, role],
    );
    if (result.rowCount === 0) {
      const account = await client.query(
        'SELECT 1 FROM "identity"."Account" WHERE "email" = $1',
        [email],
      );
      if (account.rowCount === 0) {
        console.error(`Аккаунт ${email} не найден — сначала зарегистрируйте его на сайте`);
        process.exitCode = 1;
        break;
      }
      console.log(`${email}: роль ${role} уже была выдана`);
      continue;
    }
    console.log(`${email}: роль ${role} выдана`);
  }
} finally {
  await client.end();
}

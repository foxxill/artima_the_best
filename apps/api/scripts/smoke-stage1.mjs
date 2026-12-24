/**
 * Ручная проверка этапа 1 на запущенном приложении.
 * Запуск: `npm run start` в одном терминале, затем `node scripts/smoke-stage1.mjs`.
 * Скрипт создаёт аккаунт и мастерскую с уникальным суффиксом и удаляет их в конце.
 */
import 'dotenv/config';
import pg from 'pg';

const BASE_URL = process.env.SMOKE_BASE_URL ?? 'http://localhost:3000';
const id = Date.now().toString(36);
const email = `smoke-stage1-${id}@example.com`;
const slug = `smoke-stage1-${id}`;
const password = process.env.SMOKE_PASSWORD ?? 'demo-password-123';

let cookie = '';
let failures = 0;

function rememberCookie(response) {
  for (const item of response.headers.getSetCookie?.() ?? []) {
    if (item.startsWith('access_token=')) {
      cookie = item.split(';')[0];
    }
  }
}

async function call(path, { method = 'GET', body } = {}) {
  const response = await fetch(`${BASE_URL}/api${path}`, {
    method,
    headers: {
      ...(body ? { 'content-type': 'application/json' } : {}),
      ...(cookie ? { cookie } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  rememberCookie(response);

  const text = await response.text();
  let payload = null;
  try {
    payload = text ? JSON.parse(text) : null;
  } catch {
    payload = text;
  }
  return { status: response.status, body: payload, headers: response.headers };
}

function check(name, condition, details) {
  if (condition) {
    console.log(`  ok   ${name}`);
  } else {
    failures += 1;
    console.log(`  FAIL ${name}: ${JSON.stringify(details)}`);
  }
}

async function cleanup() {
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  try {
    await client.query(
      'DELETE FROM shops."Shop" WHERE "ownerUserId" IN (SELECT id FROM identity."Account" WHERE email = $1)',
      [email],
    );
    await client.query(
      'DELETE FROM users."Profile" WHERE "accountId" IN (SELECT id FROM identity."Account" WHERE email = $1)',
      [email],
    );
    await client.query('DELETE FROM identity."Account" WHERE email = $1', [email]);
  } finally {
    await client.end();
  }
}

/** Новый бренд стартует в `DRAFT`: одобряем его, как это сделал бы модератор в админке. */
async function approveShop(slugValue) {
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  try {
    await client.query('UPDATE shops."Shop" SET status = \'ACTIVE\' WHERE slug = $1', [slugValue]);
  } finally {
    await client.end();
  }
}

const health = await call('/health');
check('GET /api/health = 200', health.status === 200, health);

const login = await call('/auth/register', { method: 'POST', body: { email, password } });
check('регистрация = 201', login.status === 201, login);
check('cookie access_token выставлен', cookie.length > 0, cookie);
check('роль BUYER', login.body?.user?.roles?.join(',') === 'BUYER', login.body);
check('профиль создан', login.body?.profile?.displayName === `smoke-stage1-${id}`, login.body?.profile);

const me = await call('/auth/me');
check('GET /auth/me = 200', me.status === 200, me);
check('me.email совпадает', me.body?.email === email, me.body);

const unauthorized = await fetch(`${BASE_URL}/api/auth/me`);
check('без cookie = 401', unauthorized.status === 401, unauthorized.status);

// Контракт 2.2: «мастерской нет» — это 404, а не 403 с требованием роли.
const noShopYet = await call('/shops/me');
check('до создания /shops/me = 404 SHOP_NOT_FOUND', noShopYet.status === 404 && noShopYet.body?.code === 'SHOP_NOT_FOUND', noShopYet);

const shop = await call('/shops', {
  method: 'POST',
  body: { name: 'Смоук-мастерская', slug, shippingPriceMinor: 45000 },
});
check('создание мастерской = 201', shop.status === 201, shop);
check('новая мастерская в статусе DRAFT', shop.body?.shop?.status === 'DRAFT', shop.body?.shop);
check('роли после создания: BUYER+SELLER', shop.body?.user?.roles?.join(',') === 'BUYER,SELLER', shop.body?.user);

const mine = await call('/shops/me');
check('GET /shops/me = 200', mine.status === 200, mine);
check('тариф доставки сохранён', mine.body?.shippingPriceMinor === 45000, mine.body);

const hidden = await fetch(`${BASE_URL}/api/shops/${slug}`);
check('до одобрения витрина = 404', hidden.status === 404, hidden.status);

await approveShop(slug);

const view = await fetch(`${BASE_URL}/api/shops/${slug}`);
check('витрина по slug = 200', view.status === 200, view.status);

const duplicate = await call('/shops', { method: 'POST', body: { name: 'Ещё', slug: `${slug}-2` } });
check('повторная мастерская = 409', duplicate.status === 409, duplicate);

const missing = await call('/shops/no-such-shop');
check('неизвестный slug = 404', missing.status === 404, missing);

const logout = await call('/auth/logout', { method: 'POST' });
check('logout = 204', logout.status === 204, logout.status);

await cleanup();

if (failures > 0) {
  console.error(`\nПровалено проверок: ${failures}`);
  process.exit(1);
}
console.log('\nСмоук этапа 1 пройден.');

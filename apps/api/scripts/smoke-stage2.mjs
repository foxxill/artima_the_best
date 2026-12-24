/**
 * Ручная проверка этапа 2 на запущенном приложении.
 * Требуется `npm run seed:categories` и `npm run start`.
 * Создаёт мастерскую и товар с уникальными slug, в конце удаляет свои строки.
 */
import 'dotenv/config';
import pg from 'pg';

const BASE_URL = process.env.SMOKE_BASE_URL ?? 'http://localhost:3000';
const id = Date.now().toString(36);
const email = `smoke-stage2-${id}@example.com`;
const password = process.env.SMOKE_PASSWORD ?? 'demo-password-123';
const shopSlug = `smoke2-shop-${id}`;
const productSlug = `smoke2-product-${id}`;

const cookies = new Map();
let failures = 0;

function rememberCookies(response) {
  for (const item of response.headers.getSetCookie?.() ?? []) {
    const pair = item.split(';')[0];
    const separator = pair.indexOf('=');
    if (separator > 0) {
      cookies.set(pair.slice(0, separator), pair.slice(separator + 1));
    }
  }
}

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

async function call(path, { method = 'GET', body } = {}) {
  const cookie = [...cookies].map(([name, value]) => `${name}=${value}`).join('; ');
  const csrfToken = cookies.get('csrf_token');
  const response = await fetch(`${BASE_URL}/api${path}`, {
    method,
    headers: {
      ...(body ? { 'content-type': 'application/json' } : {}),
      ...(cookie ? { cookie } : {}),
      ...(!SAFE_METHODS.has(method) && csrfToken ? { 'x-csrf-token': csrfToken } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  rememberCookies(response);

  const text = await response.text();
  let payload = null;
  try {
    payload = text ? JSON.parse(text) : null;
  } catch {
    payload = text;
  }
  return { status: response.status, body: payload };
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
  const variantsOfShop = `SELECT v."id" FROM catalog."ProductVariant" v
      JOIN catalog."Product" p ON p."id" = v."productId"
     WHERE p."shopId" IN (SELECT "id" FROM shops."Shop" WHERE "slug" = $1)`;
  const productsOfShop = `SELECT "id" FROM catalog."Product"
     WHERE "shopId" IN (SELECT "id" FROM shops."Shop" WHERE "slug" = $1)`;

  try {
    // Проекция поиска и задачи эмбеддинга не имеют FK на товар — убираем явно.
    await client.query(
      `DELETE FROM search."EmbeddingJob" WHERE "productId" IN (${productsOfShop})`,
      [shopSlug],
    );
    await client.query(
      `DELETE FROM search."ProductEmbedding" WHERE "productId" IN (${productsOfShop})`,
      [shopSlug],
    );
    await client.query(
      `DELETE FROM search."ProductSearchDoc" WHERE "productId" IN (${productsOfShop})`,
      [shopSlug],
    );
    await client.query(
      `DELETE FROM catalog."StockMovement" WHERE "variantId" IN (${variantsOfShop})`,
      [shopSlug],
    );
    await client.query(
      `DELETE FROM catalog."StockReservation" WHERE "variantId" IN (${variantsOfShop})`,
      [shopSlug],
    );
    await client.query(
      `DELETE FROM catalog."ProductVariant" WHERE "productId" IN
         (SELECT "id" FROM catalog."Product" WHERE "shopId" IN
            (SELECT "id" FROM shops."Shop" WHERE "slug" = $1))`,
      [shopSlug],
    );
    await client.query(
      'DELETE FROM catalog."Product" WHERE "shopId" IN (SELECT "id" FROM shops."Shop" WHERE "slug" = $1)',
      [shopSlug],
    );
    await client.query(
      `DELETE FROM shops."Shop" WHERE "ownerUserId" IN
         (SELECT "id" FROM identity."Account" WHERE "email" = $1)`,
      [email],
    );
    await client.query(
      'DELETE FROM users."Profile" WHERE "accountId" IN (SELECT "id" FROM identity."Account" WHERE "email" = $1)',
      [email],
    );
    await client.query('DELETE FROM identity."Account" WHERE "email" = $1', [email]);
  } finally {
    await client.end();
  }
}

/** Новый бренд стартует в `DRAFT`: для проверки каталога одобряем его, как модератор. */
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

const categories = await call('/categories');
const parent = Array.isArray(categories.body) ? categories.body[0] : undefined;
const leaf = parent?.children?.[0]?.children?.[0] ?? parent?.children?.[0] ?? parent;
check('категории засеяны (npm run seed:categories)', Boolean(leaf?.id), categories.body);

const login = await call('/auth/register', { method: 'POST', body: { email, password } });
check('регистрация мастера = 201', login.status === 201, login);

const shop = await call('/shops', {
  method: 'POST',
  body: { name: 'Смоук-2 мастерская', slug: shopSlug },
});
check('мастерская создана (201)', shop.status === 201, shop);
await approveShop(shopSlug);

const created = await call('/seller/products', {
  method: 'POST',
  body: {
    categoryId: leaf?.id,
    slug: productSlug,
    title: 'Смоук-плед',
    description: 'Плед для проверки этапа 2',
    materials: ['шерсть'],
    tags: ['уют'],
    imageUrls: ['https://example.com/smoke.png'],
    variants: [
      { title: 'Серый', priceMinor: 300_000, stockQty: 2 },
      { title: 'Бежевый', priceMinor: 350_000, stockQty: 3 },
    ],
  },
});
const productId = created.body?.id ?? '';
const firstVariantId = created.body?.variants?.[0]?.id ?? '';
const secondVariantId = created.body?.variants?.[1]?.id ?? '';
check('товар создан (201, DRAFT)', created.status === 201 && created.body?.status === 'DRAFT', created);
check('priceFromMinor = минимум', created.body?.priceFromMinor === 300_000, created.body?.priceFromMinor);
check('первый вариант основной', created.body?.variants?.[0]?.isDefault === true, created.body?.variants);

const published = await call(`/seller/products/${productId}/publish`, { method: 'POST' });
check('публикация = 201', published.status === 201 && published.body?.status === 'PUBLISHED', published);

const listing = await call(`/products?category=${leaf?.slug}&limit=48`);
check(
  'товар в листинге',
  Array.isArray(listing.body?.items) && listing.body.items.some((item) => item.slug === productSlug),
  listing.body,
);

const card = await call(`/shops/${shopSlug}/products/${productSlug}`);
check('карточка = 200', card.status === 200, card);
check('в карточке 2 варианта', card.body?.variants?.length === 2, card.body?.variants);
check(
  'availableQty второго варианта = 3',
  card.body?.variants?.[1]?.availableQty === 3,
  card.body?.variants,
);

const soldOut = await call(`/seller/products/${productId}/variants/${firstVariantId}/stock`, {
  method: 'PATCH',
  body: { stockQty: 0, note: 'смоук' },
});
check('остаток обнулён', soldOut.status === 200 && soldOut.body?.stockQty === 0, soldOut);

await call(`/seller/products/${productId}/variants/${secondVariantId}/stock`, {
  method: 'PATCH',
  body: { stockQty: 0, note: 'смоук: распродано' },
});

const inStock = await call(`/products?category=${leaf?.slug}&inStock=true&limit=48`);
check(
  'inStock=true скрывает распроданный товар',
  !inStock.body?.items?.some((item) => item.slug === productSlug),
  inStock.body?.items?.map((item) => item.slug),
);

const unlimited = await call(`/seller/products/${productId}/variants/${firstVariantId}/stock`, {
  method: 'PATCH',
  body: { stockQty: null, note: 'под заказ' },
});
check(
  'переключение в безлимит разрешено',
  unlimited.status === 200 && unlimited.body?.stockQty === null,
  unlimited,
);

const back = await call(`/products?category=${leaf?.slug}&inStock=true&limit=48`);
check(
  'безлимитный вариант снова в выдаче',
  back.body?.items?.some((item) => item.slug === productSlug),
  back.body?.items?.map((item) => item.slug),
);

const missing = await call(`/shops/${shopSlug}/products/no-such-${id}`);
check('неизвестный товар = 404', missing.status === 404, missing);

const duplicate = await call('/seller/products', {
  method: 'POST',
  body: {
    categoryId: leaf?.id,
    slug: productSlug,
    title: 'Дубль',
    description: 'Повтор того же адреса товара',
    variants: [{ title: 'Один', priceMinor: 100_000, stockQty: 1 }],
  },
});
check(
  'повтор slug = 409 PRODUCT_SLUG_TAKEN',
  duplicate.status === 409 && duplicate.body?.code === 'PRODUCT_SLUG_TAKEN',
  duplicate,
);

await cleanup();

if (failures > 0) {
  console.error(`\nПровалено проверок: ${failures}`);
  process.exit(1);
}
console.log('\nСмоук этапа 2 пройден.');

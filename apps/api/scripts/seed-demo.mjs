/**
 * Демо-данные для фронтенда: три мастерские и товары с вариантами.
 * Требуется запущенное API и `npm run seed:categories`.
 * Идемпотентен: повторный запуск не создаёт дубликаты, а публикует недостающее.
 *
 * Запуск: `npm run seed:demo`
 * Через прокси Vite (проверка cookie/same-origin): `SMOKE_BASE_URL=http://localhost:5173`.
 */
import 'dotenv/config';

const BASE_URL = process.env.SMOKE_BASE_URL ?? 'http://localhost:3000';

const SHOPS = [
  {
    email: 'demo.keramika@example.com',
    profile: {
      name: 'Керамика у моря',
      slug: 'keramika-u-morya',
      city: 'Санкт-Петербург',
      description: 'Посуда и вазы ручной лепки, глазурь морских оттенков, обжиг на дровах.',
      shippingPriceMinor: 39_000,
      pickupAvailable: true,
    },
    products: [
      {
        slug: 'chashka-s-oblachkom',
        title: 'Чашка с облачком',
        categorySlug: 'keramika',
        description: 'Тонкая керамическая чашка с рельефным облаком. Подходит для чая и какао.',
        materials: ['керамика', 'глазурь'],
        tags: ['посуда', 'море'],
        variants: [
          { title: '200 мл', priceMinor: 190_000, stockQty: 5 },
          { title: '350 мл', priceMinor: 240_000, stockQty: 2 },
        ],
      },
      {
        slug: 'vaza-volna',
        title: 'Ваза «Волна»',
        categorySlug: 'keramika',
        description: 'Ваза высотой 24 см с плавным силуэтом, рисунок глазури уникален.',
        materials: ['керамика'],
        tags: ['декор', 'ваза'],
        leadTimeDays: 7,
        variants: [{ title: '24 см', priceMinor: 420_000, stockQty: null }],
      },
      {
        slug: 'tarelka-morskaya',
        title: 'Тарелка «Морская»',
        categorySlug: 'keramika',
        description: 'Декоративная тарелка 21 см, расписана вручную. Тираж закончился.',
        materials: ['керамика'],
        tags: ['посуда'],
        variants: [{ title: '21 см', priceMinor: 280_000, stockQty: 0 }],
      },
    ],
  },
  {
    email: 'demo.tkachestvo@example.com',
    profile: {
      name: 'Ткачество Севера',
      slug: 'tkachestvo-severa',
      city: 'Вологда',
      description: 'Пледы и подушки из шерсти и льна, тканые на старинном станке. Доставка бесплатно.',
      shippingPriceMinor: 0,
      pickupAvailable: false,
    },
    products: [
      {
        slug: 'pled-krupnoy-vyazki',
        title: 'Плед крупной вязки',
        categorySlug: 'pledy',
        description: 'Плед 130×170 см из шерсти мериноса, плотная вязка, не скатывается.',
        materials: ['шерсть мериноса'],
        tags: ['уют', 'зима'],
        variants: [
          { title: 'Серый 130×170', priceMinor: 590_000, stockQty: 3 },
          { title: 'Бежевый 130×170', priceMinor: 640_000, stockQty: 2 },
        ],
      },
      {
        slug: 'podushka-iz-lna',
        title: 'Подушка из льна',
        categorySlug: 'podushki',
        description: 'Наволочка из плотного льна с ручной вышивкой, наполнитель — холлофайбер.',
        materials: ['лён', 'холлофайбер'],
        tags: ['текстиль'],
        variants: [{ title: '45×45', priceMinor: 240_000, stockQty: 4 }],
      },
      {
        slug: 'sharf-iz-shersti',
        title: 'Шарф из шерсти',
        categorySlug: 'tekstil',
        description: 'Тёплый шарф ручного ткачества, длина 180 см. Мягкий и не колется.',
        materials: ['шерсть'],
        tags: ['аксессуар'],
        variants: [{ title: '180×30', priceMinor: 320_000, stockQty: 6 }],
      },
    ],
  },
  {
    email: 'demo.svechi@example.com',
    profile: {
      name: 'Свечная мастерская',
      slug: 'svechnaya-masterskaya',
      city: 'Казань',
      description: 'Соевые свечи с деревянным фитилём: хвоя, кедр и дым костра.',
      shippingPriceMinor: 25_000,
      pickupAvailable: true,
    },
    products: [
      {
        slug: 'svecha-sosna',
        title: 'Свеча «Сосна»',
        categorySlug: 'svechi',
        description: 'Соевая свеча в керамическом стакане, аромат хвои. Горит около 35 часов.',
        materials: ['соевый воск', 'керамика'],
        tags: ['аромат', 'хвоя'],
        variants: [{ title: '180 мл', priceMinor: 90_000, stockQty: 20 }],
      },
      {
        slug: 'nabor-svechey',
        title: 'Набор из трёх свечей',
        categorySlug: 'svechi',
        description: 'Три мини-свечи: кедр, хвоя и дым костра. Подарочная упаковка.',
        materials: ['соевый воск'],
        tags: ['набор', 'подарок'],
        variants: [{ title: '3 × 60 мл', priceMinor: 250_000, stockQty: 8 }],
      },
      {
        slug: 'svecha-pod-zakaz',
        title: 'Свеча под заказ',
        categorySlug: 'svechi',
        description: 'Свеча с вашим ароматом: обсудим композицию и отливаем за три дня.',
        materials: ['соевый воск'],
        tags: ['персонализация'],
        leadTimeDays: 3,
        variants: [{ title: '180 мл', priceMinor: 120_000, stockQty: null }],
      },
    ],
  },
];

function createClient() {
  let cookie = '';

  function remember(response) {
    for (const item of response.headers.getSetCookie?.() ?? []) {
      if (item.startsWith('access_token=')) {
        cookie = item.split(';')[0];
      }
    }
  }

  return async function call(path, { method = 'GET', body } = {}) {
    const response = await fetch(`${BASE_URL}/api${path}`, {
      method,
      headers: {
        ...(body ? { 'content-type': 'application/json' } : {}),
        ...(cookie ? { cookie } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    remember(response);

    const text = await response.text();
    let payload = null;
    if (text) {
      try {
        payload = JSON.parse(text);
      } catch {
        payload = text;
      }
    }
    return { status: response.status, body: payload };
  };
}

function flattenCategories(nodes) {
  return nodes.flatMap((node) => [
    { slug: node.slug, id: node.id },
    ...flattenCategories(node.children ?? []),
  ]);
}

async function ensureShop(call, shop) {
  const login = await call('/auth/dev-login', {
    method: 'POST',
    body: { email: shop.email },
  });
  if (login.status !== 200) {
    throw new Error(`вход ${shop.email}: ${login.status} ${JSON.stringify(login.body)}`);
  }

  const existing = await call('/shops/me');
  if (existing.status === 200) {
    console.log(`  ok   мастерская ${shop.profile.slug} уже есть`);
    return existing.body;
  }
  // После этапа 1 «мастерской нет» — это 404 для любого вошедшего. Любой другой статус
  // (500, 403 от старой сборки) нельзя путать с отсутствием мастерской.
  if (existing.status !== 404) {
    throw new Error(
      `чтение ${shop.profile.slug}: ${existing.status} ${JSON.stringify(existing.body)}`,
    );
  }

  const created = await call('/shops', { method: 'POST', body: shop.profile });
  if (created.status !== 201) {
    throw new Error(
      `создание ${shop.profile.slug}: ${created.status} ${JSON.stringify(created.body)}`,
    );
  }
  console.log(`  ok   мастерская ${shop.profile.slug} создана`);
  return created.body.shop;
}

async function ensureProducts(call, shop, products, categories) {
  const list = await call('/seller/products');
  const bySlug = new Map((list.body ?? []).map((product) => [product.slug, product]));

  for (const product of products) {
    const categoryId = categories.get(product.categorySlug);
    if (!categoryId) {
      throw new Error(`нет категории ${product.categorySlug} — сначала seed:categories`);
    }

    let current = bySlug.get(product.slug);
    if (!current) {
      const created = await call('/seller/products', {
        method: 'POST',
        body: {
          categoryId,
          slug: product.slug,
          title: product.title,
          description: product.description,
          materials: product.materials,
          tags: product.tags,
          imageUrls: [
            `https://picsum.photos/seed/${product.slug}/800/800`,
            `https://picsum.photos/seed/${product.slug}-2/800/800`,
          ],
          leadTimeDays: product.leadTimeDays ?? null,
          variants: product.variants,
        },
      });
      if (created.status !== 201) {
        throw new Error(
          `товар ${product.slug}: ${created.status} ${JSON.stringify(created.body)}`,
        );
      }
      current = created.body;
    }

    if (current.status !== 'PUBLISHED') {
      const published = await call(`/seller/products/${current.id}/publish`, { method: 'POST' });
      if (published.status !== 201) {
        throw new Error(
          `публикация ${product.slug}: ${published.status} ${JSON.stringify(published.body)}`,
        );
      }
    }

    console.log(`  ok   ${shop.profile.slug} / ${product.slug}`);
  }
}

async function main() {
  const health = await fetch(`${BASE_URL}/api/health`).catch(() => null);
  if (!health || health.status !== 200) {
    throw new Error(`API недоступен по ${BASE_URL}: сначала npm run api:dev`);
  }

  const call = createClient();
  const categoriesResponse = await call('/categories');
  if (categoriesResponse.status !== 200) {
    throw new Error(`категории: ${categoriesResponse.status}`);
  }
  const categories = new Map(
    flattenCategories(categoriesResponse.body ?? []).map((category) => [
      category.slug,
      category.id,
    ]),
  );

  for (const shop of SHOPS) {
    await ensureShop(call, shop);
    await ensureProducts(call, shop, shop.products, categories);
  }

  const productsCount = SHOPS.reduce((total, shop) => total + shop.products.length, 0);
  console.log(`\nДемо-данные готовы: ${SHOPS.length} мастерских, ${productsCount} товаров.`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

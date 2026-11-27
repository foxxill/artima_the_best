/**
 * Идемпотентный справочник категорий artima.
 * Запуск: `npm run seed:categories` (нужен DATABASE_URL, сервер не требуется).
 * `path` хранится со слэшами по краям: `/dom/keramika/` — тогда поддерево
 * фильтруется одним `LIKE '/dom/%'`.
 */
import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import pg from 'pg';

const TREE = [
  {
    slug: 'odezhda',
    name: 'Одежда',
    children: [
      { slug: 'futbolki-i-hudi', name: 'Футболки и худи' },
      { slug: 'svitshoty', name: 'Свитшоты' },
      { slug: 'nosti-i-perchatki', name: 'Носки и перчатки' },
      { slug: 'golovnye-ubory', name: 'Головные уборы' },
    ],
  },
  {
    slug: 'aksessuary',
    name: 'Аксессуары',
    children: [
      { slug: 'sumki', name: 'Сумки и рюкзаки' },
      {
        slug: 'ukrasheniya',
        name: 'Украшения',
        children: [
          { slug: 'sergi', name: 'Серьги' },
          { slug: 'kolca', name: 'Кольца' },
        ],
      },
      { slug: 'chokery-i-cepochki', name: 'Чокеры и цепочки' },
      { slug: 'znachki-i-nashivki', name: 'Значки и нашивки' },
    ],
  },
  {
    slug: 'dom',
    name: 'Дом',
    children: [
      { slug: 'keramika', name: 'Керамика' },
      { slug: 'svechi', name: 'Свечи' },
      {
        slug: 'tekstil',
        name: 'Текстиль',
        children: [
          { slug: 'pledy', name: 'Пледы' },
          { slug: 'podushki', name: 'Подушки' },
        ],
      },
      { slug: 'postery', name: 'Постеры' },
      { slug: 'lampy', name: 'Лампы' },
    ],
  },
  {
    slug: 'kollektsionnoe',
    name: 'Коллекционное',
    children: [
      { slug: 'vinil', name: 'Винил' },
      { slug: 'ziny', name: 'Зины и арт-буки' },
      { slug: 'figurki', name: 'Фигурки' },
      { slug: 'stikerpaki', name: 'Стикерпаки' },
    ],
  },
  {
    slug: 'kancelariya',
    name: 'Канцелярия',
    children: [
      { slug: 'bloknoty', name: 'Блокноты' },
      { slug: 'stikery', name: 'Стикеры' },
    ],
  },
];

/**
 * Переименования старых slug'ов: выполняем UPDATE на месте, чтобы не потерять
 * товары и не создать дубль категории. Идемпотентно: если новый slug уже есть, ничего не делаем.
 */
const RENAMES = [{ from: 'dom-i-interer', to: 'dom' }];

/** Категории вне нового дерева: удаляем только пустые (без детей и товаров). */
const OBSOLETE_SLUGS = ['kartiny-i-postery', 'dekor'];

function flatten(nodes, parentSlug, parentPath, depth) {
  const result = [];
  nodes.forEach((node, index) => {
    const path = `${parentPath}${node.slug}/`;
    result.push({
      slug: node.slug,
      name: node.name,
      parentSlug,
      path,
      depth,
      position: index,
    });
    result.push(...flatten(node.children ?? [], node.slug, path, depth + 1));
  });
  return result;
}

const categories = flatten(TREE, null, '/', 0);

const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();

// Переименования — до upsert: id и дочерние категории сохраняются, товары не осиротеют.
for (const { from, to } of RENAMES) {
  const { rowCount } = await client.query(
    `UPDATE catalog."Category"
        SET "slug" = $2, "updatedAt" = now()
      WHERE "slug" = $1
        AND NOT EXISTS (SELECT 1 FROM catalog."Category" WHERE "slug" = $2)`,
    [from, to],
  );
  if (rowCount > 0) {
    console.log(`  rename ${from} -> ${to}`);
  }
}

try {
  const ids = new Map();
  for (const category of categories) {
    const { rows } = await client.query(
      `INSERT INTO catalog."Category"
         ("id", "slug", "name", "path", "depth", "position", "createdAt", "updatedAt")
       VALUES ($1, $2, $3, $4, $5, $6, now(), now())
       ON CONFLICT ("slug") DO UPDATE
         SET "name" = EXCLUDED."name",
             "path" = EXCLUDED."path",
             "depth" = EXCLUDED."depth",
             "position" = EXCLUDED."position",
             "updatedAt" = now()
       RETURNING "id"`,
      [randomUUID(), category.slug, category.name, category.path, category.depth, category.position],
    );
    ids.set(category.slug, rows[0].id);
  }

  for (const category of categories) {
    const parentId = category.parentSlug ? ids.get(category.parentSlug) : null;
    await client.query('UPDATE catalog."Category" SET "parentId" = $1 WHERE "id" = $2', [
      parentId,
      ids.get(category.slug),
    ]);
  }

  // Убираем категории, которых больше нет в дереве, но только если на них ничего не ссылается.
  for (const slug of OBSOLETE_SLUGS) {
    const { rows } = await client.query(
      `SELECT c."id",
              EXISTS (SELECT 1 FROM catalog."Product" p WHERE p."categoryId" = c."id") AS "hasProducts",
              EXISTS (SELECT 1 FROM catalog."Category" child WHERE child."parentId" = c."id") AS "hasChildren"
         FROM catalog."Category" c
        WHERE c."slug" = $1`,
      [slug],
    );
    const obsolete = rows[0];
    if (!obsolete) {
      continue;
    }
    if (obsolete.hasProducts || obsolete.hasChildren) {
      console.log(`  keep ${slug}: есть товары или подкатегории`);
      continue;
    }
    await client.query('DELETE FROM catalog."Category" WHERE "id" = $1', [obsolete.id]);
    console.log(`  removed ${slug}`);
  }

  console.log(`Категорий в справочнике: ${categories.length}`);
} finally {
  await client.end();
}

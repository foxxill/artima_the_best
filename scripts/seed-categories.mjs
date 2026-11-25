/**
 * Идемпотентный справочник категорий этапа 2.
 * Запуск: `npm run seed:categories` (нужен DATABASE_URL, сервер не требуется).
 * `path` хранится со слэшами по краям: `/dom-i-interer/tekstil/pledy/` — тогда поддерево
 * фильтруется одним `LIKE '/dom-i-interer/%'`.
 */
import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import pg from 'pg';

const TREE = [
  {
    slug: 'dom-i-interer',
    name: 'Дом и интерьер',
    children: [
      {
        slug: 'tekstil',
        name: 'Текстиль',
        children: [
          { slug: 'pledy', name: 'Пледы' },
          { slug: 'podushki', name: 'Подушки' },
        ],
      },
      {
        slug: 'dekor',
        name: 'Декор',
        children: [
          { slug: 'svechi', name: 'Свечи' },
          { slug: 'keramika', name: 'Керамика' },
        ],
      },
    ],
  },
  {
    slug: 'ukrasheniya',
    name: 'Украшения',
    children: [
      { slug: 'sergi', name: 'Серьги' },
      { slug: 'kolca', name: 'Кольца' },
    ],
  },
  {
    slug: 'kartiny-i-postery',
    name: 'Картины и постеры',
    children: [{ slug: 'postery', name: 'Постеры' }],
  },
  {
    slug: 'aksessuary',
    name: 'Аксессуары',
    children: [{ slug: 'sumki', name: 'Сумки' }],
  },
];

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

  console.log(`Категорий в справочнике: ${categories.length}`);
} finally {
  await client.end();
}

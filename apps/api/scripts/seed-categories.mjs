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
      { slug: 'svitshoty', name: 'Свитшоты и лонгсливы' },
      { slug: 'golovnye-ubory', name: 'Головные уборы' },
      { slug: 'nosti-i-perchatki', name: 'Носки и перчатки' },
      { slug: 'obuv', name: 'Обувь' },
    ],
  },
  {
    slug: 'aksessuary',
    name: 'Аксессуары',
    children: [
      { slug: 'sumki', name: 'Сумки, рюкзаки и шопперы' },
      {
        slug: 'ukrasheniya',
        name: 'Украшения ручной работы',
        children: [
          { slug: 'sergi', name: 'Серьги' },
          { slug: 'kolca', name: 'Кольца' },
          { slug: 'chokery-i-cepochki', name: 'Чокеры и цепочки' },
        ],
      },
      { slug: 'aksessuary-dlya-gadzhetov', name: 'Аксессуары для гаджетов' },
      { slug: 'parfyumeriya', name: 'Нишевая парфюмерия' },
    ],
  },
  {
    slug: 'dom',
    name: 'Дом и объекты',
    children: [
      { slug: 'svechi', name: 'Свечи' },
      { slug: 'keramika', name: 'Керамика' },
      {
        slug: 'tekstil',
        name: 'Текстиль',
        children: [
          { slug: 'pledy', name: 'Пледы' },
          { slug: 'podushki', name: 'Подушки' },
        ],
      },
      { slug: 'lampy', name: 'Лампы и светильники' },
      { slug: 'rabochee-prostranstvo', name: 'Для рабочего стола' },
      {
        slug: 'kancelariya',
        name: 'Канцелярия с дизайном',
        children: [
          { slug: 'stikery', name: 'Стикеры' },
          { slug: 'ruchki-i-zakladki', name: 'Ручки и закладки' },
        ],
      },
      { slug: 'eko-tovary', name: 'Эко-товары' },
    ],
  },
  {
    slug: 'art-print',
    name: 'Искусство и печать',
    children: [
      { slug: 'postery', name: 'Постеры и арт-принты' },
      { slug: 'grafika', name: 'Графика и иллюстрации' },
      { slug: 'fotografiya', name: 'Фотография' },
      { slug: 'ziny', name: 'Зины, арт-буки и фотокниги' },
    ],
  },
  {
    slug: 'kollektsionnoe',
    name: 'Коллекционное',
    children: [
      { slug: 'limited-dropy', name: 'Лимитированные дропы' },
      { slug: 'figurki', name: 'Фигурки' },
      { slug: 'znachki-i-nashivki', name: 'Значки и нашивки' },
      { slug: 'stikerpaki', name: 'Стикерпаки' },
      { slug: 'vinil', name: 'Винил' },
    ],
  },
  {
    slug: 'personalizaciya',
    name: 'Кастом и персонализация',
    children: [
      { slug: 'chehly', name: 'Чехлы для телефонов и ноутбуков' },
      { slug: 'bloknoty', name: 'Ежедневники и блокноты' },
      { slug: 'kruzhki-i-butylki', name: 'Кружки и бутылки' },
      { slug: 'podarochnye-nabory', name: 'Подарочные наборы' },
    ],
  },
];

/**
 * Переименования старых slug'ов: выполняем UPDATE на месте, чтобы не потерять
 * товары и не создать дубль категории. Идемпотентно: если новый slug уже есть, ничего не делаем.
 */
const RENAMES = [{ from: 'dom-i-interer', to: 'dom' }];

/**
 * Категории вне нового дерева. Прямые товары переносим в fallback, чтобы
 * `GET /api/categories` отдавал ровно шесть корней, а товары не осиротели.
 */
const OBSOLETE = [
  { slug: 'povsednevnost', fallbackSlug: 'dom' },
  { slug: 'kartiny-i-postery', fallbackSlug: 'dom' },
  { slug: 'dekor', fallbackSlug: 'dom' },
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

  // Проекция для фильтра поиска: `search` не читает `catalog.Category`.
  for (const category of categories) {
    await client.query(
      `INSERT INTO "search"."SearchCategory" ("slug", "path", "name", "updatedAt")
       VALUES ($1, $2, $3, now())
       ON CONFLICT ("slug") DO UPDATE
          SET "path" = EXCLUDED."path", "name" = EXCLUDED."name", "updatedAt" = now()`,
      [category.slug, category.path, category.name],
    );
  }

  // Убираем категории вне дерева: прямые товары переносим в fallback, детей быть не должно.
  for (const { slug, fallbackSlug } of OBSOLETE) {
    const { rows } = await client.query(
      'SELECT "id" FROM catalog."Category" WHERE "slug" = $1',
      [slug],
    );
    const obsolete = rows[0];
    if (!obsolete) {
      continue;
    }

    const fallbackId = ids.get(fallbackSlug);
    if (fallbackId) {
      const moved = await client.query(
        'UPDATE catalog."Product" SET "categoryId" = $2 WHERE "categoryId" = $1',
        [obsolete.id, fallbackId],
      );
      if (moved.rowCount > 0) {
        console.log(`  moved ${moved.rowCount} product(s) ${slug} -> ${fallbackSlug}`);
      }
    }

    const { rows: children } = await client.query(
      'SELECT 1 FROM catalog."Category" child WHERE child."parentId" = $1 LIMIT 1',
      [obsolete.id],
    );
    if (children.length > 0) {
      console.log(`  keep ${slug}: есть подкатегории`);
      continue;
    }

    const { rows: products } = await client.query(
      'SELECT 1 FROM catalog."Product" p WHERE p."categoryId" = $1 LIMIT 1',
      [obsolete.id],
    );
    if (products.length > 0) {
      console.log(`  keep ${slug}: есть товары без fallback`);
      continue;
    }

    await client.query('DELETE FROM catalog."Category" WHERE "id" = $1', [obsolete.id]);
    // Проекция поиска не должна хранить удалённую категорию.
    await client.query('DELETE FROM "search"."SearchCategory" WHERE "slug" = $1', [slug]);
    console.log(`  removed ${slug}`);
  }

  console.log(`Категорий в справочнике: ${categories.length}`);
} finally {
  await client.end();
}

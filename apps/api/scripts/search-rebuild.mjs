/**
 * Одноразовый backfill `search.ProductSearchDoc` из `catalog.*`.
 * Runtime-код этого не делает: скрипт — явное исключение для миграции данных.
 *
 * Запуск: npm run search:rebuild
 */
import 'dotenv/config';
import { createHash } from 'node:crypto';
import pg from 'pg';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error('Нужен DATABASE_URL в .env');
  process.exit(1);
}

const model = process.env.EMBEDDING_MODEL ?? '';
const dimensions = Number(process.env.EMBEDDING_DIMENSIONS ?? 1024);

function normalize(value) {
  return String(value ?? '').replace(/\s+/g, ' ').trim();
}

function sentence(value) {
  const text = normalize(value).replace(/[.;]+$/, '');
  return text.length === 0 ? '' : `${text}.`;
}

function cleanList(values) {
  return (values ?? []).map(normalize).filter((value) => value.length > 0);
}

function formatVariant(variant) {
  const title = normalize(variant.title);
  const attributes = Object.entries(variant.attributes ?? {})
    .map(([key, value]) => [normalize(key), normalize(value)])
    .filter(([key, value]) => key.length > 0 && value.length > 0)
    .map(([key, value]) => `${key}: ${value}`);
  return attributes.length > 0 ? `${title} (${attributes.join(', ')})` : title;
}

/** Должен совпадать с `src/modules/search/domain/build-document.ts`. */
function buildDocument(source) {
  const lines = [sentence(source.title)];
  const category = normalize(source.categoryTitle || source.categoryPath);
  if (category.length > 0) lines.push(`Категория: ${category}.`);
  const materials = cleanList(source.materials);
  if (materials.length > 0) lines.push(`Материалы: ${materials.join(', ')}.`);
  const tags = cleanList(source.tags);
  if (tags.length > 0) lines.push(`Теги: ${tags.join(', ')}.`);
  const description = normalize(source.description);
  if (description.length > 0) lines.push(`Описание: ${description}`);
  const variants = (source.variants ?? []).map(formatVariant).filter((line) => line.length > 0);
  if (variants.length > 0) lines.push(`Варианты: ${variants.join('; ')}.`);
  return lines.filter((line) => line.length > 0).join('\n');
}

function hashDocument(document) {
  return createHash('sha256').update(`${model}:${dimensions}\n${document}`).digest('hex');
}

const client = new pg.Client({ connectionString: databaseUrl });
await client.connect();

try {
  const categories = await client.query(
    `SELECT "slug", "path", "name", "isActive", "position" FROM "catalog"."Category"`,
  );
  for (const category of categories.rows) {
    await client.query(
      `INSERT INTO "search"."SearchCategory" ("slug", "path", "name", "isActive", "position", "updatedAt")
       VALUES ($1, $2, $3, $4, $5, now())
       ON CONFLICT ("slug") DO UPDATE
          SET "path" = EXCLUDED."path",
              "name" = EXCLUDED."name",
              "isActive" = EXCLUDED."isActive",
              "position" = EXCLUDED."position",
              "updatedAt" = now()`,
      [category.slug, category.path, category.name, category.isActive, category.position],
    );
  }
  console.log(`Категории: ${categories.rowCount}`);

  const products = await client.query(`
    SELECT p."id", p."shopId", p."slug", p."title", p."description",
           p."materials", p."tags", p."priceFromMinor",
           p."status"::text AS "status", p."isHidden", p."moderationHiddenAt",
           p."publishedAt", p."salesCount",
           p."imageCardUrls", p."imageThumbUrls",
           c."path" AS "categoryPath", c."name" AS "categoryTitle",
           COALESCE((
             SELECT json_agg(
                      json_build_object('title', v."title", 'attributes', v."attributes")
                      ORDER BY v."isDefault" DESC, v."createdAt" ASC
                    )
               FROM "catalog"."ProductVariant" v
              WHERE v."productId" = p."id" AND v."isActive"
           ), '[]'::json) AS "variants",
           EXISTS (
             SELECT 1 FROM "catalog"."ProductVariant" v
              WHERE v."productId" = p."id" AND v."isActive"
                AND (v."stockQty" IS NULL OR v."stockQty" - v."reservedQty" > 0)
           ) AS "inStock"
      FROM "catalog"."Product" p
      JOIN "catalog"."Category" c ON c."id" = p."categoryId"
     ORDER BY p."id"
  `);

  let published = 0;
  for (const row of products.rows) {
    const document = buildDocument(row);
    const sourceHash = hashDocument(document);
    await client.query(
      `INSERT INTO "search"."ProductSearchDoc"
         ("productId", "shopId", "categoryPath", "categoryTitle", "title", "slug",
          "description", "materials", "tags", "variants", "document", "priceFromMinor",
          "inStock", "isPublished", "isHidden", "salesCount", "imageCardUrls",
          "imageThumbUrls", "sourceHash", "sourceVersion", "publishedAt", "updatedAt")
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,0,$20,now())
       ON CONFLICT ("productId") DO UPDATE
          SET "shopId" = EXCLUDED."shopId",
              "categoryPath" = EXCLUDED."categoryPath",
              "categoryTitle" = EXCLUDED."categoryTitle",
              "title" = EXCLUDED."title",
              "slug" = EXCLUDED."slug",
              "description" = EXCLUDED."description",
              "materials" = EXCLUDED."materials",
              "tags" = EXCLUDED."tags",
              "variants" = EXCLUDED."variants",
              "document" = EXCLUDED."document",
              "priceFromMinor" = EXCLUDED."priceFromMinor",
              "inStock" = EXCLUDED."inStock",
              "isPublished" = EXCLUDED."isPublished",
              "isHidden" = EXCLUDED."isHidden",
              "salesCount" = EXCLUDED."salesCount",
              "imageCardUrls" = EXCLUDED."imageCardUrls",
              "imageThumbUrls" = EXCLUDED."imageThumbUrls",
              "sourceHash" = EXCLUDED."sourceHash",
              "sourceVersion" = "search"."ProductSearchDoc"."sourceVersion" + 1,
              "publishedAt" = EXCLUDED."publishedAt",
              "updatedAt" = now()`,
      [
        row.id,
        row.shopId,
        row.categoryPath,
        row.categoryTitle,
        row.title,
        row.slug,
        row.description,
        row.materials,
        row.tags,
        JSON.stringify(row.variants),
        document,
        row.priceFromMinor,
        row.inStock,
        row.status === 'PUBLISHED',
        row.isHidden || row.moderationHiddenAt !== null,
        row.salesCount,
        row.imageCardUrls,
        row.imageThumbUrls,
        sourceHash,
        row.publishedAt,
      ],
    );

    if (row.status === 'PUBLISHED') {
      published += 1;
      await client.query(
        `INSERT INTO "search"."EmbeddingJob"
           ("id", "dedupeKey", "productId", "status", "attempts", "runAfter", "createdAt", "updatedAt")
         VALUES (gen_random_uuid()::text, $1, $2, 'PENDING', 0, now(), now(), now())
         ON CONFLICT ("dedupeKey") DO UPDATE
            SET "status" = 'PENDING', "runAfter" = now(), "attempts" = 0,
                "lastError" = NULL, "updatedAt" = now()`,
        [`text:${row.id}`, row.id],
      );
    }
  }

  console.log(`Товары: ${products.rowCount}, задач: ${published}`);
  console.log('Проверка: npm run embeddings:status');
} finally {
  await client.end();
}

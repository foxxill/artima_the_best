import { Injectable } from '@nestjs/common';
import { isUniqueViolation, isUniqueViolationOn } from '../../../shared/database/prisma-errors.js';
import { PrismaService } from '../../../shared/database/prisma.service.js';
import { DomainError } from '../../../shared/kernel/errors/domain-error.js';
import type { BrandProductStats } from '../../../shared/kernel/catalog/brand-catalog.port.js';
import { Prisma } from '../../../generated/prisma/client.js';
import {
  encodeListingCursor,
  type ListingCursor,
  type ListingSort,
} from '../domain/listing-cursor.js';
import type { ProductAttributeRow } from '../domain/product-attributes.js';
import type { AttributeFilter } from '../domain/attribute-filter.js';
import type { QualityIssue } from '../domain/listing-quality.js';
import type { ModerationFieldReasons } from '../domain/moderation-queue.js';
import type {
  ProductAvailabilityMode,
  ProductListPage,
  ProductListQuery,
  ProductListRow,
  ProductModerationEvent,
  ProductReviewState,
  ProductStatus,
  ProductVariant,
  ProductWithVariants,
  SellableVariant,
} from '../domain/product.entity.js';
import {
  ProductRepository,
  type ApplyModerationDecisionData,
  type CategoryPriceStats,
  type CreateProductData,
  type ModerationQueueFilter,
  type ModerationQueueRow,
  type ProductImageData,
  type ProductImageSource,
  type SetModerationHiddenData,
  type SetReviewResultData,
  type SyncVariantData,
  type UpdateProductData,
} from '../domain/product.repository.js';
import type { DbTransaction } from '../../../shared/kernel/persistence/transaction.js';

/**
 * Товар виден на витрине, только если видима вся ветка его категории:
 * флаг скрытого предка скрывает всё поддерево (этап 1.3).
 */
const VISIBLE_CATEGORY_FILTER = Prisma.sql`AND NOT EXISTS (
              SELECT 1
              FROM "catalog"."Category" hidden_category
              WHERE hidden_category."isActive" = false
                AND c."path" LIKE hidden_category."path" || '%'
            )`;

interface VariantRow {
  id: string;
  productId: string;
  shopId: string;
  title: string;
  attributes: unknown;
  /** Оси варианта (этап 2.4). */
  axisValues: unknown;
  /** Артикул бренда (этап 2.4). */
  sku: string | null;
  /** Фото варианта — файл `media` из галереи товара (этап 2.4). */
  imageMediaId: string | null;
  priceMinor: number;
  stockQty: number | null;
  reservedQty: number;
  version: number;
  isDefault: boolean;
  isActive: boolean;
  leadTimeDays: number | null;
}

interface ProductRow {
  id: string;
  shopId: string;
  categoryId: string;
  slug: string;
  title: string;
  description: string;
  materials: string[];
  tags: string[];
  imageUrls: string[];
  imageCardUrls: string[];
  imageThumbUrls: string[];
  status: string;
  isHidden: boolean;
  moderationHiddenAt: Date | null;
  moderationNote: string | null;
  reviewState: string;
  qualityScore: number | null;
  qualityIssues: unknown;
  submittedAt: Date | null;
  reviewDeadlineAt: Date | null;
  publishedAt: Date | null;
  priceFromMinor: number;
  leadTimeDays: number | null;
  availabilityMode: string;
  productionDaysMin: number | null;
  productionDaysMax: number | null;
  preorderShipDate: Date | null;
  editionSize: number | null;
  editionNumber: number | null;
  scheduledPublishAt: Date | null;
  salesCount: number;
  createdAt: Date;
  updatedAt: Date;
  variants: VariantRow[];
  images?: { mediaId: string | null }[];
}

interface ModerationEventRow {
  id: string;
  productId: string;
  action: string;
  internalReason: string | null;
  publicMessage: string | null;
  decisionCode: string | null;
  fieldReasons: unknown;
  scope: string;
  policyVersion: string | null;
  actorUserId: string;
  createdAt: Date;
}

interface ListingRow {
  id: string;
  shopId: string;
  slug: string;
  title: string;
  priceFromMinor: number;
  imageUrls: string[] | null;
  imageThumbUrls: string[] | null;
  publishedAt: Date;
  leadTimeDays: number | null;
  availabilityMode: string;
  productionDaysMin: number | null;
  productionDaysMax: number | null;
  tags: string[] | null;
  categorySlug: string;
  categoryName: string;
}

@Injectable()
export class PrismaProductRepository extends ProductRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async listPublished(query: ProductListQuery): Promise<ProductListPage> {
    if (query.shopIds.length === 0) {
      // Витринных мастерских нет: в SQL с `IN ()` идти незачем.
      return { rows: [], nextCursor: null };
    }

    const categoryPath = query.categoryPath ?? null;
    const minPriceMinor = query.minPriceMinor ?? null;
    const maxPriceMinor = query.maxPriceMinor ?? null;
    // Теги — скалярные параметры через `Prisma.join`: массивы в raw-запросах Prisma
    // требуют явной типизации, а `IN` со строками работает предсказуемо.
    const tagsFilter =
      query.tags && query.tags.length > 0
        ? Prisma.sql`AND EXISTS (
              SELECT 1
              FROM unnest(p."tags") AS tag(value)
              WHERE lower(tag.value) IN (${Prisma.join(query.tags)})
            )`
        : Prisma.empty;

    // Характеристики (этап 1.3): каждый код — свой `EXISTS` (`AND` между кодами),
    // значения внутри кода объединены `OR`. Джойна к `ProductAttribute` в выборке нет.
    const attributesFilter =
      query.attributes.length > 0
        ? Prisma.join(query.attributes.map(attributeFilterCondition), '\n        ')
        : Prisma.empty;

    const { cursorCondition, orderBy } = listingOrder(query.sort, query.cursor);
    const limit = query.limit;

    // MVP: сырой запрос, потому что «в наличии» — это `stockQty - reservedQty > 0`,
    // а keyset-курсор — сравнение пары `(ключ сортировки, id)`; ни то, ни другое
    // Prisma-фильтрами не выразить. `shops."Shop"` не джойнится: id витринных
    // мастерских приходят из `shops` (MVP §4).
    const rows = await this.prisma.$queryRaw<ListingRow[]>(Prisma.sql`
      SELECT p."id"             AS "id",
             p."shopId"         AS "shopId",
             p."slug"           AS "slug",
             p."title"          AS "title",
             p."priceFromMinor" AS "priceFromMinor",
             p."imageCardUrls"  AS "imageUrls",
             p."imageThumbUrls" AS "imageThumbUrls",
             p."publishedAt"    AS "publishedAt",
             p."leadTimeDays"   AS "leadTimeDays",
             p."availabilityMode" AS "availabilityMode",
             p."productionDaysMin" AS "productionDaysMin",
             p."productionDaysMax" AS "productionDaysMax",
             p."tags"           AS "tags",
             c."slug"           AS "categorySlug",
             c."name"           AS "categoryName"
      FROM "catalog"."Product" p
      JOIN "catalog"."Category" c ON c."id" = p."categoryId"
      WHERE p."status" = 'PUBLISHED'::"catalog"."ProductStatus"
        AND p."isHidden" = false
        AND p."moderationHiddenAt" IS NULL
        AND p."publishedAt" IS NOT NULL
        ${VISIBLE_CATEGORY_FILTER}
        AND p."shopId" IN (${Prisma.join(query.shopIds)})
        AND (${categoryPath}::text IS NULL OR c."path" LIKE ${categoryPath}::text || '%')
        AND (${minPriceMinor}::int IS NULL OR p."priceFromMinor" >= ${minPriceMinor}::int)
        AND (${maxPriceMinor}::int IS NULL OR p."priceFromMinor" <= ${maxPriceMinor}::int)
        AND (${!query.inStock}::boolean OR EXISTS (
              SELECT 1
              FROM "catalog"."ProductVariant" v
              WHERE v."productId" = p."id"
                AND v."isActive"
                AND (v."stockQty" IS NULL OR v."stockQty" - v."reservedQty" > 0)
            ))
        ${tagsFilter}
        ${attributesFilter}
        ${cursorCondition}
      ${orderBy}
      LIMIT ${limit + 1}
    `);

    const page = rows.slice(0, limit).map(toListRow);
    const last = page.at(-1);
    const hasMore = rows.length > query.limit;

    return {
      rows: page,
      nextCursor:
        hasMore && last
          ? encodeListingCursor(
              query.sort === 'new'
                ? { sort: 'new', publishedAt: last.publishedAt, id: last.id }
                : { sort: query.sort, priceMinor: last.priceFromMinor, id: last.id },
            )
          : null,
    };
  }

  async listPublishedByIds(
    ids: readonly string[],
    shopIds: readonly string[],
  ): Promise<ProductListRow[]> {
    if (ids.length === 0 || shopIds.length === 0) {
      return [];
    }

    // Условия видимости те же, что у `listPublished`: скрытие модератором
    // (`moderationHiddenAt IS NULL`) не даёт товару вернуться в подборку.
    const rows = await this.prisma.$queryRaw<ListingRow[]>(Prisma.sql`
      SELECT p."id"             AS "id",
             p."shopId"         AS "shopId",
             p."slug"           AS "slug",
             p."title"          AS "title",
             p."priceFromMinor" AS "priceFromMinor",
             p."imageCardUrls"  AS "imageUrls",
             p."imageThumbUrls" AS "imageThumbUrls",
             p."publishedAt"    AS "publishedAt",
             p."leadTimeDays"   AS "leadTimeDays",
             p."availabilityMode" AS "availabilityMode",
             p."productionDaysMin" AS "productionDaysMin",
             p."productionDaysMax" AS "productionDaysMax",
             p."tags"           AS "tags",
             c."slug"           AS "categorySlug",
             c."name"           AS "categoryName"
      FROM "catalog"."Product" p
      JOIN "catalog"."Category" c ON c."id" = p."categoryId"
      WHERE p."status" = 'PUBLISHED'::"catalog"."ProductStatus"
        AND p."isHidden" = false
        AND p."moderationHiddenAt" IS NULL
        AND p."publishedAt" IS NOT NULL
        ${VISIBLE_CATEGORY_FILTER}
        AND p."shopId" IN (${Prisma.join(shopIds)})
        AND p."id" IN (${Prisma.join(ids)})
    `);

    return rows.map(toListRow);
  }

  async listNewestPublishedByShopIds(
    shopIds: readonly string[],
    limit: number,
  ): Promise<ProductListRow[]> {
    if (shopIds.length === 0) {
      return [];
    }

    // Видимость та же, что у `listPublished`: скрытые и снятые модератором товары
    // в ленту подписок не попадают.
    const rows = await this.prisma.$queryRaw<ListingRow[]>(Prisma.sql`
      SELECT p."id"             AS "id",
             p."shopId"         AS "shopId",
             p."slug"           AS "slug",
             p."title"          AS "title",
             p."priceFromMinor" AS "priceFromMinor",
             p."imageCardUrls"  AS "imageUrls",
             p."imageThumbUrls" AS "imageThumbUrls",
             p."publishedAt"    AS "publishedAt",
             p."leadTimeDays"   AS "leadTimeDays",
             p."availabilityMode" AS "availabilityMode",
             p."productionDaysMin" AS "productionDaysMin",
             p."productionDaysMax" AS "productionDaysMax",
             p."tags"           AS "tags",
             c."slug"           AS "categorySlug",
             c."name"           AS "categoryName"
      FROM "catalog"."Product" p
      JOIN "catalog"."Category" c ON c."id" = p."categoryId"
      WHERE p."status" = 'PUBLISHED'::"catalog"."ProductStatus"
        AND p."isHidden" = false
        AND p."moderationHiddenAt" IS NULL
        AND p."publishedAt" IS NOT NULL
        ${VISIBLE_CATEGORY_FILTER}
        AND p."shopId" IN (${Prisma.join(shopIds)})
      ORDER BY p."publishedAt" DESC, p."id" DESC
      LIMIT ${limit}
    `);

    return rows.map(toListRow);
  }

  async findByShopAndSlug(shopId: string, slug: string): Promise<ProductWithVariants | null> {
    const row = await this.prisma.product.findUnique({
      where: { shopId_slug: { shopId, slug } },
      include: { variants: { orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }] }, images: { orderBy: { position: 'asc' }, select: { mediaId: true } } },
    });
    return row ? toProduct(row) : null;
  }

  async findByShopAndId(shopId: string, productId: string): Promise<ProductWithVariants | null> {
    const row = await this.prisma.product.findFirst({
      where: { id: productId, shopId },
      include: { variants: { orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }] }, images: { orderBy: { position: 'asc' }, select: { mediaId: true } } },
    });
    return row ? toProduct(row) : null;
  }

  async findById(productId: string): Promise<ProductWithVariants | null> {
    const row = await this.prisma.product.findUnique({
      where: { id: productId },
      include: { variants: { orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }] }, images: { orderBy: { position: 'asc' }, select: { mediaId: true } } },
    });
    return row ? toProduct(row) : null;
  }

  async findImages(productId: string): Promise<ProductImageSource[]> {
    const rows = await this.prisma.productImage.findMany({
      where: { productId },
      orderBy: [{ position: 'asc' }, { id: 'asc' }],
      select: { mediaId: true, externalUrl: true, position: true, isCover: true, alt: true },
    });
    return rows.map((row) => ({
      mediaId: row.mediaId,
      externalUrl: row.externalUrl,
      position: row.position,
      isCover: row.isCover,
      alt: row.alt,
    }));
  }

  async findByIds(ids: readonly string[]): Promise<ProductWithVariants[]> {
    if (ids.length === 0) {
      return [];
    }
    const rows = await this.prisma.product.findMany({
      where: { id: { in: [...ids] } },
      include: { variants: { orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }] }, images: { orderBy: { position: 'asc' }, select: { mediaId: true } } },
    });
    return rows.map(toProduct);
  }

  async listByShop(shopId: string): Promise<ProductWithVariants[]> {
    const rows = await this.prisma.product.findMany({
      where: { shopId },
      orderBy: { createdAt: 'desc' },
      include: { variants: { orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }] }, images: { orderBy: { position: 'asc' }, select: { mediaId: true } } },
    });
    return rows.map(toProduct);
  }

  async countByShop(shopId: string): Promise<BrandProductStats> {
    const [byStatus, hidden] = await Promise.all([
      this.prisma.product.groupBy({
        by: ['status'],
        where: { shopId },
        _count: { _all: true },
      }),
      this.prisma.product.count({ where: { shopId, moderationHiddenAt: { not: null } } }),
    ]);
    const count = (status: string): number =>
      byStatus.find((row) => row.status === status)?._count._all ?? 0;
    const published = count('PUBLISHED');
    const draft = count('DRAFT');
    const archived = count('ARCHIVED');
    return { total: published + draft + archived, published, draft, archived, hidden };
  }

  async listByShopIds(shopIds: readonly string[]): Promise<ProductWithVariants[]> {
    if (shopIds.length === 0) {
      return [];
    }
    const rows = await this.prisma.product.findMany({
      where: { shopId: { in: [...shopIds] } },
      orderBy: { createdAt: 'desc' },
      include: { variants: { orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }] }, images: { orderBy: { position: 'asc' }, select: { mediaId: true } } },
    });
    return rows.map(toProduct);
  }

  async listIdsByCategoryIds(ids: readonly string[]): Promise<string[]> {
    if (ids.length === 0) {
      return [];
    }
    const rows = await this.prisma.product.findMany({
      where: { categoryId: { in: [...ids] } },
      select: { id: true },
    });
    return rows.map((row) => row.id);
  }

  async countByCategoryIds(ids: readonly string[]): Promise<ReadonlyMap<string, number>> {
    if (ids.length === 0) {
      return new Map();
    }
    const rows = await this.prisma.product.groupBy({
      by: ['categoryId'],
      where: { categoryId: { in: [...ids] } },
      _count: { _all: true },
    });
    return new Map(rows.map((row) => [row.categoryId, row._count._all]));
  }

  async create(data: CreateProductData): Promise<ProductWithVariants> {
    try {
      const row = await this.prisma.product.create({
        data: {
          ...(data.id ? { id: data.id } : {}),
          shopId: data.shopId,
          categoryId: data.categoryId,
          slug: data.slug,
          title: data.title,
          description: data.description,
          materials: [...data.materials],
          tags: [...data.tags],
          imageUrls: data.images.map((image) => image.url),
          imageCardUrls: data.images.map((image) => image.cardUrl),
          imageThumbUrls: data.images.map((image) => image.thumbUrl),
          images: {
            create: data.images.map(toProductImageValues),
          },
          leadTimeDays: data.leadTimeDays,
          availabilityMode: data.availabilityMode ?? 'IN_STOCK',
          productionDaysMin: data.productionDaysMin ?? null,
          productionDaysMax: data.productionDaysMax ?? null,
          preorderShipDate: data.preorderShipDate ?? null,
          editionSize: data.editionSize ?? null,
          editionNumber: data.editionNumber ?? null,
          priceFromMinor: data.priceFromMinor,
          variants: {
            create: data.variants.map((variant) => ({
              shopId: data.shopId,
              title: variant.title,
              attributes: { ...variant.attributes },
              axisValues: { ...variant.axisValues },
              sku: variant.sku,
              imageMediaId: variant.imageMediaId,
              priceMinor: variant.priceMinor,
              stockQty: variant.stockQty,
              isDefault: variant.isDefault,
              leadTimeDays: variant.leadTimeDays,
              isActive: variant.isActive ?? true,
            })),
          },
          // Значения характеристик пишутся вложенной записью: одна транзакция с товаром.
          ...(data.attributes && data.attributes.length > 0
            ? { attributes: { create: data.attributes.map(toProductAttributeValues) } }
            : {}),
        },
        include: { variants: { orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }] }, images: { orderBy: { position: 'asc' }, select: { mediaId: true } } },
      });
      return toProduct(row);
    } catch (error) {
      if (isUniqueViolation(error)) {
        if (isUniqueViolationOn(error, 'slug')) {
          throw DomainError.conflict('PRODUCT_SLUG_TAKEN', 'Этот адрес товара уже занят');
        }
        if (isUniqueViolationOn(error, 'ProductVariant_shopId_sku_key')) {
          throw DomainError.conflict('VARIANT_SKU_TAKEN', 'SKU уже занят в бренде');
        }
        if (isUniqueViolationOn(error, 'ProductVariant_axes_active_uq')) {
          throw DomainError.validation('VARIANT_CONFLICT', 'Комбинация осей повторяется');
        }
        throw DomainError.conflict(
          'VARIANT_CONFLICT',
          'Варианты: повтор названия или второй вариант по умолчанию',
        );
      }
      throw error;
    }
  }

  async update(
    shopId: string,
    productId: string,
    data: UpdateProductData,
    transaction?: DbTransaction,
  ): Promise<ProductWithVariants | null> {
    const existing = await this.prisma.product.findFirst({
      where: { id: productId, shopId },
      select: { id: true },
    });
    if (!existing) {
      return null;
    }

    const execute = async (tx: Prisma.TransactionClient) => {
      if (data.images) {
        // Галерея заменяется целиком: порядок и обложка приходят от клиента.
        await tx.productImage.deleteMany({ where: { productId } });
        if (data.images.length > 0) {
          await tx.productImage.createMany({
            data: data.images.map((image) => ({ productId, ...toProductImageValues(image) })),
          });
        }
      }

      // Фото варианта ссылаются на файлы галереи: удалённые файлы освобождают варианты.
      if (data.images) {
        const nextMediaIds = data.images.flatMap((image) =>
          image.mediaId === null ? [] : [image.mediaId],
        );
        await tx.productVariant.updateMany({
          where: nextMediaIds.length > 0
            ? { productId, imageMediaId: { not: null, notIn: nextMediaIds } }
            : { productId, imageMediaId: { not: null } },
          data: { imageMediaId: null },
        });
      }

      if (data.attributes) {
        // Характеристики заменяются целиком: `undefined` — не трогаем, `[]` — очищаем.
        await tx.productAttribute.deleteMany({ where: { productId } });
        if (data.attributes.length > 0) {
          await tx.productAttribute.createMany({
            data: data.attributes.map((row) => ({ productId, ...toProductAttributeValues(row) })),
          });
        }
      }

      return tx.product.update({
        where: { id: productId },
        data: {
          categoryId: data.categoryId,
          title: data.title,
          description: data.description,
          materials: data.materials ? [...data.materials] : undefined,
          tags: data.tags ? [...data.tags] : undefined,
          ...(data.images
            ? {
                imageUrls: data.images.map((image) => image.url),
                imageCardUrls: data.images.map((image) => image.cardUrl),
                imageThumbUrls: data.images.map((image) => image.thumbUrl),
              }
            : {}),
          leadTimeDays: data.leadTimeDays,
          availabilityMode: data.availabilityMode,
          productionDaysMin: data.productionDaysMin,
          productionDaysMax: data.productionDaysMax,
          preorderShipDate: data.preorderShipDate,
          editionSize: data.editionSize,
          editionNumber: data.editionNumber,
          priceFromMinor: data.priceFromMinor,
        },
        include: { variants: { orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }] }, images: { orderBy: { position: 'asc' }, select: { mediaId: true } } },
      });
    };

    const row = transaction
      ? await execute(asTransaction(transaction))
      : await this.prisma.$transaction(execute);

    return toProduct(row);
  }

  async publish(
    shopId: string,
    productId: string,
    priceFromMinor: number,
    publishedAt: Date | null,
    transaction?: DbTransaction,
  ): Promise<ProductWithVariants | null> {
    const existing = await this.prisma.product.findFirst({
      where: { id: productId, shopId },
      select: { id: true },
    });
    if (!existing) {
      return null;
    }

    const db = transaction ? asTransaction(transaction) : this.prisma;
    const row = await db.product.update({
      where: { id: productId },
      data: {
        status: 'PUBLISHED',
        priceFromMinor,
        // Ручная и отложенная публикация снимают расписание (этап 7 «Кабинеты v1»).
        scheduledPublishAt: null,
        ...(publishedAt ? { publishedAt } : {}),
      },
      include: { variants: { orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }] }, images: { orderBy: { position: 'asc' }, select: { mediaId: true } } },
    });
    return toProduct(row);
  }

  async setStatus(
    shopId: string,
    productId: string,
    status: ProductStatus,
    transaction?: DbTransaction,
  ): Promise<ProductWithVariants | null> {
    if (!(await this.ownsProduct(shopId, productId))) {
      return null;
    }
    const db = transaction ? asTransaction(transaction) : this.prisma;
    const row = await db.product.update({
      where: { id: productId },
      // Любая смена статуса снимает расписание: черновик с датой больше не «запланирован».
      data: { status, scheduledPublishAt: null },
      include: { variants: { orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }] }, images: { orderBy: { position: 'asc' }, select: { mediaId: true } } },
    });
    return toProduct(row);
  }

  async delete(
    shopId: string,
    productId: string,
    transaction?: DbTransaction,
  ): Promise<boolean> {
    const execute = async (tx: Prisma.TransactionClient): Promise<boolean> => {
      const owned = await tx.product.findFirst({
        where: { id: productId, shopId },
        select: { id: true },
      });
      if (!owned) {
        return false;
      }
      // `StockMovement.variant` — `onDelete: Restrict`: ручные правки остатка черновика
      // уходят вместе с ним (заказов у такого товара нет — проверено сервисом).
      await tx.stockMovement.deleteMany({ where: { variant: { productId } } });
      await tx.product.delete({ where: { id: productId } });
      return true;
    };

    return transaction
      ? execute(asTransaction(transaction))
      : this.prisma.$transaction(execute);
  }

  async archiveSoldOutOneOfAKind(
    productIds: readonly string[],
    transaction?: DbTransaction,
  ): Promise<readonly string[]> {
    if (productIds.length === 0) {
      return [];
    }
    const execute = async (tx: Prisma.TransactionClient): Promise<readonly string[]> => {
      // Условие то же, что у доменного `isSoldOutOneOfAKind`: единственный экземпляр
      // без доступного остатка. `UPDATE` в транзакции оплаты — гонок с покупателем нет.
      const rows = await tx.$queryRaw<{ id: string }[]>`
        UPDATE "catalog"."Product" p
           SET "status" = 'ARCHIVED'::"catalog"."ProductStatus",
               "scheduledPublishAt" = NULL,
               "updatedAt" = now()
         WHERE p."id" IN (${Prisma.join([...productIds])})
           AND p."status" = 'PUBLISHED'::"catalog"."ProductStatus"
           AND p."availabilityMode" = 'ONE_OF_A_KIND'::"catalog"."AvailabilityMode"
           AND NOT EXISTS (
             SELECT 1
               FROM "catalog"."ProductVariant" v
              WHERE v."productId" = p."id"
                AND v."isActive"
                AND (v."stockQty" IS NULL OR v."stockQty" - v."reservedQty" > 0)
           )
        RETURNING p."id"
      `;
      return rows.map((row) => row.id);
    };

    return transaction
      ? execute(asTransaction(transaction))
      : this.prisma.$transaction(execute);
  }

  async setScheduledPublishAt(
    shopId: string,
    productId: string,
    publishAt: Date | null,
  ): Promise<ProductWithVariants | null> {
    if (!(await this.ownsProduct(shopId, productId))) {
      return null;
    }
    const row = await this.prisma.product.update({
      where: { id: productId },
      data: { scheduledPublishAt: publishAt },
      include: { variants: { orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }] }, images: { orderBy: { position: 'asc' }, select: { mediaId: true } } },
    });
    return toProduct(row);
  }

  /** Очередь воркера отложенной публикации: черновики со сроком не позже `now`. */
  async listScheduledDue(now: Date, limit: number): Promise<ProductWithVariants[]> {
    if (limit <= 0) {
      return [];
    }
    const rows = await this.prisma.product.findMany({
      where: { status: 'DRAFT', scheduledPublishAt: { not: null, lte: now } },
      orderBy: [{ scheduledPublishAt: 'asc' }, { id: 'asc' }],
      take: limit,
      include: { variants: { orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }] }, images: { orderBy: { position: 'asc' }, select: { mediaId: true } } },
    });
    return rows.map(toProduct);
  }

  async setHidden(
    shopId: string,
    productId: string,
    isHidden: boolean,
    transaction?: DbTransaction,
  ): Promise<ProductWithVariants | null> {
    if (!(await this.ownsProduct(shopId, productId))) {
      return null;
    }
    const db = transaction ? asTransaction(transaction) : this.prisma;
    const row = await db.product.update({
      where: { id: productId },
      data: { isHidden },
      include: { variants: { orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }] }, images: { orderBy: { position: 'asc' }, select: { mediaId: true } } },
    });
    return toProduct(row);
  }

  async setModerationHidden(
    productId: string,
    hidden: boolean,
    data: SetModerationHiddenData,
  ): Promise<ProductWithVariants | null> {
    const write = async (tx: Prisma.TransactionClient): Promise<ProductWithVariants | null> => {
      const existing = await tx.product.findUnique({
        where: { id: productId },
        select: { id: true },
      });
      if (!existing) {
        return null;
      }

      // Условный `updateMany`: гонка двух решений не запишет второе событие.
      const result = await tx.product.updateMany({
        where: { id: productId, moderationHiddenAt: hidden ? null : { not: null } },
        data: {
          moderationHiddenAt: hidden ? new Date() : null,
          moderationNote: data.note,
        },
      });
      if (result.count === 0) {
        throw DomainError.precondition(
          'INVALID_STATUS_TRANSITION',
          hidden ? 'Товар уже скрыт модератором' : 'Товар не скрыт модератором',
          { productId },
        );
      }

      await tx.productModerationEvent.create({
        data: {
          productId,
          action: hidden ? 'HIDE' : 'RESTORE',
          internalReason: data.internalReason,
          publicMessage: data.publicMessage,
          actorUserId: data.actorUserId,
        },
      });

      const row = await tx.product.findUnique({
        where: { id: productId },
        include: { variants: { orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }] }, images: { orderBy: { position: 'asc' }, select: { mediaId: true } } },
      });
      return row ? toProduct(row) : null;
    };

    return this.prisma.$transaction(write);
  }

  async listModerationEvents(productId: string): Promise<ProductModerationEvent[]> {
    const rows = await this.prisma.productModerationEvent.findMany({
      where: { productId },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    return rows.map(toModerationEvent);
  }

  /**
   * Медиана цен категории (этап 2.2): `percentile_cont` на Prisma-фильтрах не выразить,
   * поэтому здесь сырой запрос по своей схеме. Скрытые и неопубликованные не считаются.
   */
  async findCategoryPriceStats(categoryId: string): Promise<CategoryPriceStats> {
    const rows = await this.prisma.$queryRaw<{ median: number | null; sample: number }[]>`
      SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY p."priceFromMinor") AS median,
             COUNT(*)::int AS sample
      FROM "catalog"."Product" p
      WHERE p."categoryId" = ${categoryId}
        AND p."status" = 'PUBLISHED'
        AND p."isHidden" = false
        AND p."moderationHiddenAt" IS NULL
        AND p."priceFromMinor" > 0
    `;
    const row = rows[0];
    if (!row || row.sample === 0 || row.median === null) {
      return { medianMinor: null, sampleSize: row?.sample ?? 0 };
    }
    return { medianMinor: Math.round(row.median), sampleSize: row.sample };
  }

  async setReviewResult(
    shopId: string,
    productId: string,
    data: SetReviewResultData,
  ): Promise<ProductWithVariants | null> {
    if (!(await this.ownsProduct(shopId, productId))) {
      return null;
    }
    const row = await this.prisma.product.update({
      where: { id: productId },
      data: {
        reviewState: data.reviewState,
        qualityScore: data.qualityScore,
        qualityIssues: data.issues as unknown as Prisma.InputJsonValue,
        submittedAt: data.submittedAt,
        reviewDeadlineAt: data.reviewDeadlineAt,
      },
      include: { variants: { orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }] }, images: { orderBy: { position: 'asc' }, select: { mediaId: true } } },
    });
    return toProduct(row);
  }

  /** Очередь ручной модерации (этап 2.3): категория нужна сервису для оценки риска. */
  async listModerationQueue(filter: ModerationQueueFilter): Promise<ModerationQueueRow[]> {
    const rows = await this.prisma.product.findMany({
      where: {
        reviewState: { in: [...(filter.states ?? ['PENDING', 'IN_REVIEW'])] },
        ...(filter.shopId ? { shopId: filter.shopId } : {}),
        ...(filter.submittedBefore ? { submittedAt: { lt: filter.submittedBefore } } : {}),
      },
      include: {
        variants: { orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }] },
        images: { orderBy: { position: 'asc' }, select: { mediaId: true } },
        category: { select: { path: true } },
      },
    });
    return rows.map((row) => ({ product: toProduct(row), categoryPath: row.category.path }));
  }

  /** Сколько товаров бренда уже проходили проверку: первые 10 идут через модератора (`TS-03`). */
  countReviewedByShop(shopId: string): Promise<number> {
    return this.prisma.product.count({
      where: { shopId, reviewState: { not: 'NONE' } },
    });
  }

  async applyModerationDecision(
    productId: string,
    data: ApplyModerationDecisionData,
  ): Promise<ProductWithVariants | null> {
    const write = async (tx: Prisma.TransactionClient): Promise<ProductWithVariants | null> => {
      const existing = await tx.product.findUnique({
        where: { id: productId },
        select: { id: true, reviewState: true, moderationHiddenAt: true },
      });
      if (!existing) {
        return null;
      }

      // Условный `updateMany`: гонка двух решений не запишет второе событие.
      const result = await tx.product.updateMany({
        where: {
          id: productId,
          reviewState: existing.reviewState,
          ...(data.hidden ? { moderationHiddenAt: null } : {}),
        },
        data: {
          ...(data.nextState === null ? {} : { reviewState: data.nextState }),
          ...(data.nextState === null ? {} : { reviewDeadlineAt: data.reviewDeadlineAt }),
          ...(data.hidden ? { moderationHiddenAt: new Date(), moderationNote: data.note } : {}),
        },
      });
      if (result.count === 0) {
        throw DomainError.precondition(
          'INVALID_STATUS_TRANSITION',
          'Состояние товара изменилось: обновите очередь и повторите решение',
          { productId, action: data.action },
        );
      }

      await tx.productModerationEvent.create({
        data: {
          productId,
          action: data.action,
          internalReason: data.internalReason,
          publicMessage: data.publicMessage,
          decisionCode: data.decisionCode,
          fieldReasons: data.fieldReasons as unknown as Prisma.InputJsonValue,
          scope: data.scope,
          policyVersion: data.policyVersion,
          actorUserId: data.actorUserId,
        },
      });

      const row = await tx.product.findUnique({
        where: { id: productId },
        include: { variants: { orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }] }, images: { orderBy: { position: 'asc' }, select: { mediaId: true } } },
      });
      return row ? toProduct(row) : null;
    };

    return this.prisma.$transaction(write);
  }

  /** Последние решения модерации с причинами по полям: по одному на товар (этап 2.3). */
  async findLatestDecisionReasons(
    productIds: readonly string[],
  ): Promise<ReadonlyMap<string, ModerationFieldReasons>> {
    const result = new Map<string, ModerationFieldReasons>();
    if (productIds.length === 0) {
      return result;
    }
    const rows = await this.prisma.productModerationEvent.findMany({
      where: {
        productId: { in: [...productIds] },
        action: { in: ['REQUEST_CHANGES', 'HIDE'] },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: { productId: true, fieldReasons: true },
    });
    for (const row of rows) {
      if (!result.has(row.productId)) {
        result.set(
          row.productId,
          (row.fieldReasons ?? {}) as Readonly<Record<string, readonly string[]>>,
        );
      }
    }
    return result;
  }

  async syncVariants(
    productId: string,
    variants: readonly SyncVariantData[],
    transaction?: DbTransaction,
  ): Promise<ProductVariant[]> {
    const db = transaction ? asTransaction(transaction) : this.prisma;

    try {
      const owner = await db.product.findUnique({
        where: { id: productId },
        select: { shopId: true },
      });
      if (!owner) {
        throw DomainError.notFound('PRODUCT_NOT_FOUND', 'Товар не найден');
      }
      const existing = await db.productVariant.findMany({
        where: { productId },
        orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' } ],
      });
      const byId = new Map(existing.map((row) => [row.id, row]));
      const activeIds = new Set<string>();
      const resolved: { readonly item: SyncVariantData; readonly id: string }[] = [];

      for (const item of variants) {
        if (item.id !== undefined) {
          if (!byId.has(item.id)) {
            throw DomainError.notFound('VARIANT_NOT_FOUND', 'Вариант не найден');
          }
          await db.productVariant.update({
            where: { id: item.id },
            data: {
              title: item.title,
              attributes: { ...item.attributes },
              axisValues: { ...item.axisValues },
              sku: item.sku,
              imageMediaId: item.imageMediaId,
              priceMinor: item.priceMinor,
              ...(item.leadTimeDays !== undefined ? { leadTimeDays: item.leadTimeDays } : {}),
              isActive: true,
            },
          });
          activeIds.add(item.id);
          resolved.push({ item, id: item.id });
          continue;
        }

        // Уникальный индекс включает неактивные варианты: одноимённый реактивируем,
        // иначе продавец не смог бы вернуть вариант с прежним названием.
        const reusable = existing.find(
          (row) =>
            !row.isActive &&
            !activeIds.has(row.id) &&
            row.title.toLowerCase() === item.title.toLowerCase(),
        );
        if (reusable) {
          await db.productVariant.update({
            where: { id: reusable.id },
            data: {
              title: item.title,
              attributes: { ...item.attributes },
              axisValues: { ...item.axisValues },
              sku: item.sku,
              imageMediaId: item.imageMediaId,
              priceMinor: item.priceMinor,
              leadTimeDays: item.leadTimeDays ?? null,
              isActive: true,
            },
          });
          activeIds.add(reusable.id);
          resolved.push({ item, id: reusable.id });
          continue;
        }

        const created = await db.productVariant.create({
          data: {
            productId,
            shopId: owner.shopId,
            title: item.title,
            attributes: { ...item.attributes },
            axisValues: { ...item.axisValues },
            sku: item.sku,
            imageMediaId: item.imageMediaId,
            priceMinor: item.priceMinor,
            stockQty: item.stockQty ?? null,
            leadTimeDays: item.leadTimeDays ?? null,
            isDefault: false,
          },
        });
        activeIds.add(created.id);
        resolved.push({ item, id: created.id });
      }

      // Всё, что не пришло в списке, уходит в архив: удалять нельзя — есть резервы и движения.
      await db.productVariant.updateMany({
        where: { productId, isActive: true, id: { notIn: [...activeIds] } },
        data: { isActive: false, isDefault: false },
      });

      // Частичный уникальный индекс не даёт выставить два default: сначала сбрасываем все.
      await db.productVariant.updateMany({ where: { productId }, data: { isDefault: false } });
      const defaultId = (resolved.find((entry) => entry.item.isDefault === true) ?? resolved[0])?.id;
      if (defaultId === undefined) {
        throw DomainError.validation('NO_ACTIVE_VARIANTS', 'Нужен хотя бы один вариант');
      }
      await db.productVariant.update({ where: { id: defaultId }, data: { isDefault: true } });

      const rows = await db.productVariant.findMany({
        where: { productId, isActive: true },
        orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
      });
      return rows.map(toVariant);
    } catch (error) {
      if (isUniqueViolation(error)) {
        if (isUniqueViolationOn(error, 'ProductVariant_shopId_sku_key')) {
          throw DomainError.conflict('VARIANT_SKU_TAKEN', 'SKU уже занят в бренде');
        }
        if (isUniqueViolationOn(error, 'ProductVariant_axes_active_uq')) {
          throw DomainError.validation('VARIANT_CONFLICT', 'Комбинация осей повторяется');
        }
        throw DomainError.conflict('VARIANT_CONFLICT', 'Варианты: повтор названия');
      }
      throw error;
    }
  }

  async setPriceFrom(
    productId: string,
    priceFromMinor: number,
    transaction?: DbTransaction,
  ): Promise<void> {
    const db = transaction ? asTransaction(transaction) : this.prisma;
    await db.product.update({ where: { id: productId }, data: { priceFromMinor } });
  }

  async findSellableVariants(variantIds: readonly string[]): Promise<SellableVariant[]> {
    if (variantIds.length === 0) {
      return [];
    }

    const rows = await this.prisma.productVariant.findMany({
      where: { id: { in: [...variantIds] } },
      select: {
        id: true,
        productId: true,
        title: true,
        attributes: true,
        priceMinor: true,
        stockQty: true,
        reservedQty: true,
        isActive: true,
        leadTimeDays: true,
        product: {
          select: {
            shopId: true,
            status: true,
            isHidden: true,
            moderationHiddenAt: true,
            title: true,
            slug: true,
            imageUrls: true,
            leadTimeDays: true,
            availabilityMode: true,
          },
        },
      },
    });

    return rows.map((row) => ({
      variantId: row.id,
      productId: row.productId,
      shopId: row.product.shopId,
      title: row.title,
      attributes: (row.attributes ?? {}) as Record<string, string>,
      productTitle: row.product.title,
      productSlug: row.product.slug,
      coverUrl: row.product.imageUrls[0] ?? null,
      priceMinor: row.priceMinor,
      availableQty: row.stockQty === null ? null : Math.max(row.stockQty - row.reservedQty, 0),
      isActive: row.isActive,
      isProductAvailable:
        row.product.status === 'PUBLISHED' &&
        !row.product.isHidden &&
        row.product.moderationHiddenAt === null,
      availabilityMode: row.product.availabilityMode as ProductAvailabilityMode,
      leadTimeDays: row.leadTimeDays,
      productLeadTimeDays: row.product.leadTimeDays,
    }));
  }

  private async ownsProduct(shopId: string, productId: string): Promise<boolean> {
    const row = await this.prisma.product.findFirst({
      where: { id: productId, shopId },
      select: { id: true },
    });
    return row !== null;
  }
}

/** Один код характеристики → `EXISTS` по строкам `ProductAttribute` (значения — `OR`). */
function attributeFilterCondition(filter: AttributeFilter): Prisma.Sql {
  const valueCondition = (() => {
    switch (filter.kind) {
      case 'OPTION':
        return Prisma.sql`pa."optionId" IN (${Prisma.join([...filter.optionIds])})`;
      case 'BOOL':
        return Prisma.sql`pa."valueBool" = ${filter.value}`;
      case 'NUMBER': {
        const ranges = filter.ranges.map((range) => {
          const parts: Prisma.Sql[] = [];
          if (range.min !== null) {
            parts.push(Prisma.sql`pa."valueNumber" >= ${range.min}`);
          }
          if (range.max !== null) {
            parts.push(Prisma.sql`pa."valueNumber" <= ${range.max}`);
          }
          return parts.length === 0
            ? Prisma.sql`TRUE`
            : Prisma.sql`(${Prisma.join(parts, ' AND ')})`;
        });
        return Prisma.sql`(${Prisma.join(ranges, ' OR ')})`;
      }
      default:
        return Prisma.sql`FALSE`;
    }
  })();

  return Prisma.sql`AND EXISTS (
              SELECT 1
              FROM "catalog"."ProductAttribute" pa
              WHERE pa."productId" = p."id"
                AND pa."definitionId" = ${filter.definitionId}
                AND ${valueCondition}
            )`;
}

function toProductAttributeValues(row: ProductAttributeRow) {
  return {
    definitionId: row.definitionId,
    optionId: row.optionId,
    valueText: row.valueText,
    valueNumber: row.valueNumber,
    valueBool: row.valueBool,
    valueLength: row.valueLength,
    valueWidth: row.valueWidth,
    valueHeight: row.valueHeight,
  };
}

function toProductImageValues(image: ProductImageData): {
  mediaId: string | null;
  externalUrl: string | null;
  position: number;
  isCover: boolean;
  alt: string | null;
} {
  return {
    mediaId: image.mediaId,
    externalUrl: image.externalUrl,
    position: image.position,
    isCover: image.isCover,
    alt: image.alt,
  };
}

function toListRow(row: ListingRow): ProductListRow {
  return {
    id: row.id,
    shopId: row.shopId,
    slug: row.slug,
    title: row.title,
    priceFromMinor: row.priceFromMinor,
    imageUrls: row.imageUrls ?? [],
    imageThumbUrls: row.imageThumbUrls ?? [],
    publishedAt: row.publishedAt,
    leadTimeDays: row.leadTimeDays,
    availabilityMode: row.availabilityMode as ProductAvailabilityMode,
    productionDaysMin: row.productionDaysMin,
    productionDaysMax: row.productionDaysMax,
    tags: row.tags ?? [],
    categorySlug: row.categorySlug,
    categoryName: row.categoryName,
  };
}

/**
 * Курсор и `ORDER BY` обязаны совпадать: курсор хранит ключ своей сортировки,
 * иначе страницы могли бы пересекаться.
 */
function listingOrder(
  sort: ListingSort,
  cursor: ListingCursor | undefined,
): { readonly cursorCondition: Prisma.Sql; readonly orderBy: Prisma.Sql } {
  if (sort === 'price_asc') {
    return {
      orderBy: Prisma.sql`ORDER BY p."priceFromMinor" ASC, p."id" ASC`,
      cursorCondition:
        cursor?.sort === 'price_asc'
          ? Prisma.sql`AND (p."priceFromMinor", p."id") > (${cursor.priceMinor}::int, ${cursor.id}::text)`
          : Prisma.empty,
    };
  }

  if (sort === 'price_desc') {
    return {
      orderBy: Prisma.sql`ORDER BY p."priceFromMinor" DESC, p."id" DESC`,
      cursorCondition:
        cursor?.sort === 'price_desc'
          ? Prisma.sql`AND (p."priceFromMinor", p."id") < (${cursor.priceMinor}::int, ${cursor.id}::text)`
          : Prisma.empty,
    };
  }

  return {
    orderBy: Prisma.sql`ORDER BY p."publishedAt" DESC, p."id" DESC`,
    cursorCondition:
      cursor?.sort === 'new'
        ? Prisma.sql`AND (p."publishedAt", p."id") < (${cursor.publishedAt}::timestamp(3), ${cursor.id}::text)`
        : Prisma.empty,
  };
}

function toProduct(row: ProductRow): ProductWithVariants {
  return {
    id: row.id,
    shopId: row.shopId,
    categoryId: row.categoryId,
    slug: row.slug,
    title: row.title,
    description: row.description,
    materials: row.materials ?? [],
    tags: row.tags ?? [],
    imageUrls: row.imageUrls ?? [],
    imageCardUrls: row.imageCardUrls ?? [],
    imageThumbUrls: row.imageThumbUrls ?? [],
    imageMediaIds: (row.images ?? []).flatMap((image) =>
      image.mediaId === null ? [] : [image.mediaId],
    ),
    status: row.status as ProductStatus,
    isHidden: row.isHidden,
    moderationHiddenAt: row.moderationHiddenAt,
    moderationNote: row.moderationNote,
    reviewState: row.reviewState as ProductReviewState,
    qualityScore: row.qualityScore,
    qualityIssues: (row.qualityIssues ?? []) as QualityIssue[],
    submittedAt: row.submittedAt,
    reviewDeadlineAt: row.reviewDeadlineAt,
    publishedAt: row.publishedAt,
    priceFromMinor: row.priceFromMinor,
    leadTimeDays: row.leadTimeDays,
    availabilityMode: row.availabilityMode as ProductAvailabilityMode,
    productionDaysMin: row.productionDaysMin,
    productionDaysMax: row.productionDaysMax,
    preorderShipDate: row.preorderShipDate,
    editionSize: row.editionSize,
    editionNumber: row.editionNumber,
    scheduledPublishAt: row.scheduledPublishAt,
    salesCount: row.salesCount,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    variants: row.variants.map(toVariant),
  };
}

function toModerationEvent(row: ModerationEventRow): ProductModerationEvent {
  return {
    id: row.id,
    productId: row.productId,
    action: row.action as ProductModerationEvent['action'],
    internalReason: row.internalReason,
    publicMessage: row.publicMessage,
    decisionCode: row.decisionCode,
    fieldReasons: (row.fieldReasons ?? {}) as Readonly<Record<string, readonly string[]>>,
    scope: row.scope,
    policyVersion: row.policyVersion,
    actorUserId: row.actorUserId,
    createdAt: row.createdAt,
  };
}

function toVariant(row: VariantRow): ProductVariant {
  return {
    id: row.id,
    productId: row.productId,
    shopId: row.shopId,
    title: row.title,
    attributes: (row.attributes ?? {}) as Record<string, string>,
    axisValues: (row.axisValues ?? {}) as Record<string, string>,
    sku: row.sku,
    imageMediaId: row.imageMediaId,
    priceMinor: row.priceMinor,
    stockQty: row.stockQty,
    reservedQty: row.reservedQty,
    version: row.version,
    isDefault: row.isDefault,
    isActive: row.isActive,
    leadTimeDays: row.leadTimeDays,
  };
}

/** Непрозрачный `DbTransaction` — единственное место приведения к типу Prisma. */
function asTransaction(tx: DbTransaction): Prisma.TransactionClient {
  return tx as unknown as Prisma.TransactionClient;
}

import { Injectable } from '@nestjs/common';
import { isUniqueViolation, isUniqueViolationOn } from '../../../shared/database/prisma-errors.js';
import { PrismaService } from '../../../shared/database/prisma.service.js';
import { DomainError } from '../../../shared/kernel/errors/domain-error.js';
import { encodeListingCursor } from '../domain/listing-cursor.js';
import type {
  ProductListItem,
  ProductListQuery,
  ProductPage,
  ProductStatus,
  ProductVariant,
  ProductWithVariants,
  SellableVariant,
} from '../domain/product.entity.js';
import {
  ProductRepository,
  type CreateProductData,
  type UpdateProductData,
} from '../domain/product.repository.js';

interface VariantRow {
  id: string;
  productId: string;
  title: string;
  attributes: unknown;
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
  status: string;
  isHidden: boolean;
  publishedAt: Date | null;
  priceFromMinor: number;
  leadTimeDays: number | null;
  salesCount: number;
  createdAt: Date;
  updatedAt: Date;
  variants: VariantRow[];
}

interface ListingRow {
  id: string;
  shopId: string;
  shopSlug: string;
  shopName: string;
  slug: string;
  title: string;
  priceFromMinor: number;
  imageUrls: string[] | null;
  publishedAt: Date;
}

@Injectable()
export class PrismaProductRepository extends ProductRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async listPublished(query: ProductListQuery): Promise<ProductPage> {
    const categoryPath = query.categoryPath ?? null;
    const shopId = query.shopId ?? null;
    const minPriceMinor = query.minPriceMinor ?? null;
    const maxPriceMinor = query.maxPriceMinor ?? null;
    const cursorPublishedAt = query.cursor?.publishedAt ?? null;
    const cursorId = query.cursor?.id ?? null;

    // MVP: сырой запрос, потому что «в наличии» — это `stockQty - reservedQty > 0`,
    // а keyset-курсор — сравнение пары `(publishedAt, id)`; ни то, ни другое Prisma-фильтрами не выразить.
    const rows = await this.prisma.$queryRaw<ListingRow[]>`
      SELECT p."id"             AS "id",
             p."shopId"         AS "shopId",
             s."slug"           AS "shopSlug",
             s."name"           AS "shopName",
             p."slug"           AS "slug",
             p."title"          AS "title",
             p."priceFromMinor" AS "priceFromMinor",
             p."imageUrls"      AS "imageUrls",
             p."publishedAt"    AS "publishedAt"
      FROM "catalog"."Product" p
      JOIN "shops"."Shop" s       ON s."id" = p."shopId"
      JOIN "catalog"."Category" c ON c."id" = p."categoryId"
      WHERE p."status" = 'PUBLISHED'::"catalog"."ProductStatus"
        AND p."isHidden" = false
        AND p."publishedAt" IS NOT NULL
        AND s."status" = 'ACTIVE'::"shops"."ShopStatus"
        AND s."isHidden" = false
        AND (${categoryPath}::text IS NULL OR c."path" LIKE ${categoryPath}::text || '%')
        AND (${shopId}::text IS NULL OR p."shopId" = ${shopId}::text)
        AND (${minPriceMinor}::int IS NULL OR p."priceFromMinor" >= ${minPriceMinor}::int)
        AND (${maxPriceMinor}::int IS NULL OR p."priceFromMinor" <= ${maxPriceMinor}::int)
        AND (${!query.inStock}::boolean OR EXISTS (
              SELECT 1
              FROM "catalog"."ProductVariant" v
              WHERE v."productId" = p."id"
                AND v."isActive"
                AND (v."stockQty" IS NULL OR v."stockQty" - v."reservedQty" > 0)
            ))
        AND (${cursorPublishedAt}::timestamp(3) IS NULL
             OR (p."publishedAt", p."id") < (${cursorPublishedAt}::timestamp(3), ${cursorId}::text))
      ORDER BY p."publishedAt" DESC, p."id" DESC
      LIMIT ${query.limit + 1}
    `;

    const page = rows.slice(0, query.limit).map(toListItem);
    const last = page.at(-1);
    const hasMore = rows.length > query.limit;

    return {
      items: page,
      nextCursor:
        hasMore && last ? encodeListingCursor({ publishedAt: last.publishedAt, id: last.id }) : null,
    };
  }

  async findByShopAndSlug(shopId: string, slug: string): Promise<ProductWithVariants | null> {
    const row = await this.prisma.product.findUnique({
      where: { shopId_slug: { shopId, slug } },
      include: { variants: { orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }] } },
    });
    return row ? toProduct(row) : null;
  }

  async findByShopAndId(shopId: string, productId: string): Promise<ProductWithVariants | null> {
    const row = await this.prisma.product.findFirst({
      where: { id: productId, shopId },
      include: { variants: { orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }] } },
    });
    return row ? toProduct(row) : null;
  }

  async listByShop(shopId: string): Promise<ProductWithVariants[]> {
    const rows = await this.prisma.product.findMany({
      where: { shopId },
      orderBy: { createdAt: 'desc' },
      include: { variants: { orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }] } },
    });
    return rows.map(toProduct);
  }

  async create(data: CreateProductData): Promise<ProductWithVariants> {
    try {
      const row = await this.prisma.product.create({
        data: {
          shopId: data.shopId,
          categoryId: data.categoryId,
          slug: data.slug,
          title: data.title,
          description: data.description,
          materials: [...data.materials],
          tags: [...data.tags],
          imageUrls: [...data.imageUrls],
          leadTimeDays: data.leadTimeDays,
          priceFromMinor: data.priceFromMinor,
          variants: {
            create: data.variants.map((variant) => ({
              title: variant.title,
              attributes: { ...variant.attributes },
              priceMinor: variant.priceMinor,
              stockQty: variant.stockQty,
              isDefault: variant.isDefault,
              leadTimeDays: variant.leadTimeDays,
            })),
          },
        },
        include: { variants: { orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }] } },
      });
      return toProduct(row);
    } catch (error) {
      if (isUniqueViolation(error)) {
        if (isUniqueViolationOn(error, 'slug')) {
          throw DomainError.conflict('PRODUCT_SLUG_TAKEN', 'Этот адрес товара уже занят');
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
  ): Promise<ProductWithVariants | null> {
    const existing = await this.prisma.product.findFirst({
      where: { id: productId, shopId },
      select: { id: true },
    });
    if (!existing) {
      return null;
    }

    const row = await this.prisma.product.update({
      where: { id: productId },
      data: {
        categoryId: data.categoryId,
        title: data.title,
        description: data.description,
        materials: data.materials ? [...data.materials] : undefined,
        tags: data.tags ? [...data.tags] : undefined,
        imageUrls: data.imageUrls ? [...data.imageUrls] : undefined,
        leadTimeDays: data.leadTimeDays,
      },
      include: { variants: { orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }] } },
    });
    return toProduct(row);
  }

  async publish(
    shopId: string,
    productId: string,
    priceFromMinor: number,
    publishedAt: Date | null,
  ): Promise<ProductWithVariants | null> {
    const existing = await this.prisma.product.findFirst({
      where: { id: productId, shopId },
      select: { id: true },
    });
    if (!existing) {
      return null;
    }

    const row = await this.prisma.product.update({
      where: { id: productId },
      data: {
        status: 'PUBLISHED',
        priceFromMinor,
        ...(publishedAt ? { publishedAt } : {}),
      },
      include: { variants: { orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }] } },
    });
    return toProduct(row);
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
        priceMinor: true,
        stockQty: true,
        reservedQty: true,
        isActive: true,
        product: { select: { shopId: true, status: true, isHidden: true } },
      },
    });

    return rows.map((row) => ({
      variantId: row.id,
      productId: row.productId,
      shopId: row.product.shopId,
      title: row.title,
      priceMinor: row.priceMinor,
      availableQty: row.stockQty === null ? null : Math.max(row.stockQty - row.reservedQty, 0),
      isActive: row.isActive,
      isProductAvailable: row.product.status === 'PUBLISHED' && !row.product.isHidden,
    }));
  }
}

function toListItem(row: ListingRow): ProductListItem {
  return {
    id: row.id,
    shopId: row.shopId,
    shopSlug: row.shopSlug,
    shopName: row.shopName,
    slug: row.slug,
    title: row.title,
    priceFromMinor: row.priceFromMinor,
    imageUrls: row.imageUrls ?? [],
    publishedAt: row.publishedAt,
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
    status: row.status as ProductStatus,
    isHidden: row.isHidden,
    publishedAt: row.publishedAt,
    priceFromMinor: row.priceFromMinor,
    leadTimeDays: row.leadTimeDays,
    salesCount: row.salesCount,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    variants: row.variants.map(toVariant),
  };
}

function toVariant(row: VariantRow): ProductVariant {
  return {
    id: row.id,
    productId: row.productId,
    title: row.title,
    attributes: (row.attributes ?? {}) as Record<string, string>,
    priceMinor: row.priceMinor,
    stockQty: row.stockQty,
    reservedQty: row.reservedQty,
    version: row.version,
    isDefault: row.isDefault,
    isActive: row.isActive,
    leadTimeDays: row.leadTimeDays,
  };
}

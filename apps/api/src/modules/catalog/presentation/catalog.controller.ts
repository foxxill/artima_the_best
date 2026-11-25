import { Controller, Get, Param, Query } from '@nestjs/common';
import { ZodValidationPipe } from '../../../shared/kernel/web/zod-validation.pipe.js';
import { CatalogService } from '../application/catalog.service.js';
import {
  listProductsQuerySchema,
  type ListProductsQueryBody,
} from '../application/dto/list-products.query.js';
import type { ProductPage } from '../domain/product.entity.js';

export interface ProductCardResponse {
  readonly id: string;
  readonly slug: string;
  readonly title: string;
  readonly description: string;
  readonly materials: readonly string[];
  readonly tags: readonly string[];
  readonly imageUrls: readonly string[];
  readonly priceFromMinor: number;
  readonly leadTimeDays: number | null;
  readonly publishedAt: Date | null;
  readonly category: { readonly slug: string; readonly name: string; readonly path: string };
  readonly shop: {
    readonly slug: string;
    readonly name: string;
    readonly city: string | null;
    readonly logoUrl: string | null;
    readonly shippingPriceMinor: number;
    readonly pickupAvailable: boolean;
  };
  readonly variants: ReadonlyArray<{
    readonly id: string;
    readonly title: string;
    readonly attributes: Readonly<Record<string, string>>;
    readonly priceMinor: number;
    readonly stockQty: number | null;
    readonly availableQty: number | null;
    readonly isDefault: boolean;
    readonly leadTimeDays: number | null;
  }>;
}

@Controller()
export class CatalogController {
  constructor(private readonly catalog: CatalogService) {}

  @Get('products')
  list(
    @Query(new ZodValidationPipe(listProductsQuerySchema)) query: ListProductsQueryBody,
  ): Promise<ProductPage> {
    return this.catalog.listProducts(query);
  }

  @Get('shops/:shopSlug/products/:slug')
  async card(
    @Param('shopSlug') shopSlug: string,
    @Param('slug') slug: string,
  ): Promise<ProductCardResponse> {
    const { product, category, shop } = await this.catalog.getProductCard(shopSlug, slug);

    return {
      id: product.id,
      slug: product.slug,
      title: product.title,
      description: product.description,
      materials: product.materials,
      tags: product.tags,
      imageUrls: product.imageUrls,
      priceFromMinor: product.priceFromMinor,
      leadTimeDays: product.leadTimeDays,
      publishedAt: product.publishedAt,
      category: { slug: category.slug, name: category.name, path: category.path },
      shop: {
        slug: shop.slug,
        name: shop.name,
        city: shop.city,
        logoUrl: shop.logoUrl,
        shippingPriceMinor: shop.shippingPriceMinor,
        pickupAvailable: shop.pickupAvailable,
      },
      variants: product.variants
        .filter((variant) => variant.isActive)
        .map((variant) => ({
          id: variant.id,
          title: variant.title,
          attributes: variant.attributes,
          priceMinor: variant.priceMinor,
          stockQty: variant.stockQty,
          availableQty:
            variant.stockQty === null
              ? null
              : Math.max(variant.stockQty - variant.reservedQty, 0),
          isDefault: variant.isDefault,
          leadTimeDays: variant.leadTimeDays,
        })),
    };
  }
}

import { Injectable } from '@nestjs/common';
import { DomainError } from '../../../shared/kernel/errors/domain-error.js';
import { MediaService } from '../../media/index.js';
import { ShopsService } from '../../shops/index.js';
import { CategoryRepository } from '../domain/category.repository.js';
import { calculatePriceFrom } from '../domain/price.js';
import type { ProductVariant, ProductWithVariants } from '../domain/product.entity.js';
import {
  ProductRepository,
  type CreateVariantData,
  type ProductImageData,
} from '../domain/product.repository.js';
import { MAX_PRODUCT_IMAGES } from '../domain/slug.js';
import { StockRepository } from '../domain/stock.repository.js';
import type {
  AdjustStockBody,
} from './dto/adjust-stock.dto.js';
import type {
  CreateProductBody,
  CreateVariantBody,
  UpdateProductBody,
} from './dto/create-product.dto.js';

/** Продавец управляет только своими товарами: чужая мастерская = `404`, как и в этапе 1. */
@Injectable()
export class SellerCatalogService {
  constructor(
    private readonly products: ProductRepository,
    private readonly categories: CategoryRepository,
    private readonly stock: StockRepository,
    private readonly shops: ShopsService,
    private readonly media: MediaService,
  ) {}

  async listProducts(ownerUserId: string): Promise<ProductWithVariants[]> {
    const shop = await this.shops.getMyShop(ownerUserId);
    return this.products.listByShop(shop.id);
  }

  async createProduct(ownerUserId: string, body: CreateProductBody): Promise<ProductWithVariants> {
    const shop = await this.shops.getMyShop(ownerUserId);
    const category = await this.categories.findById(body.categoryId);
    if (!category) {
      throw DomainError.validation('CATEGORY_NOT_FOUND', 'Категория не найдена');
    }

    const variants = normalizeVariants(body.variants);
    const priceFromMinor = calculatePriceFrom(
      variants.map((variant) => ({ priceMinor: variant.priceMinor, isActive: true })),
    );
    if (priceFromMinor === null) {
      throw DomainError.validation('NO_ACTIVE_VARIANTS', 'Нужен хотя бы один активный вариант');
    }

    const images = await this.resolveImages(ownerUserId, body);

    return this.products.create({
      shopId: shop.id,
      categoryId: category.id,
      slug: body.slug,
      title: body.title,
      description: body.description,
      materials: body.materials,
      tags: body.tags,
      images,
      leadTimeDays: body.leadTimeDays ?? null,
      priceFromMinor,
      variants,
    });
  }

  async updateProduct(
    ownerUserId: string,
    productId: string,
    body: UpdateProductBody,
  ): Promise<ProductWithVariants> {
    const shop = await this.shops.getMyShop(ownerUserId);

    if (body.categoryId) {
      const category = await this.categories.findById(body.categoryId);
      if (!category) {
        throw DomainError.validation('CATEGORY_NOT_FOUND', 'Категория не найдена');
      }
    }

    const { imageMediaIds, imageUrls, ...fields } = body;
    const hasGalleryChange = imageMediaIds !== undefined || imageUrls !== undefined;
    const images = hasGalleryChange
      ? await this.resolveImages(ownerUserId, { imageMediaIds, imageUrls })
      : undefined;

    const updated = await this.products.update(shop.id, productId, {
      ...fields,
      ...(images ? { images } : {}),
    });
    if (!updated) {
      throw DomainError.notFound('PRODUCT_NOT_FOUND', 'Товар не найден');
    }
    return updated;
  }

  async publishProduct(ownerUserId: string, productId: string): Promise<ProductWithVariants> {
    const shop = await this.shops.getMyShop(ownerUserId);
    if (shop.status !== 'ACTIVE') {
      throw DomainError.precondition('SHOP_NOT_ACTIVE', 'Мастерская не активна');
    }

    const product = await this.products.findByShopAndId(shop.id, productId);
    if (!product) {
      throw DomainError.notFound('PRODUCT_NOT_FOUND', 'Товар не найден');
    }

    const priceFromMinor = calculatePriceFrom(product.variants);
    if (priceFromMinor === null) {
      throw DomainError.validation('NO_ACTIVE_VARIANTS', 'Нужен хотя бы один активный вариант');
    }

    // Повторная публикация идемпотентна: `publishedAt` не сдвигается.
    if (product.status === 'PUBLISHED' && product.priceFromMinor === priceFromMinor) {
      return product;
    }

    const published = await this.products.publish(
      shop.id,
      productId,
      priceFromMinor,
      product.publishedAt ?? new Date(),
    );
    if (!published) {
      throw DomainError.notFound('PRODUCT_NOT_FOUND', 'Товар не найден');
    }
    return published;
  }

  async adjustStock(
    ownerUserId: string,
    productId: string,
    variantId: string,
    body: AdjustStockBody,
  ): Promise<ProductVariant> {
    const shop = await this.shops.getMyShop(ownerUserId);
    const product = await this.products.findByShopAndId(shop.id, productId);
    if (!product) {
      throw DomainError.notFound('PRODUCT_NOT_FOUND', 'Товар не найден');
    }
    if (!product.variants.some((variant) => variant.id === variantId)) {
      throw DomainError.notFound('VARIANT_NOT_FOUND', 'Вариант не найден');
    }

    return this.stock.adjustStock(variantId, {
      stockQty: body.stockQty,
      note: body.note ?? null,
    });
  }

  /**
   * Галерея собирается из загруженных файлов (id из `media`) и внешних ссылок:
   * media идут первыми, позиции и обложка — по порядку. `catalog` не читает
   * `media.*`, URL приходят через публичный API модуля (MVP §4).
   */
  private async resolveImages(
    ownerUserId: string,
    input: {
      readonly imageMediaIds?: readonly string[] | undefined;
      readonly imageUrls?: readonly string[] | undefined;
    },
  ): Promise<ProductImageData[]> {
    const mediaIds = [...new Set(input.imageMediaIds ?? [])];
    const externalUrls = input.imageUrls ?? [];

    if (mediaIds.length + externalUrls.length > MAX_PRODUCT_IMAGES) {
      throw DomainError.validation('TOO_MANY_IMAGES', `Фотографий не больше ${MAX_PRODUCT_IMAGES}`);
    }

    if (mediaIds.length > 0) {
      await this.media.assertAttachable(ownerUserId, mediaIds);
    }
    const publicUrls = await this.media.getPublicUrls(mediaIds);

    const images: ProductImageData[] = [];
    for (const [index, mediaId] of mediaIds.entries()) {
      const url = publicUrls.get(mediaId);
      if (!url) {
        throw DomainError.validation('MEDIA_NOT_READY', 'Файл ещё не обработан', { mediaId });
      }
      images.push({
        mediaId,
        externalUrl: null,
        url,
        position: index,
        isCover: index === 0,
        alt: null,
      });
    }

    for (const [offset, url] of externalUrls.entries()) {
      const position = mediaIds.length + offset;
      images.push({
        mediaId: null,
        externalUrl: url,
        url,
        position,
        isCover: position === 0,
        alt: null,
      });
    }

    return images;
  }
}

/** Ровно один вариант по умолчанию: если продавец не выбрал — первый. */
function normalizeVariants(variants: readonly CreateVariantBody[]): CreateVariantData[] {
  const hasExplicitDefault = variants.some((variant) => variant.isDefault === true);

  return variants.map((variant, index) => ({
    title: variant.title,
    attributes: variant.attributes,
    priceMinor: variant.priceMinor,
    stockQty: variant.stockQty,
    isDefault: hasExplicitDefault ? variant.isDefault === true : index === 0,
    leadTimeDays: variant.leadTimeDays ?? null,
  }));
}

import { Injectable } from '@nestjs/common';
import { DomainError } from '../../../shared/kernel/errors/domain-error.js';
import { ShopsService } from '../../shops/index.js';
import { CategoryRepository } from '../domain/category.repository.js';
import { calculatePriceFrom } from '../domain/price.js';
import type { ProductVariant, ProductWithVariants } from '../domain/product.entity.js';
import {
  ProductRepository,
  type CreateVariantData,
} from '../domain/product.repository.js';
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

    return this.products.create({
      shopId: shop.id,
      categoryId: category.id,
      slug: body.slug,
      title: body.title,
      description: body.description,
      materials: body.materials,
      tags: body.tags,
      imageUrls: body.imageUrls,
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

    const updated = await this.products.update(shop.id, productId, body);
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

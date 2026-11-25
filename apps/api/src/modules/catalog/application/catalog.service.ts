import { Injectable } from '@nestjs/common';
import { DomainError, isDomainError } from '../../../shared/kernel/errors/domain-error.js';
import { err, ok, type Result } from '../../../shared/kernel/result.js';
import type { Shop } from '../../shops/index.js';
import { ShopsService } from '../../shops/index.js';
import type { Category, CategoryNode } from '../domain/category.entity.js';
import { buildCategoryTree } from '../domain/category.entity.js';
import { CategoryRepository } from '../domain/category.repository.js';
import { decodeListingCursor } from '../domain/listing-cursor.js';
import type {
  ProductPage,
  ProductWithVariants,
  SellableVariant,
} from '../domain/product.entity.js';
import { ProductRepository } from '../domain/product.repository.js';
import { MAX_VARIANTS_PER_ORDER_ITEM } from '../domain/slug.js';
import type { ReserveItem } from '../domain/stock.entity.js';
import { StockRepository } from '../domain/stock.repository.js';
import type { ListProductsQueryBody } from './dto/list-products.query.js';

export interface ProductCard {
  readonly product: ProductWithVariants;
  readonly category: Category;
  readonly shop: Shop;
}

/** Публичный API модуля `catalog` (MVP §4). */
@Injectable()
export class CatalogService {
  constructor(
    private readonly products: ProductRepository,
    private readonly categories: CategoryRepository,
    private readonly stock: StockRepository,
    private readonly shops: ShopsService,
  ) {}

  async listCategories(): Promise<CategoryNode[]> {
    return buildCategoryTree(await this.categories.findAll());
  }

  async listProducts(query: ListProductsQueryBody): Promise<ProductPage> {
    let categoryPath: string | undefined;
    if (query.category) {
      const category = await this.categories.findBySlug(query.category);
      if (!category) {
        throw DomainError.notFound('CATEGORY_NOT_FOUND', 'Категория не найдена');
      }
      categoryPath = category.path;
    }

    const cursor = query.cursor ? decodeListingCursor(query.cursor) : undefined;
    if (query.cursor && !cursor) {
      throw DomainError.validation('INVALID_CURSOR', 'Некорректный курсор страницы');
    }

    // Витрина мастерской: скрытая или неактивная мастерская даёт тот же 404,
    // что и `GET /api/shops/:slug`, — до запроса листинга.
    let shopId: string | undefined;
    if (query.shop) {
      shopId = (await this.shops.getShopBySlug(query.shop)).id;
    }

    return this.products.listPublished({
      ...(categoryPath ? { categoryPath } : {}),
      ...(shopId ? { shopId } : {}),
      ...(query.minPriceMinor !== undefined ? { minPriceMinor: query.minPriceMinor } : {}),
      ...(query.maxPriceMinor !== undefined ? { maxPriceMinor: query.maxPriceMinor } : {}),
      inStock: query.inStock === 'true',
      ...(cursor ? { cursor } : {}),
      limit: query.limit,
    });
  }

  /** Карточка витрины: магазин проверяется тем же правилом, что и `GET /api/shops/:slug`. */
  async getProductCard(shopSlug: string, slug: string): Promise<ProductCard> {
    const shop = await this.shops.getShopBySlug(shopSlug);
    const product = await this.products.findByShopAndSlug(shop.id, slug);
    if (!product || product.status !== 'PUBLISHED' || product.isHidden) {
      throw DomainError.notFound('PRODUCT_NOT_FOUND', 'Товар не найден');
    }

    const category = await this.categories.findById(product.categoryId);
    if (!category) {
      throw DomainError.notFound('PRODUCT_NOT_FOUND', 'Товар не найден');
    }

    return { product, category, shop };
  }

  getSellableVariants(variantIds: readonly string[]): Promise<SellableVariant[]> {
    return this.products.findSellableVariants(variantIds);
  }

  /**
   * Резерв для checkout (этап 6). Один вызов на заказ: повторное резервирование
   * того же `orderId` создаст вторую пару резервов, поэтому идемпотентность
   * обеспечивает `IdempotencyRecord` в `orders`.
   */
  async reserve(items: readonly ReserveItem[]): Promise<Result<void>> {
    if (items.length === 0) {
      return err(DomainError.validation('EMPTY_RESERVATION', 'Нет позиций для резерва'));
    }

    for (const item of items) {
      if (
        !Number.isInteger(item.qty) ||
        item.qty < 1 ||
        item.qty > MAX_VARIANTS_PER_ORDER_ITEM
      ) {
        return err(
          DomainError.validation('INVALID_QTY', `Количество: 1–${MAX_VARIANTS_PER_ORDER_ITEM}`, {
            variantId: item.variantId,
          }),
        );
      }
    }

    try {
      await this.stock.reserve(items);
      return ok(undefined);
    } catch (error) {
      if (isDomainError(error)) {
        return err(error);
      }
      throw error;
    }
  }

  commitReservation(orderId: string): Promise<void> {
    return this.stock.commitReservation(orderId);
  }

  releaseReservation(orderId: string): Promise<void> {
    return this.stock.releaseReservation(orderId);
  }
}

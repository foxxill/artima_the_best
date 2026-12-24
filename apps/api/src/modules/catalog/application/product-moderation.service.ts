import { Injectable } from '@nestjs/common';
import { DomainError } from '../../../shared/kernel/errors/domain-error.js';
import { ShopsService } from '../../shops/index.js';
import { assertProductModerationNotes } from '../domain/product-moderation.js';
import type {
  ProductModerationAction,
  ProductModerationEvent,
  ProductWithVariants,
} from '../domain/product.entity.js';
import { ProductRepository } from '../domain/product.repository.js';
import { CatalogService } from './catalog.service.js';
import type {
  ProductModerationBody,
  ProductModerationQuery,
} from './dto/product-moderation.dto.js';

/** Бренд в ответе модерации: только публичные поля и id для ссылок. */
export interface ModerationProductShop {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
}

export interface ModerationProductItem {
  readonly product: ProductWithVariants;
  readonly shop: ModerationProductShop;
}

/** Карточка товара для решения: сам товар, бренд и история событий. */
export interface ProductReview extends ModerationProductItem {
  readonly events: readonly ProductModerationEvent[];
}

/**
 * Скрытие товаров модератором (этап 4 «Демо v1»): товар уходит из витрины, карточки,
 * поиска и корзины; вернуть его может только явный `restore`. Свой бренд модерировать
 * нельзя — `403 OWN_SHOP_MODERATION`, как в допуске брендов.
 */
@Injectable()
export class ProductModerationService {
  constructor(
    private readonly products: ProductRepository,
    private readonly shops: ShopsService,
    private readonly catalog: CatalogService,
  ) {}

  async list(query: ProductModerationQuery): Promise<ModerationProductItem[]> {
    const shopIds = query.shopId
      ? [await this.requireShopId(query.shopId)]
      : await this.shops.listAllShopIds();
    if (shopIds.length === 0) {
      return [];
    }

    const rows = await this.products.listByShopIds(shopIds);
    const needle = query.q?.toLowerCase() ?? '';
    const onlyHidden = query.hidden === undefined ? null : query.hidden === 'true';
    const filtered = rows.filter((product) => {
      if (onlyHidden !== null && (product.moderationHiddenAt !== null) !== onlyHidden) {
        return false;
      }
      if (
        needle.length > 0 &&
        !product.title.toLowerCase().includes(needle) &&
        !product.slug.toLowerCase().includes(needle)
      ) {
        return false;
      }
      return true;
    });

    return this.withShops(filtered);
  }

  async getForReview(adminUserId: string, productId: string): Promise<ProductReview> {
    const item = await this.findProduct(adminUserId, productId);
    const events = await this.products.listModerationEvents(productId);
    return { ...item, events };
  }

  hide(
    adminUserId: string,
    productId: string,
    body: ProductModerationBody,
  ): Promise<ProductReview> {
    return this.moderate(adminUserId, productId, 'HIDE', body);
  }

  restore(
    adminUserId: string,
    productId: string,
    body: ProductModerationBody,
  ): Promise<ProductReview> {
    return this.moderate(adminUserId, productId, 'RESTORE', body);
  }

  private async moderate(
    adminUserId: string,
    productId: string,
    action: ProductModerationAction,
    body: ProductModerationBody,
  ): Promise<ProductReview> {
    await this.findProduct(adminUserId, productId);

    const internalReason = body.internalReason ?? null;
    const publicMessage = body.publicMessage ?? null;
    assertProductModerationNotes(action, { internalReason, publicMessage });

    const hidden = action === 'HIDE';
    const updated = await this.products.setModerationHidden(productId, hidden, {
      // Сообщение бренду хранится в товаре; при возврате метка скрытия снимается.
      note: hidden ? publicMessage : null,
      actorUserId: adminUserId,
      internalReason,
      publicMessage,
    });
    if (!updated) {
      throw DomainError.notFound('PRODUCT_NOT_FOUND', 'Товар не найден');
    }

    await this.catalog.refreshSearch([productId]);
    return this.getForReview(adminUserId, productId);
  }

  private async findProduct(adminUserId: string, productId: string): Promise<ModerationProductItem> {
    const [product] = await this.products.findByIds([productId]);
    if (!product) {
      throw DomainError.notFound('PRODUCT_NOT_FOUND', 'Товар не найден');
    }
    const items = await this.withShops([product]);
    const item = items[0];
    if (!item) {
      throw DomainError.notFound('PRODUCT_NOT_FOUND', 'Товар не найден');
    }
    const [shop] = await this.shops.getShopsByIds([product.shopId]);
    if (shop?.ownerUserId === adminUserId) {
      throw DomainError.forbidden('OWN_SHOP_MODERATION', 'Нельзя модерировать свой бренд');
    }
    return item;
  }

  private async withShops(products: readonly ProductWithVariants[]): Promise<ModerationProductItem[]> {
    if (products.length === 0) {
      return [];
    }
    const shops = await this.shops.getShopsByIds([...new Set(products.map((row) => row.shopId))]);
    const byId = new Map(shops.map((shop) => [shop.id, shop]));

    const items: ModerationProductItem[] = [];
    for (const product of products) {
      const shop = byId.get(product.shopId);
      if (!shop) {
        continue;
      }
      items.push({ product, shop: { id: shop.id, slug: shop.slug, name: shop.name } });
    }
    return items;
  }

  private async requireShopId(shopId: string): Promise<string> {
    const [shop] = await this.shops.getShopsByIds([shopId]);
    if (!shop) {
      throw DomainError.notFound('SHOP_NOT_FOUND', 'Мастерская не найдена');
    }
    return shop.id;
  }
}

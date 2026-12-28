import { Injectable } from '@nestjs/common';
import { CatalogService, type SellableVariant } from '../../catalog/index.js';
import { RecommendationService } from '../../search/index.js';
import { DomainError } from '../../../shared/kernel/errors/domain-error.js';
import {
  ShopsService,
  assertShopAcceptsOrders,
  isShopStorefrontVisible,
  vacationPurchaseBlock,
  type Shop,
} from '../../shops/index.js';
import type {
  AddCartItemData,
  CartAvailabilityPatch,
  CartItemView,
  CartView,
  CheckoutCart,
} from '../domain/cart.entity.js';
import { MAX_CART_ITEM_QTY } from '../domain/cart.entity.js';
import { CartRepository } from '../domain/cart.repository.js';

/** Публичный API модуля `cart` (MVP §4). */
@Injectable()
export class CartService {
  constructor(
    private readonly carts: CartRepository,
    private readonly catalog: CatalogService,
    private readonly shops: ShopsService,
    private readonly recommendations: RecommendationService,
  ) {}

  async getCart(userId: string): Promise<CartView> {
    const cart = await this.carts.findByUserId(userId);
    if (!cart) {
      return emptyCart();
    }

    const variants = await this.catalog.getSellableVariants(
      cart.items.map((item) => item.variantId),
    );
    const shops = await this.shops.getShopsByIds([
      ...new Set(cart.items.map((item) => item.shopId)),
    ]);
    const variantsById = new Map(variants.map((variant) => [variant.variantId, variant]));
    const shopsById = new Map(shops.map((shop) => [shop.id, shop]));

    const items: CartItemView[] = [];
    const patches: CartAvailabilityPatch[] = [];
    let itemsTotalMinor = 0;

    const now = new Date();
    for (const item of cart.items) {
      const variant = variantsById.get(item.variantId);
      const shop = shopsById.get(item.shopId);
      const isAvailable = availability(variant, shop, item.qty, now);

      if (item.isAvailable !== isAvailable) {
        patches.push({ itemId: item.id, isAvailable });
      }

      const shopVisible = shop !== undefined && isShopStorefrontVisible(shop);
      items.push({
        id: item.id,
        productId: item.productId,
        variantId: item.variantId,
        shopId: item.shopId,
        productSlug: variant?.productSlug ?? null,
        shopSlug: shop && shopVisible ? shop.slug : null,
        shopName: shop?.name ?? null,
        shopShippingPriceMinor: shop?.shippingPriceMinor ?? null,
        shopPickupAvailable: shop?.pickupAvailable ?? null,
        leadTimeDays: variant ? (variant.leadTimeDays ?? variant.productLeadTimeDays) : null,
        shopReturnPolicy: shop?.returnPolicy ?? null,
        title: item.titleSnapshot,
        variantTitle: item.variantTitleSnapshot,
        priceMinorSnapshot: item.priceMinorSnapshot,
        qty: item.qty,
        coverUrl: item.coverUrlSnapshot,
        availableQty: variant?.availableQty ?? null,
        isAvailable,
      });
      itemsTotalMinor += item.priceMinorSnapshot * item.qty;
    }

    await this.carts.updateAvailability(userId, patches);

    return {
      currency: cart.currency,
      items,
      itemsTotalMinor,
      hasUnavailable: items.some((item) => !item.isAvailable),
    };
  }

  /**
   * Добавление увеличивает количество существующей позиции. Снимки обновляются
   * по текущему каталогу: заголовок и обложка не должны оставаться от старой версии.
   */
  async addItem(userId: string, variantId: string, qty: number): Promise<CartView> {
    assertQty(qty);

    const [variant] = await this.catalog.getSellableVariants([variantId]);
    if (!variant || !variant.isActive || !variant.isProductAvailable) {
      throw DomainError.notFound('VARIANT_NOT_FOUND', 'Товар недоступен');
    }

    const [shop] = await this.shops.getShopsByIds([variant.shopId]);
    if (!shop || !isShopStorefrontVisible(shop)) {
      throw DomainError.notFound('VARIANT_NOT_FOUND', 'Товар недоступен');
    }
    // Отпуск `HIDE_BUY` и запрос закрытия блокируют покупку (этап 3.6).
    assertShopAcceptsOrders(shop, new Date());

    const cart = await this.carts.findByUserId(userId);
    const existing = cart?.items.find((item) => item.variantId === variantId);
    const nextQty = (existing?.qty ?? 0) + qty;
    // Единственный экземпляр продаётся по одной штуке (этап 2.1).
    if (variant.availabilityMode === 'ONE_OF_A_KIND' && nextQty > 1) {
      throw DomainError.validation(
        'INVALID_QTY',
        'Единственный экземпляр: можно купить только 1 шт.',
        { variantId, maxQty: 1 },
      );
    }
    if (nextQty > MAX_CART_ITEM_QTY) {
      throw DomainError.validation(
        'INVALID_QTY',
        `Количество: 1–${MAX_CART_ITEM_QTY}`,
        { variantId },
      );
    }
    if (variant.availableQty !== null && nextQty > variant.availableQty) {
      throw DomainError.conflict('OUT_OF_STOCK', 'Товара не хватает', {
        variantId,
        availableQty: variant.availableQty,
        requestedQty: nextQty,
      });
    }

    const data: AddCartItemData = {
      productId: variant.productId,
      variantId: variant.variantId,
      shopId: variant.shopId,
      qty,
      titleSnapshot: variant.productTitle,
      variantTitleSnapshot: variant.title,
      priceMinorSnapshot: variant.priceMinor,
      coverUrlSnapshot: variant.coverUrl,
    };

    await this.carts.addItem(userId, data);
    await this.recommendations.recordInteraction(userId, variant.productId, 'CART');
    await this.syncCartSignals(userId);
    return this.getCart(userId);
  }

  async updateQty(userId: string, itemId: string, qty: number): Promise<CartView> {
    assertQty(qty);

    const cart = await this.carts.findByUserId(userId);
    const item = cart?.items.find((entry) => entry.id === itemId);
    if (!item) {
      throw DomainError.notFound('CART_ITEM_NOT_FOUND', 'Позиция корзины не найдена');
    }

    // PATCH — такое же изменение количества, как и POST: контракт §7.8 обещает
    // `OUT_OF_STOCK`, поэтому не даём выставить больше, чем есть сейчас.
    const [variant] = await this.catalog.getSellableVariants([item.variantId]);
    if (!variant || !variant.isActive || !variant.isProductAvailable) {
      throw DomainError.conflict('OUT_OF_STOCK', 'Товар недоступен', {
        variantId: item.variantId,
      });
    }
    if (variant.availabilityMode === 'ONE_OF_A_KIND' && qty > 1) {
      throw DomainError.validation(
        'INVALID_QTY',
        'Единственный экземпляр: можно купить только 1 шт.',
        { variantId: item.variantId, maxQty: 1 },
      );
    }
    if (variant.availableQty !== null && qty > variant.availableQty) {
      throw DomainError.conflict('OUT_OF_STOCK', 'Товара не хватает', {
        variantId: item.variantId,
        availableQty: variant.availableQty,
        requestedQty: qty,
      });
    }

    const updated = await this.carts.updateQty(userId, itemId, qty);
    if (!updated) {
      throw DomainError.notFound('CART_ITEM_NOT_FOUND', 'Позиция корзины не найдена');
    }
    await this.syncCartSignals(userId);
    return this.getCart(userId);
  }

  async removeItem(userId: string, itemId: string): Promise<CartView> {
    const removed = await this.carts.removeItem(userId, itemId);
    if (!removed) {
      throw DomainError.notFound('CART_ITEM_NOT_FOUND', 'Позиция корзины не найдена');
    }
    await this.syncCartSignals(userId);
    return this.getCart(userId);
  }

  async clear(userId: string): Promise<void> {
    await this.carts.clear(userId);
    await this.syncCartSignals(userId);
  }

  /**
   * Снимок для checkout без обращения к `catalog`/`shops`: заказы сами перечитают
   * актуальные цены, остатки и видимость (MVP §8.2). `null`-корзина = `CART_EMPTY`.
   */
  async getCheckoutCart(userId: string): Promise<CheckoutCart> {
    const cart = await this.carts.findByUserId(userId);
    if (!cart) {
      return { cartId: null, currency: 'RUB', items: [] };
    }

    return {
      cartId: cart.id,
      currency: cart.currency,
      items: cart.items.map((item) => ({
        id: item.id,
        productId: item.productId,
        variantId: item.variantId,
        shopId: item.shopId,
        qty: item.qty,
        titleSnapshot: item.titleSnapshot,
        variantTitleSnapshot: item.variantTitleSnapshot,
        priceMinorSnapshot: item.priceMinorSnapshot,
        coverUrlSnapshot: item.coverUrlSnapshot,
      })),
    };
  }

  /** После успешной оплаты из корзины уходят только оплаченные позиции. */
  async removeItems(userId: string, itemIds: readonly string[]): Promise<void> {
    await this.carts.removeItems(userId, itemIds);
    await this.syncCartSignals(userId);
  }

  /** `search` хранит `inCart`-сигналы, чтобы рекомендации не читали `cart.*`. */
  private async syncCartSignals(userId: string): Promise<void> {
    const cart = await this.carts.findByUserId(userId);
    await this.recommendations.replaceCartSignals(
      userId,
      cart?.items.map((item) => item.productId) ?? [],
    );
  }
}

function assertQty(qty: number): void {
  if (!Number.isInteger(qty) || qty < 1 || qty > MAX_CART_ITEM_QTY) {
    throw DomainError.validation(
      'INVALID_QTY',
      `Количество: 1–${MAX_CART_ITEM_QTY}`,
    );
  }
}

function availability(
  variant: SellableVariant | undefined,
  shop: Shop | undefined,
  qty: number,
  now: Date,
): boolean {
  if (!variant || !shop) {
    return false;
  }
  if (!variant.isActive || !variant.isProductAvailable) {
    return false;
  }
  if (!isShopStorefrontVisible(shop) || vacationPurchaseBlock(shop, now) !== null) {
    return false;
  }
  return variant.availableQty === null || variant.availableQty >= qty;
}

function emptyCart(): CartView {
  return {
    currency: 'RUB',
    items: [],
    itemsTotalMinor: 0,
    hasUnavailable: false,
  };
}


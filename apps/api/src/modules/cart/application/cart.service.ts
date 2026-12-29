import { Inject, Injectable } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../../../shared/kernel/config/index.js';
import { DomainError } from '../../../shared/kernel/errors/domain-error.js';
import { CatalogService } from '../../catalog/index.js';
import { RecommendationService } from '../../search/index.js';
import {
  ShopsService,
  assertShopAcceptsOrders,
  isShopStorefrontVisible,
  shopAcceptsOrders,
  vacationPurchaseBlock,
  type Shop,
} from '../../shops/index.js';
import { cartItemLimit, planCartMerge } from '../domain/cart-merge.js';
import type {
  AddCartItemData,
  CartAvailabilityPatch,
  CartChangeView,
  CartGroupUnavailableReason,
  CartGroupView,
  CartItemChange,
  CartItemRecord,
  CartItemView,
  CartOwner,
  CartPricePatch,
  CartView,
  CheckoutCart,
  MergeCartItem,
} from '../domain/cart.entity.js';
import { MAX_CART_ITEM_QTY, emptyCartView } from '../domain/cart.entity.js';
import { CartRepository } from '../domain/cart.repository.js';
import { hashGuestCartToken } from '../domain/guest-cart-token.js';

/** Публичный API модуля `cart` (MVP §4, этап 6.1). */
@Injectable()
export class CartService {
  constructor(
    private readonly carts: CartRepository,
    private readonly catalog: CatalogService,
    private readonly shops: ShopsService,
    private readonly recommendations: RecommendationService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  /**
   * Корзина владельца с валидацией (`CRT-03`): доступность, изменение цены,
   * отпуск и приостановка бренда. `null` — гость без cookie, ответ пустой.
   */
  async getCart(owner: CartOwner | null): Promise<CartView> {
    if (!owner) {
      return emptyCartView();
    }
    const cart = await this.carts.findByOwner(owner);
    if (!cart) {
      return emptyCartView();
    }

    const variants = await this.catalog.getSellableVariants(
      cart.items.map((item) => item.variantId),
    );
    const shops = await this.shops.getShopsByIds([
      ...new Set(cart.items.map((item) => item.shopId)),
    ]);
    const variantsById = new Map(variants.map((variant) => [variant.variantId, variant]));
    const shopsById = new Map(shops.map((shop) => [shop.id, shop]));

    const now = new Date();
    const items: CartItemView[] = [];
    const changes: CartChangeView[] = [];
    const availabilityPatches: CartAvailabilityPatch[] = [];
    const pricePatches: CartPricePatch[] = [];
    let itemsTotalMinor = 0;

    for (const item of cart.items) {
      const variant = variantsById.get(item.variantId);
      const shop = shopsById.get(item.shopId);
      const shopReason = shopUnavailableReason(shop, now);
      const productGone = variant === undefined || !variant.isProductAvailable;
      const stockOk =
        variant !== undefined &&
        variant.isActive &&
        (variant.availableQty === null || variant.availableQty >= item.qty);
      const isAvailable = shopReason === null && !productGone && stockOk;

      if (item.isAvailable !== isAvailable) {
        availabilityPatches.push({ itemId: item.id, isAvailable });
      }

      // Снимок цены обновляется по каталогу, цена добавления остаётся для сравнения (`E-04`).
      const currentPrice = variant !== undefined && !productGone ? variant.priceMinor : null;
      const nextSnapshot = currentPrice ?? item.priceMinorSnapshot;
      if (nextSnapshot !== item.priceMinorSnapshot) {
        pricePatches.push({ itemId: item.id, priceMinorSnapshot: nextSnapshot });
      }
      const priceChanged = nextSnapshot !== item.priceMinorAdded;
      const state: ItemState = { shopReason, productGone, stockOk, priceChanged };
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
        priceMinorSnapshot: nextSnapshot,
        priceMinorAdded: item.priceMinorAdded,
        priceMinorCurrent: currentPrice,
        priceChanged,
        qty: item.qty,
        coverUrl: item.coverUrlSnapshot,
        availableQty: variant?.availableQty ?? null,
        isAvailable,
        change: primaryChange(state),
      });
      changes.push(...itemChanges(item, state, nextSnapshot));
      itemsTotalMinor += nextSnapshot * item.qty;
    }

    await this.carts.updateAvailability(owner, availabilityPatches);
    await this.carts.updatePriceSnapshots(owner, pricePatches);

    const groups = buildGroups(items);
    return {
      currency: cart.currency,
      items,
      groups,
      itemsTotalMinor,
      hasUnavailable: items.some((item) => !item.isAvailable),
      ordersCount: groups.length,
      ordersWarning: ordersWarning(groups.length),
      changes,
      requiresPriceConfirmation: changes.some((change) => change.kind === 'PRICE_CHANGED'),
    };
  }

  /**
   * Добавление увеличивает количество существующей позиции. Снимки обновляются
   * по текущему каталогу: заголовок и обложка не должны оставаться от старой версии.
   */
  async addItem(owner: CartOwner, variantId: string, qty: number): Promise<CartView> {
    assertQty(qty);

    const [variant] = await this.catalog.getSellableVariants([variantId]);
    if (!variant) {
      throw DomainError.notFound('VARIANT_NOT_FOUND', 'Товар недоступен');
    }
    // Товар есть, но снят с публикации, скрыт или в архиве (`SYS-02`, этап 2.5).
    if (!variant.isProductAvailable) {
      throw DomainError.gone('PRODUCT_GONE', 'Товар больше не продаётся', {
        variantId,
        productId: variant.productId,
      });
    }
    if (!variant.isActive) {
      throw DomainError.notFound('VARIANT_NOT_FOUND', 'Товар недоступен');
    }

    const [shop] = await this.shops.getShopsByIds([variant.shopId]);
    if (!shop || !isShopStorefrontVisible(shop)) {
      throw DomainError.gone('SHOP_SUSPENDED', 'Бренд приостановлен', {
        shopId: variant.shopId,
        slug: shop?.slug ?? null,
        name: shop?.name ?? null,
      });
    }
    // Отпуск `HIDE_BUY` и запрос закрытия блокируют покупку (этап 3.6).
    assertShopAcceptsOrders(shop, new Date());

    const cart = await this.carts.findByOwner(owner);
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
      throw DomainError.conflict('QTY_EXCEEDS_STOCK', 'Товара не хватает', {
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
      priceMinorAdded: variant.priceMinor,
      coverUrlSnapshot: variant.coverUrl,
    };

    await this.carts.addItem(owner, data);
    if (owner.kind === 'user') {
      await this.recommendations.recordInteraction(owner.userId, variant.productId, 'CART');
      await this.syncCartSignals(owner.userId);
    }
    return this.getCart(owner);
  }

  async updateQty(owner: CartOwner | null, itemId: string, qty: number): Promise<CartView> {
    assertQty(qty);

    const cart = owner ? await this.carts.findByOwner(owner) : null;
    const item = cart?.items.find((entry) => entry.id === itemId);
    if (!item) {
      throw DomainError.notFound('CART_ITEM_NOT_FOUND', 'Позиция корзины не найдена');
    }

    // PATCH — такое же изменение количества, как и POST: контракт §7.8 обещает
    // ошибку остатка, поэтому не даём выставить больше, чем есть сейчас.
    const [variant] = await this.catalog.getSellableVariants([item.variantId]);
    if (!variant || !variant.isActive || !variant.isProductAvailable) {
      throw DomainError.conflict('CART_ITEM_UNAVAILABLE', 'Товар недоступен', {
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
      throw DomainError.conflict('QTY_EXCEEDS_STOCK', 'Товара не хватает', {
        variantId: item.variantId,
        availableQty: variant.availableQty,
        requestedQty: qty,
      });
    }

    const updated = owner ? await this.carts.updateQty(owner, itemId, qty) : false;
    if (!updated) {
      throw DomainError.notFound('CART_ITEM_NOT_FOUND', 'Позиция корзины не найдена');
    }
    if (owner?.kind === 'user') {
      await this.syncCartSignals(owner.userId);
    }
    return this.getCart(owner);
  }

  async removeItem(owner: CartOwner | null, itemId: string): Promise<CartView> {
    const removed = owner ? await this.carts.removeItem(owner, itemId) : false;
    if (!removed) {
      throw DomainError.notFound('CART_ITEM_NOT_FOUND', 'Позиция корзины не найдена');
    }
    if (owner?.kind === 'user') {
      await this.syncCartSignals(owner.userId);
    }
    return this.getCart(owner);
  }

  async clear(owner: CartOwner | null): Promise<void> {
    if (!owner) {
      return;
    }
    await this.carts.clear(owner);
    if (owner.kind === 'user') {
      await this.syncCartSignals(owner.userId);
    }
  }

  /** Явное подтверждение новых цен (`E-04`): `itemIds === null` — все позиции. */
  async confirmPrices(
    owner: CartOwner | null,
    itemIds: readonly string[] | null,
  ): Promise<CartView> {
    if (!owner) {
      return emptyCartView();
    }
    await this.carts.confirmPrices(owner, itemIds);
    return this.getCart(owner);
  }

  /**
   * Слияние гостевой корзины после входа (`CRT-05`): дубли суммируются в пределах
   * остатка, недоступные позиции не переносятся, гостевая корзина удаляется.
   */
  async mergeGuestCart(userId: string, guestToken: string | null): Promise<CartView> {
    const user: CartOwner = { kind: 'user', userId };
    if (!guestToken) {
      return this.getCart(user);
    }
    const tokenHash = hashGuestCartToken(guestToken);
    const guest = await this.carts.findByOwner({
      kind: 'guest',
      tokenHash,
      expiresAt: new Date(),
    });
    if (!guest || guest.items.length === 0) {
      return this.getCart(user);
    }

    const variants = await this.catalog.getSellableVariants(
      guest.items.map((item) => item.variantId),
    );
    const variantsById = new Map(variants.map((variant) => [variant.variantId, variant]));
    const shops = await this.shops.getShopsByIds([
      ...new Set(guest.items.map((item) => item.shopId)),
    ]);
    const shopsById = new Map(shops.map((shop) => [shop.id, shop]));
    const now = new Date();

    const limits = new Map<string, number>();
    for (const item of guest.items) {
      const variant = variantsById.get(item.variantId);
      const shop = shopsById.get(item.shopId);
      const sellable =
        variant !== undefined &&
        variant.isActive &&
        variant.isProductAvailable &&
        shop !== undefined &&
        shopAcceptsOrders(shop, now);
      limits.set(
        item.variantId,
        sellable ? cartItemLimit(variant.availableQty, variant.availabilityMode) : 0,
      );
    }

    const plan = planCartMerge(guest.items, limits);
    const merged: MergeCartItem[] = [];
    for (const entry of plan) {
      const guestItem = guest.items.find((item) => item.variantId === entry.variantId);
      const variant = variantsById.get(entry.variantId);
      if (!guestItem || !variant) {
        continue;
      }
      merged.push({
        item: {
          productId: variant.productId,
          variantId: variant.variantId,
          shopId: variant.shopId,
          qty: entry.guestQty,
          titleSnapshot: variant.productTitle,
          variantTitleSnapshot: variant.title,
          priceMinorSnapshot: variant.priceMinor,
          priceMinorAdded: guestItem.priceMinorAdded,
          coverUrlSnapshot: variant.coverUrl,
        },
        maxQty: entry.maxQty,
      });
    }

    const count = await this.carts.mergeGuestIntoUser(userId, tokenHash, merged);
    if (count > 0) {
      for (const entry of merged) {
        await this.recommendations.recordInteraction(userId, entry.item.productId, 'CART');
      }
      await this.syncCartSignals(userId);
    }
    return this.getCart(user);
  }

  /**
   * Снимок для checkout без обращения к `catalog`/`shops`: заказы сами перечитают
   * актуальные цены, остатки и видимость (MVP §8.2). `null`-корзина = `CART_EMPTY`.
   */
  async getCheckoutCart(userId: string): Promise<CheckoutCart> {
    return this.getCheckoutCartForOwner({ kind: 'user', userId });
  }

  /** То же для гостя (этап 6.5, `CRT-06`): корзина по cookie `guest_cart`. */
  async getCheckoutCartForOwner(owner: CartOwner | null): Promise<CheckoutCart> {
    const cart = owner ? await this.carts.findByOwner(owner) : null;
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
        priceMinorAdded: item.priceMinorAdded,
        coverUrlSnapshot: item.coverUrlSnapshot,
      })),
    };
  }

  /** После успешной оплаты из корзины уходят только оплаченные позиции. */
  async removeItems(userId: string, itemIds: readonly string[]): Promise<void> {
    await this.carts.removeItems(userId, itemIds);
    await this.syncCartSignals(userId);
  }

  /** То же для гостевой корзины: сигналы рекомендаций гостю не пишутся. */
  async removeItemsForOwner(owner: CartOwner | null, itemIds: readonly string[]): Promise<void> {
    if (!owner) {
      return;
    }
    await this.carts.removeItemsForOwner(owner, itemIds);
    if (owner.kind === 'user') {
      await this.syncCartSignals(owner.userId);
    }
  }

  /** `search` хранит `inCart`-сигналы, чтобы рекомендации не читали `cart.*`. */
  private async syncCartSignals(userId: string): Promise<void> {
    const cart = await this.carts.findByOwner({ kind: 'user', userId });
    await this.recommendations.replaceCartSignals(
      userId,
      cart?.items.map((item) => item.productId) ?? [],
    );
  }
}

/** Состояние позиции после валидации: из него собираются флаги и список изменений. */
interface ItemState {
  readonly shopReason: CartGroupUnavailableReason | null;
  readonly productGone: boolean;
  readonly stockOk: boolean;
  readonly priceChanged: boolean;
}

function assertQty(qty: number): void {
  if (!Number.isInteger(qty) || qty < 1 || qty > MAX_CART_ITEM_QTY) {
    throw DomainError.validation(
      'INVALID_QTY',
      `Количество: 1–${MAX_CART_ITEM_QTY}`,
    );
  }
}

/** Почему бренд не принимает заказы: приостановка, отпуск `HIDE_BUY` или закрытие. */
function shopUnavailableReason(
  shop: Shop | undefined,
  now: Date,
): CartGroupUnavailableReason | null {
  if (!shop || !isShopStorefrontVisible(shop)) {
    return 'SHOP_SUSPENDED';
  }
  const block = vacationPurchaseBlock(shop, now);
  if (block === 'SHOP_ON_VACATION') {
    return 'SHOP_ON_VACATION';
  }
  if (block === 'SHOP_CLOSING') {
    return 'SHOP_CLOSING';
  }
  return null;
}

/** Самое важное изменение позиции: бренд → товар → остаток → цена. */
function primaryChange(state: ItemState): CartItemChange | null {
  if (state.shopReason) {
    return state.shopReason;
  }
  if (state.productGone) {
    return 'PRODUCT_GONE';
  }
  if (!state.stockOk) {
    return 'UNAVAILABLE';
  }
  return state.priceChanged ? 'PRICE_CHANGED' : null;
}

/** Полный список изменений позиции: показываем все причины, а не только главную. */
function itemChanges(
  item: CartItemRecord,
  state: ItemState,
  currentPrice: number,
): CartChangeView[] {
  const base = { itemId: item.id, variantId: item.variantId, title: item.titleSnapshot };
  const list: CartChangeView[] = [];
  if (state.shopReason) {
    list.push({
      ...base,
      kind: state.shopReason,
      priceMinorAdded: null,
      priceMinorCurrent: null,
    });
  }
  if (state.productGone) {
    list.push({
      ...base,
      kind: 'PRODUCT_GONE',
      priceMinorAdded: null,
      priceMinorCurrent: null,
    });
  } else if (!state.stockOk) {
    list.push({
      ...base,
      kind: 'UNAVAILABLE',
      priceMinorAdded: null,
      priceMinorCurrent: null,
    });
  }
  if (state.priceChanged) {
    list.push({
      ...base,
      kind: 'PRICE_CHANGED',
      priceMinorAdded: item.priceMinorAdded,
      priceMinorCurrent: currentPrice,
    });
  }
  return list;
}

/** Группы по брендам (`CRT-01`): подитог, доставка, максимальный срок, доступность. */
function buildGroups(items: readonly CartItemView[]): CartGroupView[] {
  const groups = new Map<string, MutableGroup>();
  for (const item of items) {
    let group = groups.get(item.shopId);
    if (!group) {
      group = {
        shopId: item.shopId,
        shopSlug: item.shopSlug,
        shopName: item.shopName,
        items: [],
        itemsTotalMinor: 0,
        shippingPriceMinor: item.shopShippingPriceMinor,
        pickupAvailable: item.shopPickupAvailable,
        leadTimeDays: null,
        isAvailable: true,
        unavailableReason: null,
      };
      groups.set(item.shopId, group);
    }
    group.items.push(item);
    group.itemsTotalMinor += item.priceMinorSnapshot * item.qty;
    if (item.leadTimeDays !== null) {
      group.leadTimeDays = Math.max(group.leadTimeDays ?? 0, item.leadTimeDays);
    }
    if (!item.isAvailable) {
      group.isAvailable = false;
      group.unavailableReason ??= groupReasonOf(item.change);
    }
  }
  return [...groups.values()];
}

interface MutableGroup {
  readonly shopId: string;
  readonly shopSlug: string | null;
  readonly shopName: string | null;
  readonly items: CartItemView[];
  itemsTotalMinor: number;
  readonly shippingPriceMinor: number | null;
  readonly pickupAvailable: boolean | null;
  leadTimeDays: number | null;
  isAvailable: boolean;
  unavailableReason: CartGroupUnavailableReason | null;
}

function groupReasonOf(change: CartItemChange | null): CartGroupUnavailableReason | null {
  return change === 'SHOP_ON_VACATION' || change === 'SHOP_CLOSING' || change === 'SHOP_SUSPENDED'
    ? change
    : null;
}

/** Предупреждение о разделении заказа (`CRT-07`): один заказ на бренд. */
function ordersWarning(count: number): string | null {
  if (count <= 1) {
    return null;
  }
  return (
    `Заказ будет разделён на ${count} ${plural(count, 'заказ', 'заказа', 'заказов')} ` +
    `от ${count} ${plural(count, 'бренда', 'брендов', 'брендов')}: ` +
    'отдельные отправки, сроки и возвраты.'
  );
}

function plural(count: number, one: string, few: string, many: string): string {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) {
    return one;
  }
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) {
    return few;
  }
  return many;
}

import { Inject, Injectable } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../../../shared/kernel/config/index.js';
import { DomainError } from '../../../shared/kernel/errors/domain-error.js';
import { CartService, type CheckoutCart, type CheckoutCartItem } from '../../cart/index.js';
import { CatalogService } from '../../catalog/index.js';
import {
  LogisticsService,
  type ShippingQuote,
  type ShippingQuoteInput,
  type TaxCalculation,
} from '../../logistics/index.js';
import { ShopsService, type Shop } from '../../shops/index.js';
import type {
  CheckoutAddress,
  CheckoutConsents,
  CheckoutSessionRecord,
  CheckoutSessionStatus,
  CheckoutShippingChoice,
  CheckoutStep,
  CheckoutTotals,
} from '../domain/checkout-session.entity.js';
import { CheckoutSessionRepository } from '../domain/checkout-session.repository.js';
import type { SellerContacts } from '../domain/order.entity.js';
import type {
  CheckoutContactBody,
  CheckoutPaymentBody,
  CheckoutShippingBody,
} from './dto/checkout-session.dto.js';

/** Заглушка `ST-16`: вес позиции для тарифа `WEIGHT`, кг. */
const STUB_ITEM_WEIGHT_KG = 0.5;

export interface CheckoutGroupItemView {
  readonly itemId: string;
  readonly productId: string;
  readonly variantId: string;
  readonly title: string;
  readonly variantTitle: string;
  readonly qty: number;
  readonly unitPriceMinor: number;
  readonly lineTotalMinor: number;
  readonly coverUrl: string | null;
  readonly leadTimeDays: number | null;
  readonly isAvailable: boolean;
}

export interface CheckoutReservationView {
  readonly status: 'NONE' | 'ACTIVE' | 'EXPIRED';
  readonly expiresAt: Date | null;
  readonly conflicts: readonly { readonly variantId: string; readonly reason: string }[];
}

export interface CheckoutGroupView {
  readonly shopId: string;
  readonly shopName: string;
  readonly seller: SellerContacts;
  readonly items: readonly CheckoutGroupItemView[];
  readonly itemsTotalMinor: number;
  readonly deliveryOptions: readonly ShippingQuote[];
  readonly selectedMethodId: string | null;
  readonly deliveryAvailable: boolean;
  readonly deliveryError: string | null;
  readonly shippingCostMinor: number;
  readonly minOrderMinor: number | null;
  readonly minOrderShortfallMinor: number;
  readonly leadTimeDays: number | null;
  readonly reservation: CheckoutReservationView;
  readonly totalMinor: number;
}

export interface CheckoutSessionView {
  readonly id: string;
  readonly status: CheckoutSessionStatus;
  readonly step: CheckoutStep;
  readonly expiresAt: Date;
  readonly contact: {
    readonly name: string | null;
    readonly phone: string | null;
    readonly notes: string | null;
  };
  readonly address: CheckoutAddress | null;
  readonly paymentMethod: string | null;
  readonly consents: CheckoutConsents;
  readonly groups: readonly CheckoutGroupView[];
  readonly totals: CheckoutTotals;
  readonly tax: TaxCalculation & { readonly note: string };
  readonly blockers: readonly string[];
  readonly canSubmit: boolean;
}

/**
 * Checkout-сессия (этап 6.2, `COM-02…COM-05`): шаги контакта, доставки по брендам,
 * оплаты и проверки. Заказы создаёт `POST /api/checkout` с `sessionId`.
 */
@Injectable()
export class CheckoutSessionService {
  constructor(
    private readonly sessions: CheckoutSessionRepository,
    private readonly carts: CartService,
    private readonly catalog: CatalogService,
    private readonly shops: ShopsService,
    private readonly logistics: LogisticsService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  /** Открыть сессию: повторный вход продолжает незавершённое оформление. */
  async open(buyerUserId: string): Promise<CheckoutSessionView> {
    const existing = await this.sessions.findOpenByBuyer(buyerUserId);
    if (existing && existing.expiresAt.getTime() > Date.now()) {
      return this.buildView(existing);
    }
    if (existing) {
      await this.expire(existing);
    }
    const created = await this.sessions.create({
      buyerUserId,
      expiresAt: new Date(Date.now() + this.config.CHECKOUT_SESSION_TTL_MINUTES * 60_000),
    });
    return this.buildView(created);
  }

  async updateContact(
    buyerUserId: string,
    sessionId: string,
    body: CheckoutContactBody,
  ): Promise<CheckoutSessionView> {
    const session = await this.requireSession(sessionId, buyerUserId);
    const updated = await this.sessions.update(session.id, {
      contactName: body.contactName,
      contactPhone: body.contactPhone,
      notes: body.notes ?? null,
      step: 'SHIPPING',
    });
    return this.buildView(updated);
  }

  /** Шаг `COM-03`: адрес и метод доставки по каждому бренду корзины. */
  async updateShipping(
    buyerUserId: string,
    sessionId: string,
    body: CheckoutShippingBody,
  ): Promise<CheckoutSessionView> {
    const session = await this.requireSession(sessionId, buyerUserId);
    const cart = await this.carts.getCheckoutCart(buyerUserId);
    const shops = await this.shops.getShopsByIds([
      ...new Set(cart.items.map((item) => item.shopId)),
    ]);
    const shopsById = new Map(shops.map((shop) => [shop.id, shop]));
    const region = body.address?.region ?? session.address?.region ?? null;
    const quotes = await this.quotesForCart(cart, shopsById, region);

    const choices: CheckoutShippingChoice[] = [];
    for (const entry of body.delivery) {
      if (!cart.items.some((item) => item.shopId === entry.shopId)) {
        throw DomainError.validation('DELIVERY_SHOP_MISMATCH', 'Бренд не из корзины', {
          shopId: entry.shopId,
        });
      }
      const quote = quotes.get(entry.shopId)?.find((item) => item.methodId === entry.methodId);
      if (!quote) {
        throw DomainError.validation('DELIVERY_METHOD_NOT_FOUND', 'Метод доставки не найден', {
          shopId: entry.shopId,
          methodId: entry.methodId,
        });
      }
      if (!quote.available) {
        throw DomainError.validation('DELIVERY_NOT_AVAILABLE',
          'Доставка по этому адресу недоступна',
          { shopId: entry.shopId, methodId: entry.methodId },
        );
      }
      if (!quote.isPickup && !entry.address) {
        throw DomainError.validation('DELIVERY_ADDRESS_REQUIRED', 'Для доставки нужен адрес', {
          shopId: entry.shopId,
        });
      }
      choices.push({
        shopId: entry.shopId,
        methodId: entry.methodId,
        address: entry.address ?? null,
      });
    }

    const updated = await this.sessions.update(session.id, {
      shipping: choices,
      address: body.address
        ? {
            line: body.address.line,
            city: body.address.city ?? null,
            region: body.address.region ?? null,
          }
        : session.address,
      step: 'PAYMENT',
    });
    return this.buildView(updated);
  }

  async updatePayment(
    buyerUserId: string,
    sessionId: string,
    body: CheckoutPaymentBody,
  ): Promise<CheckoutSessionView> {
    const session = await this.requireSession(sessionId, buyerUserId);
    const updated = await this.sessions.update(session.id, {
      paymentMethod: body.paymentMethod,
      consents: { offer: body.consents.offer, privacy: body.consents.privacy },
      step: 'REVIEW',
    });
    return this.buildView(updated);
  }

  async review(buyerUserId: string, sessionId: string): Promise<CheckoutSessionView> {
    return this.buildView(await this.requireSession(sessionId, buyerUserId));
  }

  /** Закрытие сессии покупателем: резервы снимаются, остаток возвращается. */
  async cancel(buyerUserId: string, sessionId: string): Promise<void> {
    const session = await this.requireSession(sessionId, buyerUserId);
    await this.catalog.releaseSessionReservations(session.id);
    await this.sessions.setStatus(session.id, 'CANCELLED');
  }

  /** Заказы созданы: сессия закрывается как завершённая. */
  async complete(sessionId: string): Promise<void> {
    await this.sessions.setStatus(sessionId, 'COMPLETED');
  }

  /**
   * Резерв остатка на время оплаты (этап 6.3, `CRT-04`): мягкий на 15 минут,
   * для единственного экземпляра — эксклюзивный (`ITEM_RESERVED_BY_OTHER`).
   */
  async reserve(buyerUserId: string, sessionId: string): Promise<CheckoutSessionView> {
    const session = await this.requireSession(sessionId, buyerUserId);
    const cart = await this.carts.getCheckoutCart(buyerUserId);
    if (cart.items.length === 0) {
      throw new DomainError('CART_EMPTY', 'Корзина пуста');
    }
    const existing = await this.catalog.listSessionReservations(session.id);
    if (existing.some((reservation) => reservation.status === 'ACTIVE')) {
      return this.buildView(session);
    }

    const result = await this.catalog.reserve(
      cart.items.map((item) => ({
        variantId: item.variantId,
        orderId: null,
        orderItemId: null,
        qty: item.qty,
        checkoutSessionId: session.id,
      })),
      undefined,
      this.config.PAYMENT_TTL_MINUTES * 60_000,
    );
    if (!result.ok) {
      throw result.error;
    }
    return this.buildView(session);
  }

  /** Воркер `ReservationSweeper`: истёкшие сессии закрываются, резервы снимаются. */
  async expireSessions(limit = 50): Promise<number> {
    const expired = await this.sessions.listExpiredOpen(new Date(), limit);
    for (const session of expired) {
      await this.expire(session);
    }
    return expired.length;
  }

  /** Текущая открытая сессия покупателя: без неё шаги оформления недоступны. */
  async currentSession(buyerUserId: string): Promise<CheckoutSessionRecord> {
    const session = await this.sessions.findOpenByBuyer(buyerUserId);
    if (!session) {
      throw DomainError.notFound('CHECKOUT_SESSION_NOT_FOUND', 'Сессия оформления не найдена');
    }
    return this.requireSession(session.id, buyerUserId);
  }

  /** Сессия покупателя: чужая — `404`, закрытая — `409`, просроченная — `409`. */
  async requireSession(sessionId: string, buyerUserId: string): Promise<CheckoutSessionRecord> {
    const session = await this.sessions.findById(sessionId);
    if (!session || session.buyerUserId !== buyerUserId) {
      throw DomainError.notFound('CHECKOUT_SESSION_NOT_FOUND', 'Сессия оформления не найдена');
    }
    if (session.status !== 'OPEN') {
      throw DomainError.conflict('CHECKOUT_SESSION_CLOSED', 'Сессия оформления закрыта', {
        status: session.status,
      });
    }
    if (session.expiresAt.getTime() <= Date.now()) {
      await this.expire(session);
      throw DomainError.conflict('CHECKOUT_SESSION_EXPIRED', 'Срок оформления истёк');
    }
    return session;
  }

  private async expire(session: CheckoutSessionRecord): Promise<void> {
    await this.catalog.releaseSessionReservations(session.id);
    await this.sessions.setStatus(session.id, 'EXPIRED');
  }

  private async buildView(session: CheckoutSessionRecord): Promise<CheckoutSessionView> {
    const cart = await this.carts.getCheckoutCart(session.buyerUserId);
    const variants = await this.catalog.getSellableVariants([
      ...new Set(cart.items.map((item) => item.variantId)),
    ]);
    const variantsById = new Map(variants.map((variant) => [variant.variantId, variant]));
    const shopIds = [...new Set(cart.items.map((item) => item.shopId))];
    const shops = await this.shops.getShopsByIds(shopIds);
    const shopsById = new Map(shops.map((shop) => [shop.id, shop]));
    const quotes = await this.quotesForCart(cart, shopsById, session.address?.region ?? null);
    const reservations = await this.catalog.listSessionReservations(session.id);
    const reservationsByVariant = new Map(
      reservations.map((reservation) => [reservation.variantId, reservation]),
    );

    const groupsByShop = new Map<string, CheckoutCartItem[]>();
    for (const item of cart.items) {
      const list = groupsByShop.get(item.shopId) ?? [];
      list.push(item);
      groupsByShop.set(item.shopId, list);
    }

    const blockers = new Set<string>();
    if (cart.items.length === 0) {
      blockers.add('CART_EMPTY');
    }
    if (!session.contactName || !session.contactPhone) {
      blockers.add('CONTACT_REQUIRED');
    }
    if (!session.consents.offer || !session.consents.privacy) {
      blockers.add('CONSENT_REQUIRED');
    }
    if (cart.items.some((item) => item.priceMinorAdded !== item.priceMinorSnapshot)) {
      blockers.add('PRICE_CHANGED');
    }

    const groups: CheckoutGroupView[] = [];
    let itemsTotalMinor = 0;
    let shippingTotalMinor = 0;

    for (const [shopId, items] of groupsByShop) {
      const shop = shopsById.get(shopId);
      const options = quotes.get(shopId) ?? [];
      const choice = session.shipping.find((entry) => entry.shopId === shopId);
      const selected =
        options.find((option) => option.methodId === choice?.methodId) ??
        options.find((option) => option.available) ??
        null;
      const deliveryAvailable = options.some((option) => option.available);
      const deliveryError = !deliveryAvailable
        ? 'DELIVERY_NOT_AVAILABLE'
        : selected && !selected.available
          ? 'DELIVERY_NOT_AVAILABLE'
          : null;
      if (deliveryError) {
        blockers.add('DELIVERY_NOT_AVAILABLE');
      } else if (!selected) {
        blockers.add('DELIVERY_REQUIRED');
      } else if (!selected.isPickup && !choice?.address) {
        blockers.add('DELIVERY_ADDRESS_REQUIRED');
      }

      const groupItems: CheckoutGroupItemView[] = [];
      let groupItemsTotal = 0;
      let leadTimeDays: number | null = null;
      const conflicts: { variantId: string; reason: string }[] = [];
      let reservationStatus: CheckoutReservationView['status'] = 'NONE';
      let reservationExpiresAt: Date | null = null;

      for (const item of items) {
        const variant = variantsById.get(item.variantId);
        const lineTotalMinor = item.priceMinorSnapshot * item.qty;
        groupItemsTotal += lineTotalMinor;
        const lead = variant ? (variant.leadTimeDays ?? variant.productLeadTimeDays) : null;
        if (lead !== null) {
          leadTimeDays = Math.max(leadTimeDays ?? 0, lead);
        }
        groupItems.push({
          itemId: item.id,
          productId: item.productId,
          variantId: item.variantId,
          title: item.titleSnapshot,
          variantTitle: item.variantTitleSnapshot,
          qty: item.qty,
          unitPriceMinor: item.priceMinorSnapshot,
          lineTotalMinor,
          coverUrl: item.coverUrlSnapshot,
          leadTimeDays: lead,
          isAvailable: variant !== undefined && variant.isActive && variant.isProductAvailable,
        });

        const reservation = reservationsByVariant.get(item.variantId);
        if (reservation) {
          if (reservation.status === 'ACTIVE') {
            reservationStatus = 'ACTIVE';
            reservationExpiresAt = earliest(reservationExpiresAt, reservation.expiresAt);
          } else if (reservationStatus !== 'ACTIVE') {
            reservationStatus = 'EXPIRED';
            conflicts.push({ variantId: item.variantId, reason: 'RESERVATION_EXPIRED' });
          }
        }
      }
      if (reservationStatus === 'EXPIRED') {
        blockers.add('RESERVATION_EXPIRED');
      }

      const shippingCostMinor = selected && selected.available ? selected.priceMinor : 0;
      const minOrderMinor = await this.minOrderFor(shopId);
      const minOrderShortfallMinor =
        minOrderMinor === null ? 0 : Math.max(0, minOrderMinor - groupItemsTotal);
      if (minOrderShortfallMinor > 0) {
        blockers.add('MIN_ORDER_NOT_REACHED');
      }

      itemsTotalMinor += groupItemsTotal;
      shippingTotalMinor += shippingCostMinor;
      groups.push({
        shopId,
        shopName: shop?.name ?? shopId,
        seller: sellerContacts(shop),
        items: groupItems,
        itemsTotalMinor: groupItemsTotal,
        deliveryOptions: options,
        selectedMethodId: selected?.methodId ?? null,
        deliveryAvailable,
        deliveryError,
        shippingCostMinor,
        minOrderMinor,
        minOrderShortfallMinor,
        leadTimeDays,
        reservation: {
          status: reservationStatus,
          expiresAt: reservationExpiresAt,
          conflicts,
        },
        totalMinor: groupItemsTotal + shippingCostMinor,
      });
    }

    const tax = await this.logistics.calculateTax(itemsTotalMinor + shippingTotalMinor);
    const totals: CheckoutTotals = {
      itemsMinor: itemsTotalMinor,
      shippingMinor: shippingTotalMinor,
      taxMinor: tax.taxMinor,
      totalMinor: itemsTotalMinor + shippingTotalMinor,
    };

    return {
      id: session.id,
      status: session.status,
      step: session.step,
      expiresAt: session.expiresAt,
      contact: {
        name: session.contactName,
        phone: session.contactPhone,
        notes: session.notes,
      },
      address: session.address,
      paymentMethod: session.paymentMethod,
      consents: session.consents,
      groups,
      totals,
      tax: { ...tax, note: taxNote(this.config.PAYMENT_LEGAL_MODEL) },
      blockers: [...blockers],
      canSubmit: blockers.size === 0,
    };
  }

  /** Расчёт методов доставки по корзине: используется и в `POST /api/checkout`. */
  async quotesForCart(
    cart: CheckoutCart,
    shopsById: ReadonlyMap<string, Shop>,
    region: string | null,
  ): Promise<Map<string, ShippingQuote[]>> {
    const inputs = new Map<string, ShippingQuoteInput>();
    const fallback = new Map<string, { shippingPriceMinor: number; pickupAvailable: boolean }>();
    for (const item of cart.items) {
      const current = inputs.get(item.shopId);
      const lineTotal = item.priceMinorSnapshot * item.qty;
      inputs.set(item.shopId, {
        itemsTotalMinor: (current?.itemsTotalMinor ?? 0) + lineTotal,
        itemCount: (current?.itemCount ?? 0) + item.qty,
        weightKg: (current?.weightKg ?? 0) + STUB_ITEM_WEIGHT_KG * item.qty,
        region,
      });
      const shop = shopsById.get(item.shopId);
      if (shop) {
        fallback.set(item.shopId, {
          shippingPriceMinor: shop.shippingPriceMinor,
          pickupAvailable: shop.pickupAvailable,
        });
      }
    }
    return this.logistics.quoteForShops(inputs, fallback);
  }

  private async minOrderFor(shopId: string): Promise<number | null> {
    const profile = await this.logistics.getProfile(shopId);
    return profile?.minOrderMinor ?? null;
  }
}

function sellerContacts(shop: Shop | undefined): SellerContacts {
  return {
    name: shop?.name ?? '',
    phone: shop?.contactPhone ?? null,
    city: shop?.city ?? null,
    address: shop?.pickupAddress ?? null,
  };
}

/** Пометка о налогах (`D-01`): та же логика, что в карточке товара (`PDP-04`). */
function taxNote(model: 'brand' | 'operator'): string {
  return model === 'operator' ? 'НДС рассчитывается при оформлении' : 'НДС включён в цену';
}

/** Ближайший срок резерва по группе: показываем самый ранний. */
function earliest(left: Date | null, right: Date): Date {
  return left === null || right.getTime() < left.getTime() ? right : left;
}





import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../../../shared/kernel/config/index.js';
import { DomainError } from '../../../shared/kernel/errors/domain-error.js';
import { splitOrderAmounts } from '../../../shared/kernel/money.js';
import { DAY_MS } from '../../../shared/kernel/schedule/vacation.js';
import { UnitOfWork } from '../../../shared/kernel/persistence/unit-of-work.js';
import {
  CartService,
  type CartOwner,
  type CheckoutCart,
  type CheckoutCartItem,
} from '../../cart/index.js';
import { CatalogService, type SellableVariant } from '../../catalog/index.js';
import { IdempotencyService, PlatformSettingsService } from '../../platform/index.js';
import { RecommendationService } from '../../search/index.js';
import {
  ShopsService,
  assertShopAcceptsOrders,
  isShopStorefrontVisible,
  shopExtraLeadDays,
  type Shop,
} from '../../shops/index.js';
import type { CheckoutSessionRecord } from '../domain/checkout-session.entity.js';
import type { CreateOrderData, CreateOrderItemData, SellerContacts } from '../domain/order.entity.js';
import { OrderRepository } from '../domain/order.repository.js';
import {
  PaymentProvider,
  type PaymentCaptureMode,
  type PaymentInitResult,
  type PaymentInitStatus,
} from '../domain/ports/payment-provider.port.js';
import { CheckoutSessionService } from './checkout-session.service.js';
import { GuestOrderService } from './guest-order.service.js';
import type { CheckoutBody } from './dto/checkout.dto.js';

/**
 * Кто оформляет заказ (этап 6.5, `CRT-06`): вошедший покупатель или гость.
 * У гостя `userId = null`, корзина — по cookie `guest_cart`, email обязателен.
 */
export interface CheckoutActor {
  readonly userId: string | null;
  readonly email: string;
  readonly cartOwner: CartOwner | null;
}

export interface CheckoutOrderView {
  readonly id: string;
  readonly number: string;
  readonly shopId: string;
  readonly shopName: string;
  readonly status: 'PENDING_PAYMENT' | 'PAID';
  readonly isPickup: boolean;
  readonly itemsTotalMinor: number;
  readonly shippingCostMinor: number;
  readonly totalMinor: number;
  readonly platformFeeMinor: number;
  readonly sellerPayoutMinor: number;
  readonly paymentStatus: PaymentInitStatus;
  readonly confirmationUrl: string | null;
}

export interface CheckoutResponse {
  readonly checkoutId: string;
  readonly status: 'COMPLETED';
  readonly totalMinor: number;
  readonly orders: readonly CheckoutOrderView[];
}

interface DeliveryChoice {
  readonly method: 'pickup' | 'shipping';
  readonly address: string | null;
  /** Метод из профиля доставки бренда (этап 6.2); `null` — старая цена бренда. */
  readonly methodId: string | null;
  readonly methodName: string | null;
  readonly priceMinor: number | null;
}

interface PreparedItem {
  readonly item: CheckoutCartItem;
  readonly variant: SellableVariant;
  readonly lineTotalMinor: number;
}

interface PreparedShop {
  readonly shop: Shop;
  readonly delivery: DeliveryChoice;
  readonly items: readonly PreparedItem[];
  readonly itemsTotalMinor: number;
  readonly shippingCostMinor: number;
  readonly commissionRateBps: number;
  readonly amounts: ReturnType<typeof splitOrderAmounts>;
}

interface CheckoutRun {
  readonly checkoutId: string;
  readonly expiresAt: Date;
  readonly orders: readonly CreateOrderData[];
  readonly productIds: readonly string[];
}

/** Checkout: проверка каталога, заказы и резерв в одной транзакции. */
@Injectable()
export class CheckoutService {
  constructor(
    private readonly orders: OrderRepository,
    private readonly carts: CartService,
    private readonly catalog: CatalogService,
    private readonly shops: ShopsService,
    private readonly platform: PlatformSettingsService,
    private readonly idempotency: IdempotencyService,
    private readonly paymentProvider: PaymentProvider,
    private readonly recommendations: RecommendationService,
    private readonly sessions: CheckoutSessionService,
    private readonly guestOrders: GuestOrderService,
    private readonly uow: UnitOfWork,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async checkout(
    actor: CheckoutActor,
    idempotencyKey: string | undefined,
    body: CheckoutBody,
  ): Promise<CheckoutResponse> {
    const key = requireIdempotencyKey(idempotencyKey);
    const requestHash = this.idempotency.hash({ buyerUserId: actor.userId, body });

    // Сначала ключ, потом корзина: повтор после очистки корзины должен вернуть
    // сохранённый ответ, а не `CART_EMPTY` (MVP §8.2).
    const began = await this.idempotency.begin('checkout', key, requestHash);
    if (began.state === 'replay') {
      if (began.record.statusCode >= 400) {
        throw replayFailure(began.record.response);
      }
      return began.record.response as CheckoutResponse;
    }
    if (began.state === 'in_progress') {
      throw DomainError.conflict(
        'IDEMPOTENCY_IN_PROGRESS',
        'Checkout с этим Idempotency-Key уже выполняется',
      );
    }

    let prepared: PreparedShop[];
    let cartCurrency = 'RUB';
    let session: CheckoutSessionRecord | null = null;
    try {
      // Гостевой checkout (этап 6.5, `CRT-06`): сессия оформления требует входа.
      session =
        body.sessionId && actor.userId
          ? await this.sessions.requireSession(body.sessionId, actor.userId)
          : null;
      if (session) {
        // Обязательные согласия (`CRT-15`) и контакт проверяются до создания заказов.
        if (!session.consents.offer || !session.consents.privacy) {
          throw DomainError.validation(
            'CONSENT_REQUIRED',
            'Нужны согласия с офертой и обработкой персональных данных',
          );
        }
        if (!session.contactName || !session.contactPhone) {
          throw DomainError.validation('CONTACT_REQUIRED', 'Укажите имя и телефон');
        }
      }
      const cart = await this.carts.getCheckoutCartForOwner(actor.cartOwner);
      if (cart.items.length === 0) {
        throw new DomainError('CART_EMPTY', 'Корзина пуста');
      }
      // Корзина до оплаты не очищается: пока заказ ждёт оплаты, повторный checkout
      // не должен создавать второй заказ на те же варианты. Существующий `catch`
      // ниже сам снимает ключ идемпотентности, поэтому после отмены/оплаты повтор пройдёт.
      const pending = actor.userId
        ? await this.orders.findPendingByBuyerAndVariants(
            actor.userId,
            [...new Set(cart.items.map((item) => item.variantId))],
          )
        : null;
      if (pending) {
        throw DomainError.conflict('UNPAID_ORDER_EXISTS', 'У вас уже есть неоплаченный заказ', {
          orderId: pending.orderId,
          number: pending.number,
        });
      }
      cartCurrency = cart.currency;
      prepared = await this.prepare(cart, body, actor, session);
    } catch (error) {
      await this.idempotency.abort(began.recordId);
      throw error;
    }
    const checkoutTotal = prepared.reduce((sum, shop) => sum + shop.amounts.totalMinor, 0);

    let run: CheckoutRun;
    try {
      run = await this.createCheckoutInTransaction(
        began.recordId,
        actor,
        prepared,
        cartCurrency,
        body,
        checkoutTotal,
        session,
      );
    } catch (error) {
      await this.idempotency.abort(began.recordId);
      throw error;
    }

    // Проекция поиска обновляется после commit, вне транзакции `orders`.
    await this.catalog.refreshSearch(run.productIds).catch(() => undefined);
    if (session) {
      await this.sessions.complete(session.id);
    }

    const paidVariantIds = new Set<string>();
    const views: CheckoutOrderView[] = [];
    try {
      for (const order of run.orders) {
        const payment = await this.paymentProvider.createIntent({
          orderId: order.id,
          amountMinor: order.totalMinor,
          platformFeeMinor: order.platformFeeMinor,
          sellerPayoutMinor: order.sellerPayoutMinor,
          expiresAt: run.expiresAt,
          captureMode: captureModeFor(prepared, order.shopId),
        });
        const shop = prepared.find((entry) => entry.shop.id === order.shopId)?.shop;
        const status = payment.status === 'SUCCEEDED' ? 'PAID' : 'PENDING_PAYMENT';

        if (payment.status === 'SUCCEEDED') {
          await this.markPaid(order, actor.userId);
          for (const item of order.items) {
            paidVariantIds.add(item.variantId);
          }
        }

        views.push(toCheckoutView(order, shop, payment, status));
      }

      if (paidVariantIds.size > 0) {
        const currentCart = await this.carts.getCheckoutCartForOwner(actor.cartOwner);
        await this.carts.removeItemsForOwner(
          actor.cartOwner,
          currentCart.items
            .filter((item) => paidVariantIds.has(item.variantId))
            .map((item) => item.id),
        );
      }
    } catch (error) {
      // Заказы и резервы уже созданы. Не оставляем ключ в `IN_PROGRESS` навсегда:
      // сохраняем ошибку, чтобы повтор с тем же ключом не создал второй checkout.
      await this.idempotency.complete(began.recordId, 500, {
        code: 'CHECKOUT_PAYMENT_FAILED',
        message: describe(error),
      });
      throw error;
    }

    const response: CheckoutResponse = {
      checkoutId: run.checkoutId,
      status: 'COMPLETED',
      totalMinor: checkoutTotal,
      orders: views,
    };
    // Гостю (этап 6.5, `ORD-05`) ссылка на трекинг уходит письмом сразу после заказа.
    const firstOrder = run.orders[0];
    if (!actor.userId && firstOrder) {
      await this.guestOrders
        .issueAccess(run.checkoutId, actor.email, firstOrder.number)
        .catch(() => undefined);
    }
    await this.idempotency.complete(began.recordId, 201, response);
    return response;
  }

  private createCheckoutInTransaction(
    idempotencyRecordId: string,
    actor: CheckoutActor,
    prepared: readonly PreparedShop[],
    currency: string,
    body: CheckoutBody,
    checkoutTotal: number,
    session: CheckoutSessionRecord | null,
  ) {
    return this.uow.run(async (tx) => {
      const checkoutId = randomUUID();
      const expiresAt = new Date(Date.now() + this.config.PAYMENT_TTL_MINUTES * 60_000);
      const orderDrafts: CreateOrderData[] = [];
      const now = new Date();
      const contactName = session?.contactName ?? body.contactName ?? '';
      const contactPhone = session?.contactPhone ?? body.contactPhone ?? '';
      const notes = session?.notes ?? body.notes ?? null;

      for (const shop of prepared) {
        const orderId = randomUUID();
        orderDrafts.push({
          id: orderId,
          number: await this.orders.nextNumber(tx),
          shopId: shop.shop.id,
          status: 'PENDING_PAYMENT',
          currency,
          itemsTotalMinor: shop.itemsTotalMinor,
          shippingCostMinor: shop.shippingCostMinor,
          totalMinor: shop.amounts.totalMinor,
          commissionRateBps: shop.commissionRateBps,
          platformFeeMinor: shop.amounts.platformFeeMinor,
          sellerPayoutMinor: shop.amounts.sellerPayoutMinor,
          shippingMethodId: shop.delivery.methodId,
          shippingMethodName:
            shop.delivery.methodName ??
            (shop.delivery.method === 'pickup' ? 'Самовывоз' : 'Доставка'),
          isPickupSnapshot: shop.delivery.method === 'pickup',
          shippingAddress:
            shop.delivery.method === 'shipping' ? { line: shop.delivery.address } : null,
          shippingNotes: notes,
          buyerContacts: { name: contactName, phone: contactPhone },
          sellerContacts: sellerContacts(shop.shop),
          items: shop.items.map((entry) => toOrderItem(orderId, entry, shop.shop, now)),
        });
      }

      await this.orders.createCheckout(
        {
          id: checkoutId,
          buyerUserId: actor.userId,
          buyerEmail: actor.email,
          idempotencyRecordId,
          totalMinor: checkoutTotal,
          expiresAt,
          orders: orderDrafts,
        },
        tx,
      );

      // Резерв сессии (этап 6.3) передаётся заказам в той же транзакции: сначала
      // снимаем бронь сессии, затем бронируем позиции под конкретные заказы.
      if (session) {
        await this.catalog.releaseSessionReservations(session.id, tx);
      }

      const reservation = await this.catalog.reserve(
        orderDrafts.flatMap((order) =>
          order.items.map((item) => ({
            variantId: item.variantId,
            orderId: order.id,
            orderItemId: item.id,
            qty: item.qty,
          })),
        ),
        tx,
        this.config.PAYMENT_TTL_MINUTES * 60_000,
      );
      if (!reservation.ok) {
        throw reservation.error;
      }

      await this.orders.completeCheckout(checkoutId, tx);
      return {
        checkoutId,
        expiresAt,
        orders: orderDrafts,
        productIds: reservation.value,
      };
    });
  }

  private async prepare(
    cart: CheckoutCart,
    body: CheckoutBody,
    actor: CheckoutActor,
    session: CheckoutSessionRecord | null,
  ): Promise<PreparedShop[]> {
    const variants = await this.catalog.getSellableVariants([
      ...new Set(cart.items.map((item) => item.variantId)),
    ]);
    const variantsById = new Map(variants.map((variant) => [variant.variantId, variant]));

    const shops = await this.shops.getShopsByIds([
      ...new Set(cart.items.map((item) => item.shopId)),
    ]);
    const shopsById = new Map(shops.map((shop) => [shop.id, shop]));

    const deliveryByShop = new Map<string, DeliveryChoice>();
    if (session) {
      // Доставка из сессии (этап 6.2): метод и цена берутся из профиля бренда.
      const quotes = await this.sessions.quotesForCart(
        cart,
        shopsById,
        session.address?.region ?? null,
      );
      for (const choice of session.shipping) {
        const quote = quotes.get(choice.shopId)?.find((item) => item.methodId === choice.methodId);
        if (!quote || !quote.available) {
          throw DomainError.validation(
            'DELIVERY_NOT_AVAILABLE',
            'Доставка по этому адресу недоступна',
            { shopId: choice.shopId, methodId: choice.methodId },
          );
        }
        deliveryByShop.set(choice.shopId, {
          method: quote.isPickup ? 'pickup' : 'shipping',
          address: choice.address,
          methodId: quote.methodId,
          methodName: quote.name,
          priceMinor: quote.priceMinor,
        });
      }
    } else {
      for (const choice of body.delivery ?? []) {
        if (deliveryByShop.has(choice.shopId)) {
          throw DomainError.validation('DUPLICATE_DELIVERY', 'Способ получения указан дважды', {
            shopId: choice.shopId,
          });
        }
        deliveryByShop.set(choice.shopId, {
          method: choice.method,
          address: choice.address ?? null,
          methodId: null,
          methodName: null,
          priceMinor: null,
        });
      }
    }

    const groups = new Map<string, CheckoutCartItem[]>();
    for (const item of cart.items) {
      const list = groups.get(item.shopId) ?? [];
      list.push(item);
      groups.set(item.shopId, list);
    }

    for (const shopId of deliveryByShop.keys()) {
      if (!groups.has(shopId)) {
        throw DomainError.validation('DELIVERY_SHOP_MISMATCH', 'Бренд не из корзины', {
          shopId,
        });
      }
    }

    const commissionRateBps = await this.platform.getNumber(
      'commission_rate_bps',
      this.config.COMMISSION_RATE_BPS,
    );
    const priceChanges: { variantId: string; expected: number; actual: number }[] = [];
    const prepared: PreparedShop[] = [];
    const now = new Date();

    for (const [shopId, items] of groups) {
      const shop = shopsById.get(shopId);
      if (!shop || !isShopStorefrontVisible(shop)) {
        throw DomainError.precondition('SHOP_NOT_ACTIVE', 'Бренд недоступен', { shopId });
      }
      // Отпуск `HIDE_BUY` — `409 SHOP_ON_VACATION`, запрос закрытия — `409 SHOP_CLOSING`.
      assertShopAcceptsOrders(shop, now);
      if (actor.userId && shop.ownerUserId === actor.userId) {
        throw DomainError.forbidden('OWN_SHOP_CHECKOUT', 'Нельзя купить у своего бренда');
      }

      const delivery = deliveryByShop.get(shopId);
      if (!delivery) {
        throw DomainError.validation('DELIVERY_REQUIRED', 'Укажите способ получения', {
          shopId,
        });
      }
      if (delivery.method === 'pickup' && !shop.pickupAvailable) {
        throw DomainError.validation('PICKUP_UNAVAILABLE', 'Самовывоз недоступен', { shopId });
      }
      if (delivery.method === 'shipping' && !delivery.address) {
        throw DomainError.validation(
          'DELIVERY_ADDRESS_REQUIRED',
          'Для доставки нужен адрес',
          { shopId },
        );
      }

      const preparedItems: PreparedItem[] = [];
      let itemsTotalMinor = 0;
      for (const item of items) {
        const variant = variantsById.get(item.variantId);
        // Единственный экземпляр продаётся по одной штуке (этап 2.1).
        if (variant && variant.availabilityMode === 'ONE_OF_A_KIND' && item.qty > 1) {
          throw DomainError.validation(
            'INVALID_QTY',
            'Единственный экземпляр: можно купить только 1 шт.',
            { variantId: item.variantId, maxQty: 1 },
          );
        }
        if (
          !variant ||
          !variant.isActive ||
          !variant.isProductAvailable ||
          variant.shopId !== shopId ||
          item.qty < 1 ||
          item.qty > 10 ||
          (variant.availableQty !== null && variant.availableQty < item.qty)
        ) {
          throw DomainError.conflict('CART_ITEM_UNAVAILABLE', 'Товар недоступен', {
            variantId: item.variantId,
          });
        }
        // Цена изменилась после добавления и не подтверждена в корзине (`E-04`, этап 6.1).
        if (item.priceMinorAdded !== item.priceMinorSnapshot) {
          priceChanges.push({
            variantId: item.variantId,
            expected: item.priceMinorAdded,
            actual: variant.priceMinor,
          });
          continue;
        }
        if (variant.priceMinor !== item.priceMinorSnapshot) {
          priceChanges.push({
            variantId: item.variantId,
            expected: item.priceMinorSnapshot,
            actual: variant.priceMinor,
          });
          continue;
        }

        const lineTotalMinor = variant.priceMinor * item.qty;
        itemsTotalMinor += lineTotalMinor;
        preparedItems.push({ item, variant, lineTotalMinor });
      }

      if (priceChanges.length > 0) {
        throw DomainError.conflict('PRICE_CHANGED', 'Цена изменилась', {
          items: priceChanges,
        });
      }

      const shippingCostMinor =
        delivery.method === 'pickup' ? 0 : (delivery.priceMinor ?? shop.shippingPriceMinor);
      prepared.push({
        shop,
        delivery,
        items: preparedItems,
        itemsTotalMinor,
        shippingCostMinor,
        commissionRateBps,
        amounts: splitOrderAmounts(itemsTotalMinor, shippingCostMinor, commissionRateBps),
      });
    }

    return prepared;
  }

  private async markPaid(order: CreateOrderData, buyerUserId: string | null): Promise<void> {
    let transitioned = false;
    let committedProductIds: readonly string[] = [];
    await this.uow.run(async (tx) => {
      transitioned = await this.orders.transition(
        {
          orderId: order.id,
          fromStatus: 'PENDING_PAYMENT',
          toStatus: 'PAID',
          actorType: 'SYSTEM',
          actorId: null,
          reason: 'payment succeeded',
          data: {
            paidAt: new Date(),
            sellerContacts: order.sellerContacts,
          },
        },
        tx,
      );
      if (transitioned) {
        committedProductIds = await this.catalog.commit(order.id, tx);
      }
    });

    if (transitioned) {
      await this.catalog.refreshSearch(committedProductIds).catch(() => undefined);
      // Гость (этап 6.5): сигналы рекомендаций пишутся только вошедшему покупателю.
      if (buyerUserId) {
        const productIds = order.items.map((item) => item.productId);
        await this.recommendations.recordInteractions(buyerUserId, productIds, 'ORDER');
        await this.recommendations.markOrdered(buyerUserId, productIds);
      }
    }
  }
}

/**
 * Момент списания по заказу (`D-08`, этап 6.4): `MADE_TO_ORDER` и `PREORDER`
 * списываются сразу (списание + hold), остальные — при принятии брендом.
 */
function captureModeFor(
  prepared: readonly PreparedShop[],
  shopId: string,
): PaymentCaptureMode {
  const shop = prepared.find((entry) => entry.shop.id === shopId);
  if (!shop || shop.items.length === 0) {
    return 'on_accept';
  }
  const immediate = shop.items.every(
    (entry) =>
      entry.variant.availabilityMode === 'MADE_TO_ORDER' ||
      entry.variant.availabilityMode === 'PREORDER',
  );
  return immediate ? 'immediate' : 'on_accept';
}

function requireIdempotencyKey(value: string | undefined): string {
  const key = value?.trim();
  if (!key) {
    throw DomainError.validation(
      'IDEMPOTENCY_KEY_REQUIRED',
      'Заголовок Idempotency-Key обязателен',
    );
  }
  return key;
}

/** Повтор уже упавшего checkout не должен притворяться успешным. */
function replayFailure(response: unknown): DomainError {
  const payload = typeof response === 'object' && response !== null ? response : {};
  const code =
    'code' in payload && typeof payload.code === 'string'
      ? payload.code
      : 'CHECKOUT_PAYMENT_FAILED';
  const message =
    'message' in payload && typeof payload.message === 'string'
      ? payload.message
      : 'Checkout завершился ошибкой, повторите с новым Idempotency-Key';
  return new DomainError(code, message, undefined, 500);
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function sellerContacts(shop: Shop): SellerContacts {
  return {
    name: shop.name,
    phone: shop.contactPhone,
    city: shop.city,
    address: shop.pickupAddress,
  };
}

function toOrderItem(
  orderId: string,
  entry: PreparedItem,
  shop: Shop,
  now: Date,
): CreateOrderItemData {
  const { item, variant, lineTotalMinor } = entry;
  const baseLeadDays = variant.leadTimeDays ?? variant.productLeadTimeDays ?? 0;
  // Отпуск бренда `EXTEND_LEAD_TIME` удлиняет срок изготовления позиции (этап 3.6).
  const vacationDays = shopExtraLeadDays(
    shop,
    new Date(now.getTime() + baseLeadDays * DAY_MS),
    now,
  );
  return {
    id: randomUUID(),
    productId: item.productId,
    variantId: item.variantId,
    titleSnapshot: item.titleSnapshot,
    variantTitleSnapshot: item.variantTitleSnapshot,
    variantAttributes: variant.attributes,
    skuSnapshot: null,
    coverUrlSnapshot: item.coverUrlSnapshot,
    unitPriceMinor: variant.priceMinor,
    qty: item.qty,
    lineTotalMinor,
    leadTimeDays: baseLeadDays + vacationDays,
  };
}

function toCheckoutView(
  order: CreateOrderData,
  shop: Shop | undefined,
  payment: PaymentInitResult,
  status: 'PENDING_PAYMENT' | 'PAID',
): CheckoutOrderView {
  return {
    id: order.id,
    number: order.number,
    shopId: order.shopId,
    shopName: shop?.name ?? order.shopId,
    status,
    isPickup: order.isPickupSnapshot,
    itemsTotalMinor: order.itemsTotalMinor,
    shippingCostMinor: order.shippingCostMinor,
    totalMinor: order.totalMinor,
    platformFeeMinor: order.platformFeeMinor,
    sellerPayoutMinor: order.sellerPayoutMinor,
    paymentStatus: payment.status,
    confirmationUrl: payment.confirmationUrl,
  };
}
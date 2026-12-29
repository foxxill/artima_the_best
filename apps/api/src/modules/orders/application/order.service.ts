import { Inject, Injectable } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../../../shared/kernel/config/index.js';
import { DomainError, isDomainError } from '../../../shared/kernel/errors/domain-error.js';
import { UnitOfWork } from '../../../shared/kernel/persistence/unit-of-work.js';
import { CartService } from '../../cart/index.js';
import { CatalogService } from '../../catalog/index.js';
import { IdempotencyService } from '../../platform/index.js';
import { RecommendationService } from '../../search/index.js';
import { ShopsService, type Shop } from '../../shops/index.js';
import type { OrderDetails } from '../domain/order.entity.js';
import {
  OrderRepository,
  type BuyerOrderEvent,
  type CompletedPurchase,
  type ShopOrderEvent,
} from '../domain/order.repository.js';
import { PaymentProvider } from '../domain/ports/payment-provider.port.js';
import type { CancelBody, PayBody, ShipBody } from './dto/checkout.dto.js';

export interface PayResponse {
  readonly orderId: string;
  readonly status: 'PAID' | 'CANCELLED';
  readonly paymentStatus: 'SUCCEEDED' | 'FAILED';
}

/** Сколько событий заказа отдаётся портам ленты уведомлений (этап 4 «Кабинеты v1»). */
const NOTIFICATION_EVENT_LIMIT = 100;

/** Действия над заказом: чтение, оплата вручную, отмена, отправка, получение. */
@Injectable()
export class OrderService {
  constructor(
    private readonly orders: OrderRepository,
    private readonly carts: CartService,
    private readonly catalog: CatalogService,
    private readonly shops: ShopsService,
    private readonly idempotency: IdempotencyService,
    private readonly paymentProvider: PaymentProvider,
    private readonly recommendations: RecommendationService,
    private readonly uow: UnitOfWork,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  listMy(buyerUserId: string): Promise<OrderDetails[]> {
    return this.orders.listByBuyer(buyerUserId);
  }

  /** Последняя полученная покупка товара — условие для отзыва (этап 9 «Демо v1»). */
  findCompletedPurchase(
    buyerUserId: string,
    productId: string,
  ): Promise<CompletedPurchase | null> {
    return this.orders.findCompletedPurchase(buyerUserId, productId);
  }

  async listMyShop(ownerUserId: string): Promise<OrderDetails[]> {
    const shop = await this.shops.getMyShop(ownerUserId);
    return this.orders.listByShop(shop.id);
  }

  /**
   * События статусов заказов покупателя за окно (лента уведомлений, этап 4 «Кабинеты v1»):
   * только действия бренда и системы — собственный checkout новостью не считается.
   */
  listBuyerOrderEvents(
    buyerUserId: string,
    since: Date,
    limit: number = NOTIFICATION_EVENT_LIMIT,
  ): Promise<BuyerOrderEvent[]> {
    return this.orders.listBuyerHistorySince(buyerUserId, since, limit);
  }

  /**
   * Оплаты заказов мастерской за окно. Без мастерской событий нет: кабинет бренда
   * недоступен, а лента покупателя из-за этого падать не должна.
   */
  async listShopOrderEvents(
    ownerUserId: string,
    since: Date,
    limit: number = NOTIFICATION_EVENT_LIMIT,
  ): Promise<ShopOrderEvent[]> {
    const shop = await this.tryMyShop(ownerUserId);
    if (!shop) {
      return [];
    }
    return this.orders.listShopPaymentsSince(shop.id, since, limit);
  }

  async getForBuyer(buyerUserId: string, orderId: string): Promise<OrderDetails> {
    const order = await this.orders.findById(orderId);
    if (!order || order.buyerUserId !== buyerUserId) {
      throw DomainError.notFound('ORDER_NOT_FOUND', 'Заказ не найден');
    }
    return order;
  }

  async getForSeller(ownerUserId: string, orderId: string): Promise<OrderDetails> {
    const shop = await this.shops.getMyShop(ownerUserId);
    const order = await this.orders.findById(orderId);
    if (!order || order.shopId !== shop.id) {
      throw DomainError.notFound('ORDER_NOT_FOUND', 'Заказ не найден');
    }
    return order;
  }

  /** Один заказ виден покупателю и владельцу мастерской; остальным — `404`. */
  async getForUser(userId: string, orderId: string): Promise<OrderDetails> {
    const order = await this.orders.findById(orderId);
    if (!order) {
      throw DomainError.notFound('ORDER_NOT_FOUND', 'Заказ не найден');
    }
    if (order.buyerUserId === userId) {
      return order;
    }
    const shop = await this.tryMyShop(userId);
    if (shop && order.shopId === shop.id) {
      return order;
    }
    throw DomainError.notFound('ORDER_NOT_FOUND', 'Заказ не найден');
  }

  async pay(
    buyerUserId: string,
    orderId: string,
    idempotencyKey: string | undefined,
    body: PayBody,
  ): Promise<PayResponse> {
    const key = requireIdempotencyKey(idempotencyKey);
    if (this.paymentProvider.mode !== 'manual') {
      throw DomainError.conflict(
        'PAYMENT_NOT_REQUIRED',
        'Оплата в auto-режиме подтверждается автоматически',
      );
    }

    const requestHash = this.idempotency.hash({ buyerUserId, orderId, action: body.action });
    const began = await this.idempotency.begin('pay', key, requestHash);
    if (began.state === 'replay') {
      return began.record.response as PayResponse;
    }
    if (began.state === 'in_progress') {
      throw DomainError.conflict(
        'IDEMPOTENCY_IN_PROGRESS',
        'Оплата с этим Idempotency-Key уже выполняется',
      );
    }

    let order: OrderDetails;
    try {
      order = await this.getForBuyer(buyerUserId, orderId);
      if (order.status !== 'PENDING_PAYMENT') {
        throw DomainError.precondition(
          'INVALID_STATUS_TRANSITION',
          'Оплатить можно только заказ, ожидающий оплаты',
        );
      }
    } catch (error) {
      if (began.state === 'new') {
        await this.idempotency.abort(began.recordId);
      }
      throw error;
    }

    try {
      const confirmation = await this.paymentProvider.confirmPayment(orderId, body.action);
      if (confirmation.status === 'SUCCEEDED') {
        await this.confirmPaidByPayment(orderId, buyerUserId);
        await this.removePaidItems(buyerUserId, order);
      } else {
        await this.failByPayment(orderId, 'Оплата отклонена');
      }

      const response: PayResponse = {
        orderId,
        status: confirmation.status === 'SUCCEEDED' ? 'PAID' : 'CANCELLED',
        paymentStatus: confirmation.status,
      };
      if (began.state === 'new') {
        await this.idempotency.complete(began.recordId, 200, response);
      }
      return response;
    } catch (error) {
      // Подтверждение платежа могло уже произойти; повтор с тем же ключом
      // должен быть возможен, а не упираться в `IDEMPOTENCY_IN_PROGRESS`.
      if (began.state === 'new') {
        await this.idempotency.abort(began.recordId);
      }
      throw error;
    }
  }

  /**
   * Покупатель отменяет неоплаченный заказ, продавец — оплаченный.
   * Оплаченный заказ возвращает остаток; деньги в MVP не возвращаются.
   */
  async cancel(userId: string, orderId: string, body: CancelBody): Promise<OrderDetails> {
    const order = await this.orders.findById(orderId);
    if (!order) {
      throw DomainError.notFound('ORDER_NOT_FOUND', 'Заказ не найден');
    }

    if (order.buyerUserId === userId) {
      if (order.status !== 'PENDING_PAYMENT') {
        throw DomainError.precondition(
          'INVALID_STATUS_TRANSITION',
          'Покупатель может отменить только неоплаченный заказ',
        );
      }
      const cancelled = await this.cancelPending(
        orderId,
        'BUYER',
        userId,
        body.reason ?? 'Отменено покупателем',
      );
      if (!cancelled) {
        throw DomainError.precondition(
          'INVALID_STATUS_TRANSITION',
          'Статус заказа уже изменился',
        );
      }
      await this.paymentProvider.cancel(orderId);
      return this.getForBuyer(userId, orderId);
    }

    const shop = await this.tryMyShop(userId);
    if (!shop || order.shopId !== shop.id) {
      throw DomainError.notFound('ORDER_NOT_FOUND', 'Заказ не найден');
    }
    if (order.status !== 'PAID') {
      throw DomainError.precondition(
        'INVALID_STATUS_TRANSITION',
        'Продавец может отменить только оплаченный заказ',
      );
    }

    let restockedProductIds: readonly string[] = [];
    const cancelled = await this.uow.run(async (tx) => {
      const transitioned = await this.orders.transition(
        {
          orderId,
          fromStatus: 'PAID',
          toStatus: 'CANCELLED',
          actorType: 'SELLER',
          actorId: userId,
          reason: body.reason ?? 'Отменено продавцом',
          data: { cancelledAt: new Date(), cancelReason: body.reason ?? 'Отменено продавцом' },
        },
        tx,
      );
      if (transitioned) {
        restockedProductIds = await this.catalog.restock(orderId, tx);
      }
      return transitioned;
    });
    if (!cancelled) {
      throw DomainError.precondition(
        'INVALID_STATUS_TRANSITION',
        'Статус заказа уже изменился',
      );
    }
    await this.catalog.refreshSearch(restockedProductIds).catch(() => undefined);
    await this.paymentProvider.refund(orderId);
    return this.getForSeller(userId, orderId);
  }

  async ship(ownerUserId: string, orderId: string, body: ShipBody): Promise<OrderDetails> {
    const order = await this.getForSeller(ownerUserId, orderId);
    if (order.status !== 'PAID') {
      throw DomainError.precondition(
        'INVALID_STATUS_TRANSITION',
        'Отправить можно только оплаченный заказ',
      );
    }
    if (!order.isPickupSnapshot && !body.trackingNumber) {
      throw DomainError.validation('TRACKING_REQUIRED', 'Для доставки нужен трек-номер');
    }

    const shipped = await this.uow.run(async (tx) =>
      this.orders.transition(
        {
          orderId,
          fromStatus: 'PAID',
          toStatus: 'SHIPPED',
          actorType: 'SELLER',
          actorId: ownerUserId,
          reason: 'Отправлено',
          data: {
            shippedAt: new Date(),
            carrierName: body.carrierName ?? null,
            trackingNumber: body.trackingNumber ?? null,
          },
        },
        tx,
      ),
    );
    if (!shipped) {
      throw DomainError.precondition('INVALID_STATUS_TRANSITION', 'Статус заказа уже изменился');
    }
    return this.getForSeller(ownerUserId, orderId);
  }

  async complete(buyerUserId: string, orderId: string): Promise<OrderDetails> {
    const order = await this.getForBuyer(buyerUserId, orderId);
    if (order.status !== 'SHIPPED') {
      throw DomainError.precondition(
        'INVALID_STATUS_TRANSITION',
        'Подтвердить получение можно только после отправки',
      );
    }

    const completed = await this.uow.run(async (tx) =>
      this.orders.transition(
        {
          orderId,
          fromStatus: 'SHIPPED',
          toStatus: 'COMPLETED',
          actorType: 'BUYER',
          actorId: buyerUserId,
          reason: 'Получено',
          data: { completedAt: new Date() },
        },
        tx,
      ),
    );
    if (!completed) {
      throw DomainError.precondition('INVALID_STATUS_TRANSITION', 'Статус заказа уже изменился');
    }
    return this.getForBuyer(buyerUserId, orderId);
  }

  /** Цикл таймера: просроченные `PENDING_PAYMENT` отменяются идемпотентно. */
  async expirePending(): Promise<number> {
    const before = new Date(Date.now() - this.config.PAYMENT_TTL_MINUTES * 60_000);
    const expired = await this.orders.listExpiredPending(before);
    let cancelled = 0;
    for (const order of expired) {
      const transitioned = await this.cancelPending(
        order.id,
        'SYSTEM',
        null,
        'Истекло время оплаты',
      );
      if (!transitioned) {
        continue;
      }
      cancelled += 1;
      await this.paymentProvider.cancel(order.id);
    }
    return cancelled;
  }

  /**
   * Оплата подтверждена (вебхук провайдера, этап 6.4): заказ `PENDING_PAYMENT → PAID`,
   * остаток списывается, рекомендации получают сигнал покупки. Идемпотентно: повторный
   * вызов на уже оплаченном заказе возвращает `false`.
   */
  async confirmPaidByPayment(orderId: string, buyerUserId?: string | null): Promise<boolean> {
    const order = await this.orders.findById(orderId);
    if (!order) {
      return false;
    }
    const buyer = buyerUserId ?? order.buyerUserId;
    let transitioned = false;
    let committedProductIds: readonly string[] = [];
    await this.uow.run(async (tx) => {
      transitioned = await this.orders.transition(
        {
          orderId,
          fromStatus: 'PENDING_PAYMENT',
          toStatus: 'PAID',
          actorType: 'SYSTEM',
          actorId: null,
          reason: 'payment succeeded',
          data: { paidAt: new Date() },
        },
        tx,
      );
      if (transitioned) {
        committedProductIds = await this.catalog.commit(orderId, tx);
      }
    });
    if (!transitioned) {
      return false;
    }
    await this.catalog.refreshSearch(committedProductIds).catch(() => undefined);
    if (buyer) {
      const productIds = order.items.map((item) => item.productId);
      await this.recommendations.recordInteractions(buyer, productIds, 'ORDER');
      await this.recommendations.markOrdered(buyer, productIds);
    }
    return true;
  }

  /**
   * Оплата не прошла или аннулирована (вебхук провайдера, этап 6.4): заказ
   * `PENDING_PAYMENT → CANCELLED`, резерв возвращается в продажу (`COM-07`).
   */
  failByPayment(orderId: string, reason: string): Promise<boolean> {
    return this.cancelPending(orderId, 'SYSTEM', null, reason);
  }

  /**
   * Отмена гостем по magic-link (`ORD-03`, этап 6.5): только неоплаченный заказ,
   * платёж аннулируется без возврата. Возвращает `false`, если статус уже изменился.
   */
  async cancelByGuest(orderId: string, reason: string): Promise<boolean> {
    const cancelled = await this.cancelPending(orderId, 'BUYER', null, reason);
    if (cancelled) {
      await this.paymentProvider.cancel(orderId);
    }
    return cancelled;
  }

  /** Страховка от резервов, потерянных после сбоя/рестарта. */
  releaseExpiredReservations(limit = 100): Promise<number> {
    return this.catalog.releaseExpiredReservations(limit);
  }

  private async cancelPending(
    orderId: string,
    actorType: 'BUYER' | 'SYSTEM',
    actorId: string | null,
    reason: string,
  ): Promise<boolean> {
    let releasedProductIds: readonly string[] = [];
    const transitioned = await this.uow.run(async (tx) => {
      const result = await this.orders.transition(
        {
          orderId,
          fromStatus: 'PENDING_PAYMENT',
          toStatus: 'CANCELLED',
          actorType,
          actorId,
          reason,
          data: { cancelledAt: new Date(), cancelReason: reason },
        },
        tx,
      );
      if (result) {
        releasedProductIds = await this.catalog.release(orderId, tx);
      }
      return result;
    });
    await this.catalog.refreshSearch(releasedProductIds).catch(() => undefined);
    return transitioned;
  }

  private async removePaidItems(buyerUserId: string, order: OrderDetails): Promise<void> {
    const variantIds = new Set(order.items.map((item) => item.variantId));
    const cart = await this.carts.getCheckoutCart(buyerUserId);
    await this.carts.removeItems(
      buyerUserId,
      cart.items.filter((item) => variantIds.has(item.variantId)).map((item) => item.id),
    );
  }

  private async tryMyShop(userId: string): Promise<Shop | null> {
    try {
      return await this.shops.getMyShop(userId);
    } catch (error) {
      if (isDomainError(error) && error.code === 'SHOP_NOT_FOUND') {
        return null;
      }
      throw error;
    }
  }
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
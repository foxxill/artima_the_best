import { Inject, Injectable } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../../../shared/kernel/config/index.js';
import { DomainError } from '../../../shared/kernel/errors/domain-error.js';
import { NotificationQueue } from '../../../shared/kernel/notifications/notification-queue.port.js';
import {
  GuestOrdersPort,
  type ClaimGuestOrdersInput,
  type ClaimGuestOrdersResult,
} from '../../../shared/kernel/orders/guest-orders.port.js';
import { ShopsService } from '../../shops/index.js';
import type { GuestOrderAccessRecord, OrderDetails, OrderStatus } from '../domain/order.entity.js';
import { OrderRepository } from '../domain/order.repository.js';
import {
  generateGuestOrderToken,
  hashGuestOrderToken,
  isGuestOrderToken,
} from '../domain/guest-order-token.js';
import { OrderService } from './order.service.js';

/** Код события письма со ссылкой отслеживания: совпадает с `code` шаблона (этап 6.5). */
export const ORDER_TRACK_LINK_EVENT = 'order.track_link';

export interface TrackedOrderItemView {
  readonly title: string;
  readonly variantTitle: string;
  readonly qty: number;
  readonly unitPriceMinor: number;
  readonly lineTotalMinor: number;
  readonly coverUrl: string | null;
}

export interface TrackedOrderTimelineEntry {
  readonly status: OrderStatus;
  readonly at: Date;
  readonly reason: string | null;
}

export interface TrackedOrderView {
  readonly id: string;
  readonly number: string;
  readonly status: OrderStatus;
  readonly shopId: string;
  readonly shopName: string | null;
  readonly currency: string;
  readonly itemsTotalMinor: number;
  readonly shippingCostMinor: number;
  readonly totalMinor: number;
  readonly createdAt: Date;
  readonly paidAt: Date | null;
  readonly shippedAt: Date | null;
  readonly completedAt: Date | null;
  readonly cancelledAt: Date | null;
  readonly cancelReason: string | null;
  readonly isPickup: boolean;
  readonly shippingMethodName: string;
  readonly carrierName: string | null;
  readonly trackingNumber: string | null;
  readonly items: readonly TrackedOrderItemView[];
  readonly timeline: readonly TrackedOrderTimelineEntry[];
  readonly actions: {
    readonly canCancel: boolean;
    readonly canReportProblem: boolean;
  };
}

/** `GET /api/track/orders/:token` (`PUB-28`, этап 6.5): заказы группы и их таймлайн. */
export interface TrackedOrdersView {
  readonly email: string;
  readonly expiresAt: Date;
  readonly orders: readonly TrackedOrderView[];
}

export interface TrackLinkResult {
  readonly sent: true;
  readonly expiresAt: Date;
}

export type GuestOrderAction = 'cancel' | 'problem';

/**
 * Гостевой checkout и magic-link (этап 6.5, `ORD-05`, `PUB-28`, `CRT-20`):
 * ссылка на трекинг выдаётся только на email заказа, в БД хранится хеш токена.
 */
@Injectable()
export class GuestOrderService extends GuestOrdersPort {
  constructor(
    private readonly orders: OrderRepository,
    private readonly orderService: OrderService,
    private readonly shops: ShopsService,
    private readonly notifications: NotificationQueue,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {
    super();
  }

  /** Выдать ссылку после гостевого checkout и отправить письмо (этап 6.5). */
  async issueAccess(
    checkoutId: string,
    email: string,
    orderNumber: string,
  ): Promise<{ readonly token: string; readonly expiresAt: Date }> {
    const token = generateGuestOrderToken();
    const expiresAt = new Date(
      Date.now() + this.config.GUEST_ORDER_LINK_TTL_DAYS * 24 * 60 * 60 * 1000,
    );
    await this.orders.createGuestAccess({
      checkoutId,
      email,
      tokenHash: hashGuestOrderToken(token),
      expiresAt,
    });
    await this.notifications.enqueue({
      eventType: ORDER_TRACK_LINK_EVENT,
      recipientEmail: email,
      data: {
        orderNumber,
        link: `/track/${token}`,
        expiresAt: formatDateRu(expiresAt),
      },
      // Ключ привязан к сроку: повторная выдача ссылки шлёт новое письмо, дубль — нет.
      idempotencyKey: `${ORDER_TRACK_LINK_EVENT}:${checkoutId}:${expiresAt.getTime()}`,
    });
    return { token, expiresAt };
  }

  /** `POST /api/track/orders`: email + номер заказа → письмо со ссылкой (`ORD-05`). */
  async requestTrackLink(email: string, orderNumber: string): Promise<TrackLinkResult> {
    const normalized = email.trim().toLowerCase();
    const order = await this.orders.findByNumberAndEmail(orderNumber.trim(), normalized);
    if (!order) {
      // Не раскрываем, существует ли заказ: ответ одинаков для чужого email и номера.
      throw DomainError.notFound('ORDER_NOT_FOUND', 'Заказ с таким номером и email не найден');
    }
    const { expiresAt } = await this.issueAccess(order.checkoutId, normalized, order.number);
    return { sent: true, expiresAt };
  }

  /** `GET /api/track/orders/:token`: таймлайн, трекинг и доступные действия. */
  async viewByToken(token: string): Promise<TrackedOrdersView> {
    const access = await this.requireAccess(token);
    await this.orders.touchGuestAccess(access.id);
    const orders = await this.orders.listByCheckout(access.checkoutId);
    const shops = await this.shops.getShopsByIds([...new Set(orders.map((order) => order.shopId))]);
    const shopNames = new Map(shops.map((shop) => [shop.id, shop.name]));
    return {
      email: access.email,
      expiresAt: access.expiresAt,
      orders: orders.map((order) => toTrackedOrder(order, shopNames.get(order.shopId) ?? null)),
    };
  }

  /**
   * `POST /api/orders/:id/guest-actions`: отмена до принятия брендом (`ORD-03`) и
   * сообщение о проблеме. Доступ — по токену ссылки, выданной на email заказа.
   */
  async guestAction(
    orderId: string,
    token: string,
    action: GuestOrderAction,
    reason: string | null,
  ): Promise<{ readonly ok: true; readonly status: OrderStatus }> {
    const access = await this.requireAccess(token);
    const order = await this.orders.findById(orderId);
    if (!order || order.checkoutId !== access.checkoutId) {
      throw DomainError.notFound('ORDER_NOT_FOUND', 'Заказ не найден');
    }

    if (action === 'cancel') {
      if (order.status !== 'PENDING_PAYMENT') {
        throw DomainError.precondition(
          'INVALID_STATUS_TRANSITION',
          'Отменить можно только заказ, который ещё не принят брендом',
        );
      }
      const cancelled = await this.orderService.cancelByGuest(
        orderId,
        reason ?? 'Отменено покупателем',
      );
      if (!cancelled) {
        throw DomainError.precondition('INVALID_STATUS_TRANSITION', 'Статус заказа уже изменился');
      }
      return { ok: true, status: 'CANCELLED' };
    }

    if (order.status === 'CANCELLED' || order.status === 'REFUNDED') {
      throw DomainError.precondition(
        'INVALID_STATUS_TRANSITION',
        'Заказ уже закрыт — сообщите о проблеме через поддержку',
      );
    }
    await this.orders.appendHistory({
      orderId,
      status: order.status,
      actorType: 'BUYER',
      actorId: null,
      reason: `Покупатель сообщил о проблеме${reason ? `: ${reason}` : ''}`,
      meta: { kind: 'GUEST_PROBLEM', email: access.email },
    });
    return { ok: true, status: order.status };
  }

  /**
   * `POST /api/auth/claim-orders` (`CRT-20`): привязка гостевых заказов к аккаунту.
   * Требует magic-link, выданный на тот же email: подтверждения email в продукте
   * ещё нет (`ACCF-02`, этап 13.1), поэтому владение доказывает ссылка из письма.
   */
  async claimOrders(input: ClaimGuestOrdersInput): Promise<ClaimGuestOrdersResult> {
    const access = await this.requireAccess(input.token);
    if (access.email.toLowerCase() !== input.email.trim().toLowerCase()) {
      throw DomainError.forbidden('TRACK_LINK_EMAIL_MISMATCH', 'Ссылка выдана на другой email');
    }
    const claimed = await this.orders.claimGuestOrders(access.checkoutId, input.accountId);
    await this.orders.revokeGuestAccessByCheckout(access.checkoutId);
    return { claimed };
  }

  /** Ссылка из письма: `404` — нет такой, `410` — отозвана или истекла. */
  private async requireAccess(token: string): Promise<GuestOrderAccessRecord> {
    if (!isGuestOrderToken(token)) {
      throw DomainError.notFound('TRACK_LINK_NOT_FOUND', 'Ссылка отслеживания не найдена');
    }
    const access = await this.orders.findGuestAccessByTokenHash(hashGuestOrderToken(token));
    if (!access) {
      throw DomainError.notFound('TRACK_LINK_NOT_FOUND', 'Ссылка отслеживания не найдена');
    }
    if (access.revokedAt) {
      throw DomainError.gone('LINK_REVOKED', 'Ссылка больше не действует');
    }
    if (access.expiresAt.getTime() <= Date.now()) {
      throw DomainError.gone('LINK_EXPIRED', 'Срок действия ссылки истёк');
    }
    return access;
  }
}

function toTrackedOrder(order: OrderDetails, shopName: string | null): TrackedOrderView {
  return {
    id: order.id,
    number: order.number,
    status: order.status,
    shopId: order.shopId,
    shopName,
    currency: order.currency,
    itemsTotalMinor: order.itemsTotalMinor,
    shippingCostMinor: order.shippingCostMinor,
    totalMinor: order.totalMinor,
    createdAt: order.createdAt,
    paidAt: order.paidAt,
    shippedAt: order.shippedAt,
    completedAt: order.completedAt,
    cancelledAt: order.cancelledAt,
    cancelReason: order.cancelReason,
    isPickup: order.isPickupSnapshot,
    shippingMethodName: order.shippingMethodName,
    carrierName: order.carrierName,
    trackingNumber: order.trackingNumber,
    items: order.items.map((item) => ({
      title: item.titleSnapshot,
      variantTitle: item.variantTitleSnapshot,
      qty: item.qty,
      unitPriceMinor: item.unitPriceMinor,
      lineTotalMinor: item.lineTotalMinor,
      coverUrl: item.coverUrlSnapshot,
    })),
    timeline: order.history.map((entry) => ({
      status: entry.toStatus,
      at: entry.createdAt,
      reason: entry.reason,
    })),
    actions: {
      // Отмена до принятия брендом (`ORD-03`): пока заказ ждёт оплаты.
      canCancel: order.status === 'PENDING_PAYMENT',
      canReportProblem: order.status !== 'CANCELLED' && order.status !== 'REFUNDED',
    },
  };
}

/** Дата в письме: `12.01.2027` — формат, привычный покупателю. */
function formatDateRu(date: Date): string {
  const day = String(date.getUTCDate()).padStart(2, '0');
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  return `${day}.${month}.${date.getUTCFullYear()}`;
}

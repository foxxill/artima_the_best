import { Injectable } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client.js';
import { PrismaService } from '../../../shared/database/prisma.service.js';
import type { DbTransaction } from '../../../shared/kernel/persistence/transaction.js';
import { formatOrderNumber } from '../domain/order-number.js';
import type {
  ActorType,
  AdminOrderCursor,
  AdminOrderListQuery,
  AdminOrderSummary,
  BuyerContacts,
  CreateCheckoutData,
  OrderDetails,
  OrderItemRecord,
  OrderRecord,
  OrderStatus,
  OrderStatusHistoryRecord,
  OrderTransitionInput,
} from '../domain/order.entity.js';
import {
  OrderRepository,
  type BuyerOrderEvent,
  type CompletedPurchase,
  type ShopOrderEvent,
} from '../domain/order.repository.js';

interface OrderRow {
  id: string;
  number: string;
  checkoutId: string;
  buyerUserId: string;
  shopId: string;
  status: string;
  currency: string;
  itemsTotalMinor: number;
  shippingCostMinor: number;
  totalMinor: number;
  commissionRateBps: number;
  platformFeeMinor: number;
  sellerPayoutMinor: number;
  shippingMethodId: string | null;
  shippingMethodName: string;
  isPickupSnapshot: boolean;
  shippingAddress: unknown;
  shippingNotes: string | null;
  buyerContacts: unknown;
  sellerContacts: unknown;
  carrierName: string | null;
  trackingNumber: string | null;
  paidAt: Date | null;
  shippedAt: Date | null;
  completedAt: Date | null;
  cancelledAt: Date | null;
  refundedAt: Date | null;
  cancelReason: string | null;
  createdAt: Date;
  updatedAt: Date;
}

interface OrderItemRow {
  id: string;
  orderId: string;
  productId: string;
  variantId: string;
  titleSnapshot: string;
  variantTitleSnapshot: string;
  variantAttributes: unknown;
  skuSnapshot: string | null;
  coverUrlSnapshot: string | null;
  unitPriceMinor: number;
  qty: number;
  lineTotalMinor: number;
  leadTimeDays: number;
}

interface HistoryRow {
  id: string;
  orderId: string;
  fromStatus: string | null;
  toStatus: string;
  actorType: string;
  actorId: string | null;
  reason: string | null;
  meta: unknown;
  createdAt: Date;
}

@Injectable()
export class PrismaOrderRepository extends OrderRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async nextNumber(transaction?: DbTransaction): Promise<string> {
    const db = transaction ? asTransaction(transaction) : this.prisma;
    const rows = await db.$queryRaw<{ value: bigint }[]>`
      SELECT nextval('"orders"."order_number_seq"') AS "value"
    `;
    const sequence = Number(rows[0]?.value ?? 0);
    return formatOrderNumber(new Date().getUTCFullYear(), sequence);
  }

  async createCheckout(data: CreateCheckoutData, transaction?: DbTransaction): Promise<void> {
    const db = transaction ? asTransaction(transaction) : this.prisma;

    await db.checkout.create({
      data: {
        id: data.id,
        buyerUserId: data.buyerUserId,
        idempotencyRecordId: data.idempotencyRecordId,
        totalMinor: data.totalMinor,
        status: 'PENDING',
        expiresAt: data.expiresAt,
      },
    });

    for (const order of data.orders) {
      await db.order.create({
        data: {
          id: order.id,
          number: order.number,
          checkoutId: data.id,
          buyerUserId: data.buyerUserId,
          shopId: order.shopId,
          status: order.status,
          currency: order.currency,
          itemsTotalMinor: order.itemsTotalMinor,
          shippingCostMinor: order.shippingCostMinor,
          totalMinor: order.totalMinor,
          commissionRateBps: order.commissionRateBps,
          platformFeeMinor: order.platformFeeMinor,
          sellerPayoutMinor: order.sellerPayoutMinor,
          shippingMethodId: order.shippingMethodId,
          shippingMethodName: order.shippingMethodName,
          isPickupSnapshot: order.isPickupSnapshot,
          shippingAddress: jsonOrNull(order.shippingAddress),
          shippingNotes: order.shippingNotes,
          buyerContacts: order.buyerContacts as unknown as Prisma.InputJsonValue,
          sellerContacts: order.sellerContacts as unknown as Prisma.InputJsonValue,
          items: {
            create: order.items.map((item) => ({
              id: item.id,
              productId: item.productId,
              variantId: item.variantId,
              titleSnapshot: item.titleSnapshot,
              variantTitleSnapshot: item.variantTitleSnapshot,
              variantAttributes: item.variantAttributes as unknown as Prisma.InputJsonValue,
              skuSnapshot: item.skuSnapshot,
              coverUrlSnapshot: item.coverUrlSnapshot,
              unitPriceMinor: item.unitPriceMinor,
              qty: item.qty,
              lineTotalMinor: item.lineTotalMinor,
              leadTimeDays: item.leadTimeDays,
            })),
          },
          history: {
            create: {
              fromStatus: null,
              toStatus: 'PENDING_PAYMENT',
              actorType: 'BUYER',
              actorId: data.buyerUserId,
              reason: 'checkout',
            },
          },
        },
      });
    }
  }

  async completeCheckout(checkoutId: string, transaction?: DbTransaction): Promise<void> {
    const db = transaction ? asTransaction(transaction) : this.prisma;
    await db.checkout.update({
      where: { id: checkoutId },
      data: { status: 'COMPLETED' },
    });
  }

  async findById(orderId: string): Promise<OrderDetails | null> {
    const row = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: {
        items: { orderBy: { createdAt: 'asc' } },
        history: { orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] },
      },
    });
    return row ? toDetails(row) : null;
  }

  async listByBuyer(buyerUserId: string): Promise<OrderDetails[]> {
    const rows = await this.prisma.order.findMany({
      where: { buyerUserId },
      orderBy: { createdAt: 'desc' },
      include: {
        items: { orderBy: { createdAt: 'asc' } },
        history: { orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] },
      },
    });
    return rows.map(toDetails);
  }

  async listByShop(shopId: string): Promise<OrderDetails[]> {
    const rows = await this.prisma.order.findMany({
      where: { shopId },
      orderBy: { createdAt: 'desc' },
      include: {
        items: { orderBy: { createdAt: 'asc' } },
        history: { orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] },
      },
    });
    return rows.map(toDetails);
  }

  async listForAdmin(
    query: AdminOrderListQuery,
  ): Promise<{ readonly items: AdminOrderSummary[]; readonly nextCursor: AdminOrderCursor | null }> {
    const where: Prisma.OrderWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.shopId ? { shopId: query.shopId } : {}),
      ...(query.buyerUserId ? { buyerUserId: query.buyerUserId } : {}),
      ...(query.q ? { number: { contains: query.q, mode: 'insensitive' } } : {}),
      ...(query.cursor
        ? {
            OR: [
              { createdAt: { lt: query.cursor.createdAt } },
              { createdAt: query.cursor.createdAt, id: { lt: query.cursor.id } },
            ],
          }
        : {}),
    };

    const rows = await this.prisma.order.findMany({
      where,
      select: {
        id: true,
        number: true,
        status: true,
        totalMinor: true,
        shopId: true,
        buyerUserId: true,
        buyerContacts: true,
        createdAt: true,
        paidAt: true,
        shippedAt: true,
        completedAt: true,
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: query.limit + 1,
    });

    const page = rows.slice(0, query.limit);
    const last = page.at(-1);
    return {
      items: page.map(toAdminSummary),
      nextCursor:
        rows.length > query.limit && last
          ? { createdAt: last.createdAt, id: last.id }
          : null,
    };
  }

  async findCompletedPurchase(
    buyerUserId: string,
    productId: string,
  ): Promise<CompletedPurchase | null> {
    const row = await this.prisma.order.findFirst({
      where: {
        buyerUserId,
        status: 'COMPLETED',
        items: { some: { productId } },
      },
      orderBy: [{ completedAt: { sort: 'desc', nulls: 'last' } }, { createdAt: 'desc' }],
      select: { id: true, shopId: true },
    });
    return row ? { orderId: row.id, shopId: row.shopId } : null;
  }

  async findPendingByBuyerAndVariants(
    buyerUserId: string,
    variantIds: readonly string[],
  ): Promise<{ orderId: string; number: string } | null> {
    const row = await this.prisma.order.findFirst({
      where: {
        status: 'PENDING_PAYMENT',
        buyerUserId,
        items: { some: { variantId: { in: [...variantIds] } } },
      },
      orderBy: { createdAt: 'asc' },
      select: { id: true, number: true },
    });
    return row ? { orderId: row.id, number: row.number } : null;
  }

  async transition(input: OrderTransitionInput, transaction?: DbTransaction): Promise<boolean> {
    const db = transaction ? asTransaction(transaction) : this.prisma;
    const data: Prisma.OrderUpdateManyMutationInput = { status: input.toStatus };

    if (input.data?.paidAt) data.paidAt = input.data.paidAt;
    if (input.data?.shippedAt) data.shippedAt = input.data.shippedAt;
    if (input.data?.completedAt) data.completedAt = input.data.completedAt;
    if (input.data?.cancelledAt) data.cancelledAt = input.data.cancelledAt;
    if (input.data?.carrierName !== undefined) data.carrierName = input.data.carrierName;
    if (input.data?.trackingNumber !== undefined) data.trackingNumber = input.data.trackingNumber;
    if (input.data?.cancelReason !== undefined) data.cancelReason = input.data.cancelReason;
    if (input.data?.sellerContacts) {
      data.sellerContacts = input.data.sellerContacts as unknown as Prisma.InputJsonValue;
    }

    const result = await db.order.updateMany({
      where: { id: input.orderId, status: input.fromStatus },
      data,
    });
    if (result.count === 0) {
      return false;
    }

    await db.orderStatusHistory.create({
      data: {
        orderId: input.orderId,
        fromStatus: input.fromStatus,
        toStatus: input.toStatus,
        actorType: input.actorType,
        actorId: input.actorId,
        reason: input.reason,
      },
    });
    return true;
  }

  async listExpiredPending(before: Date): Promise<OrderRecord[]> {
    const rows = await this.prisma.order.findMany({
      where: { status: 'PENDING_PAYMENT', createdAt: { lt: before } },
      orderBy: { createdAt: 'asc' },
      take: 100,
    });
    return rows.map(toRecord);
  }

  /**
   * История статусов покупателя для ленты уведомлений (этап 4 «Кабинеты v1»):
   * `actorType !== 'BUYER'` — действия бренда и системы, сначала новые.
   */
  async listBuyerHistorySince(
    buyerUserId: string,
    since: Date,
    limit: number,
  ): Promise<BuyerOrderEvent[]> {
    if (limit <= 0) {
      return [];
    }
    const rows = await this.prisma.orderStatusHistory.findMany({
      where: {
        createdAt: { gte: since },
        actorType: { not: 'BUYER' },
        order: { buyerUserId },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit,
      select: {
        toStatus: true,
        createdAt: true,
        order: { select: { id: true, number: true } },
      },
    });
    return rows.map((row) => ({
      orderId: row.order.id,
      number: row.order.number,
      toStatus: row.toStatus as OrderStatus,
      createdAt: row.createdAt,
    }));
  }

  /** Оплаченные заказы мастерской за окно: вход уведомления `newOrder`. */
  async listShopPaymentsSince(
    shopId: string,
    since: Date,
    limit: number,
  ): Promise<ShopOrderEvent[]> {
    if (limit <= 0) {
      return [];
    }
    const rows = await this.prisma.order.findMany({
      where: { shopId, paidAt: { gte: since } },
      orderBy: [{ paidAt: 'desc' }, { id: 'desc' }],
      take: limit,
      select: { id: true, number: true, paidAt: true, totalMinor: true },
    });
    return rows.flatMap((row) =>
      row.paidAt
        ? [
            {
              orderId: row.id,
              number: row.number,
              paidAt: row.paidAt,
              totalMinor: row.totalMinor,
            },
          ]
        : [],
    );
  }


  async hasOrdersForProduct(productId: string): Promise<boolean> {
    const count = await this.prisma.orderItem.count({ where: { productId } });
    return count > 0;
  }

  async deleteOrphanCheckoutsBefore(before: Date, limit: number): Promise<number> {
    // `Order.checkoutId` — `onDelete: Restrict`, поэтому чистим только checkout без заказов.
    return this.prisma.$executeRaw`
      DELETE FROM "orders"."Checkout" c
       WHERE c."id" IN (
         SELECT c2."id" FROM "orders"."Checkout" c2
          WHERE c2."createdAt" < ${before}
            AND NOT EXISTS (
              SELECT 1 FROM "orders"."Order" o WHERE o."checkoutId" = c2."id"
            )
          ORDER BY c2."createdAt" ASC
          LIMIT ${limit}
       )
    `;
  }
}

function jsonOrNull(value: unknown): Prisma.InputJsonValue | typeof Prisma.DbNull {
  return value === null || value === undefined
    ? Prisma.DbNull
    : (value as Prisma.InputJsonValue);
}

function toRecord(row: OrderRow): OrderRecord {
  return {
    id: row.id,
    number: row.number,
    checkoutId: row.checkoutId,
    buyerUserId: row.buyerUserId,
    shopId: row.shopId,
    status: row.status as OrderStatus,
    currency: row.currency,
    itemsTotalMinor: row.itemsTotalMinor,
    shippingCostMinor: row.shippingCostMinor,
    totalMinor: row.totalMinor,
    commissionRateBps: row.commissionRateBps,
    platformFeeMinor: row.platformFeeMinor,
    sellerPayoutMinor: row.sellerPayoutMinor,
    shippingMethodId: row.shippingMethodId,
    shippingMethodName: row.shippingMethodName,
    isPickupSnapshot: row.isPickupSnapshot,
    shippingAddress: row.shippingAddress,
    shippingNotes: row.shippingNotes,
    buyerContacts: row.buyerContacts,
    sellerContacts: row.sellerContacts,
    carrierName: row.carrierName,
    trackingNumber: row.trackingNumber,
    paidAt: row.paidAt,
    shippedAt: row.shippedAt,
    completedAt: row.completedAt,
    cancelledAt: row.cancelledAt,
    refundedAt: row.refundedAt,
    cancelReason: row.cancelReason,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function toItem(row: OrderItemRow): OrderItemRecord {
  return {
    id: row.id,
    orderId: row.orderId,
    productId: row.productId,
    variantId: row.variantId,
    titleSnapshot: row.titleSnapshot,
    variantTitleSnapshot: row.variantTitleSnapshot,
    variantAttributes: (row.variantAttributes ?? {}) as Record<string, string>,
    skuSnapshot: row.skuSnapshot,
    coverUrlSnapshot: row.coverUrlSnapshot,
    unitPriceMinor: row.unitPriceMinor,
    qty: row.qty,
    lineTotalMinor: row.lineTotalMinor,
    leadTimeDays: row.leadTimeDays,
  };
}

function toHistory(row: HistoryRow): OrderStatusHistoryRecord {
  return {
    id: row.id,
    orderId: row.orderId,
    fromStatus: row.fromStatus as OrderStatus | null,
    toStatus: row.toStatus as OrderStatus,
    actorType: row.actorType as ActorType,
    actorId: row.actorId,
    reason: row.reason,
    meta: row.meta,
    createdAt: row.createdAt,
  };
}

function toAdminSummary(row: {
  id: string;
  number: string;
  status: string;
  totalMinor: number;
  shopId: string;
  buyerUserId: string;
  buyerContacts: unknown;
  createdAt: Date;
  paidAt: Date | null;
  shippedAt: Date | null;
  completedAt: Date | null;
}): AdminOrderSummary {
  return {
    id: row.id,
    number: row.number,
    status: row.status as OrderStatus,
    totalMinor: row.totalMinor,
    shopId: row.shopId,
    buyerUserId: row.buyerUserId,
    buyerContacts: parseBuyerContacts(row.buyerContacts),
    createdAt: row.createdAt,
    paidAt: row.paidAt,
    shippedAt: row.shippedAt,
    completedAt: row.completedAt,
  };
}

/** Снимок контактов из JSONB: битая или неполная форма не должна ломать список. */
function parseBuyerContacts(value: unknown): BuyerContacts | null {
  if (!value || typeof value !== 'object') {
    return null;
  }
  const record = value as Record<string, unknown>;
  return typeof record.name === 'string' && typeof record.phone === 'string'
    ? { name: record.name, phone: record.phone }
    : null;
}

function toDetails(
  row: OrderRow & { items: OrderItemRow[]; history: HistoryRow[] },
): OrderDetails {
  return {
    ...toRecord(row),
    items: row.items.map(toItem),
    history: row.history.map(toHistory),
  };
}

function asTransaction(tx: DbTransaction): Prisma.TransactionClient {
  return tx as unknown as Prisma.TransactionClient;
}
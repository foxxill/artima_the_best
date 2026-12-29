import { Injectable } from '@nestjs/common';
import { isUniqueViolation, violatesConstraint } from '../../../shared/database/prisma-errors.js';
import { PrismaService } from '../../../shared/database/prisma.service.js';
import { Prisma } from '../../../generated/prisma/client.js';
import { DomainError } from '../../../shared/kernel/errors/domain-error.js';
import type { DbTransaction } from '../../../shared/kernel/persistence/transaction.js';
import type { ProductVariant } from '../domain/product.entity.js';
import {
  RESERVATION_TTL_MS,
  type AdjustStockInput,
  type ReservationKind,
  type ReserveItem,
  type SessionReservation,
} from '../domain/stock.entity.js';
import { StockRepository, type RestockedStockRow } from '../domain/stock.repository.js';

const MTO_CONSTRAINT = 'ProductVariant_mto_no_reserve_chk';
const RESERVED_RANGE_CONSTRAINT = 'ProductVariant_reservedQty_range_chk';

interface VariantRow {
  id: string;
  productId: string;
  shopId: string;
  title: string;
  attributes: unknown;
  axisValues: unknown;
  sku: string | null;
  imageMediaId: string | null;
  priceMinor: number;
  stockQty: number | null;
  reservedQty: number;
  version: number;
  isDefault: boolean;
  isActive: boolean;
  leadTimeDays: number | null;
}

@Injectable()
export class PrismaStockRepository extends StockRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async adjustStock(
    variantId: string,
    input: AdjustStockInput,
    transaction?: DbTransaction,
  ): Promise<ProductVariant> {
    const execute = async (tx: Prisma.TransactionClient) => {
      const current = await tx.productVariant.findUnique({
        where: { id: variantId },
        select: { stockQty: true },
      });
      if (!current) {
        throw DomainError.notFound('VARIANT_NOT_FOUND', 'Вариант не найден');
      }

      const row = await tx.productVariant.update({
        where: { id: variantId },
        data: { stockQty: input.stockQty, version: { increment: 1 } },
      });

      await tx.stockMovement.create({
        data: {
          variantId,
          delta: (input.stockQty ?? 0) - (current.stockQty ?? 0),
          reason: 'MANUAL_ADJUSTMENT',
          note: input.note,
        },
      });

      return toVariant(row);
    };

    try {
      return transaction
        ? await execute(asTransaction(transaction))
        : await this.prisma.$transaction(execute);
    } catch (error) {
      // Запреты §9.2 проверяет БД; здесь только перевод в доменный код.
      if (violatesConstraint(error, MTO_CONSTRAINT)) {
        throw DomainError.conflict(
          'MTO_WITH_ACTIVE_RESERVATIONS',
          'Нельзя переключить в безлимит, пока есть активные резервы',
        );
      }
      if (violatesConstraint(error, RESERVED_RANGE_CONSTRAINT)) {
        throw DomainError.conflict(
          'STOCK_BELOW_RESERVED',
          'Остаток не может быть меньше зарезервированного количества',
        );
      }
      throw error;
    }
  }

  async reserve(
    items: readonly ReserveItem[],
    transaction?: DbTransaction,
    ttlMs: number = RESERVATION_TTL_MS,
  ): Promise<readonly string[]> {
    if (items.length === 0) {
      return [];
    }
    const expiresAt = new Date(Date.now() + ttlMs);

    const execute = async (tx: Prisma.TransactionClient): Promise<readonly string[]> => {
      const productIds = new Set<string>();

      for (const item of items) {
        const variant = await tx.productVariant.findUnique({
          where: { id: item.variantId },
          select: {
            productId: true,
            stockQty: true,
            isActive: true,
            product: { select: { availabilityMode: true } },
          },
        });
        if (!variant || !variant.isActive) {
          throw DomainError.conflict('OUT_OF_STOCK', 'Товар недоступен', {
            variantId: item.variantId,
          });
        }

        // Единственный экземпляр бронируется эксклюзивно (этап 6.3, `CRT-04`).
        const kind: ReservationKind =
          item.kind ?? (variant.product.availabilityMode === 'ONE_OF_A_KIND' ? 'EXCLUSIVE' : 'SOFT');
        if (kind === 'EXCLUSIVE') {
          const ownFilters: Prisma.StockReservationWhereInput[] = [];
          if (item.checkoutSessionId) {
            ownFilters.push({ checkoutSessionId: item.checkoutSessionId });
          }
          if (item.orderId) {
            ownFilters.push({ orderId: item.orderId });
          }
          const taken = await tx.stockReservation.findFirst({
            where: {
              variantId: item.variantId,
              kind: 'EXCLUSIVE',
              status: 'ACTIVE',
              ...(ownFilters.length > 0 ? { NOT: { OR: ownFilters } } : {}),
            },
            select: { id: true },
          });
          if (taken) {
            throw DomainError.conflict(
              'ITEM_RESERVED_BY_OTHER',
              'Экземпляр сейчас оформляет другой покупатель',
              { variantId: item.variantId },
            );
          }
        }

        // Безлимит (MTO) не меняет reservedQty, но строка резерва нужна для salesCount.
        if (variant.stockQty !== null) {
          // Атомарный резерв: при гонке второй UPDATE не пройдёт условие и вернёт 0 строк.
          const updated = await tx.$executeRaw`
            UPDATE "catalog"."ProductVariant"
            SET "reservedQty" = "reservedQty" + ${item.qty},
                "version" = "version" + 1
            WHERE "id" = ${item.variantId}
              AND "isActive" = true
              AND "stockQty" IS NOT NULL
              AND "stockQty" - "reservedQty" >= ${item.qty}
          `;
          if (updated === 0) {
            throw DomainError.conflict(
              kind === 'EXCLUSIVE' ? 'ITEM_RESERVED_BY_OTHER' : 'OUT_OF_STOCK',
              kind === 'EXCLUSIVE'
                ? 'Экземпляр сейчас оформляет другой покупатель'
                : 'Товара не хватает',
              { variantId: item.variantId },
            );
          }
        }

        try {
          await tx.stockReservation.create({
            data: {
              variantId: item.variantId,
              orderId: item.orderId ?? null,
              orderItemId: item.orderItemId ?? null,
              qty: item.qty,
              kind,
              checkoutSessionId: item.checkoutSessionId ?? null,
              expiresAt,
            },
          });
        } catch (error) {
          // Частичный уникальный индекс `StockReservation_exclusive_active_key`:
          // вторая эксклюзивная бронь того же варианта не создаётся.
          if (kind === 'EXCLUSIVE' && isUniqueViolation(error)) {
            throw DomainError.conflict(
              'ITEM_RESERVED_BY_OTHER',
              'Экземпляр сейчас оформляет другой покупатель',
              { variantId: item.variantId },
            );
          }
          throw error;
        }
        productIds.add(variant.productId);
      }

      return [...productIds];
    };

    return transaction
      ? execute(asTransaction(transaction))
      : this.prisma.$transaction(execute);
  }

  async commitReservation(
    orderId: string,
    transaction?: DbTransaction,
  ): Promise<readonly string[]> {
    const execute = async (tx: Prisma.TransactionClient): Promise<readonly string[]> => {
      const reservations = await tx.stockReservation.findMany({
        where: { orderId, status: 'ACTIVE' },
        include: { variant: { select: { productId: true, stockQty: true } } },
      });
      if (reservations.length === 0) {
        return [];
      }

      const soldByProduct = new Map<string, number>();
      for (const reservation of reservations) {
        if (reservation.variant.stockQty !== null) {
          await tx.$executeRaw`
            UPDATE "catalog"."ProductVariant"
            SET "stockQty" = "stockQty" - ${reservation.qty},
                "reservedQty" = "reservedQty" - ${reservation.qty},
                "version" = "version" + 1
            WHERE "id" = ${reservation.variantId}
              AND "stockQty" IS NOT NULL
              AND "reservedQty" >= ${reservation.qty}
          `;
          await tx.stockMovement.create({
            data: {
              variantId: reservation.variantId,
              delta: -reservation.qty,
              reason: 'ORDER_PAID',
              orderId,
            },
          });
        }

        const productId = reservation.variant.productId;
        soldByProduct.set(productId, (soldByProduct.get(productId) ?? 0) + reservation.qty);
      }

      await tx.stockReservation.updateMany({
        where: { orderId, status: 'ACTIVE' },
        data: { status: 'COMMITTED', committedAt: new Date() },
      });

      for (const [productId, qty] of soldByProduct) {
        await tx.product.update({
          where: { id: productId },
          data: { salesCount: { increment: qty } },
        });
      }

      return [...soldByProduct.keys()];
    };

    return transaction
      ? execute(asTransaction(transaction))
      : this.prisma.$transaction(execute);
  }

  async releaseReservation(
    orderId: string,
    transaction?: DbTransaction,
  ): Promise<readonly string[]> {
    const execute = async (tx: Prisma.TransactionClient): Promise<readonly string[]> => {
      const reservations = await tx.stockReservation.findMany({
        where: { orderId, status: 'ACTIVE' },
        include: { variant: { select: { productId: true, stockQty: true } } },
      });
      if (reservations.length === 0) {
        return [];
      }

      const productIds = new Set<string>();
      for (const reservation of reservations) {
        // Остаток при резерве не менялся — возвращаем только `reservedQty`.
        if (reservation.variant.stockQty !== null) {
          await tx.$executeRaw`
            UPDATE "catalog"."ProductVariant"
            SET "reservedQty" = "reservedQty" - ${reservation.qty},
                "version" = "version" + 1
            WHERE "id" = ${reservation.variantId}
              AND "reservedQty" >= ${reservation.qty}
          `;
        }
        productIds.add(reservation.variant.productId);
      }

      await tx.stockReservation.updateMany({
        where: { orderId, status: 'ACTIVE' },
        data: { status: 'RELEASED', releasedAt: new Date() },
      });

      return [...productIds];
    };

    return transaction
      ? execute(asTransaction(transaction))
      : this.prisma.$transaction(execute);
  }

  async restock(orderId: string, transaction?: DbTransaction): Promise<readonly string[]> {
    const execute = async (tx: Prisma.TransactionClient): Promise<readonly string[]> => {
      const reservations = await tx.stockReservation.findMany({
        where: { orderId, status: 'COMMITTED' },
        include: { variant: { select: { productId: true, stockQty: true } } },
      });
      if (reservations.length === 0) {
        return [];
      }

      const returnedByProduct = new Map<string, number>();
      for (const reservation of reservations) {
        if (reservation.variant.stockQty !== null) {
          await tx.$executeRaw`
            UPDATE "catalog"."ProductVariant"
            SET "stockQty" = "stockQty" + ${reservation.qty},
                "version" = "version" + 1
            WHERE "id" = ${reservation.variantId}
          `;
          await tx.stockMovement.create({
            data: {
              variantId: reservation.variantId,
              delta: reservation.qty,
              reason: 'ORDER_CANCELLED',
              orderId,
            },
          });
        }

        const productId = reservation.variant.productId;
        returnedByProduct.set(
          productId,
          (returnedByProduct.get(productId) ?? 0) + reservation.qty,
        );
      }

      await tx.stockReservation.updateMany({
        where: { orderId, status: 'COMMITTED' },
        data: { status: 'RELEASED', releasedAt: new Date() },
      });

      for (const [productId, qty] of returnedByProduct) {
        await tx.product.update({
          where: { id: productId },
          data: { salesCount: { decrement: qty } },
        });
      }

      return [...returnedByProduct.keys()];
    };

    return transaction
      ? execute(asTransaction(transaction))
      : this.prisma.$transaction(execute);
  }

  /**
   * Страховка от потерянных резервов: истёкшие `ACTIVE`-строки освобождают
   * `reservedQty` и получают `EXPIRED`. Заказы отменяет `orders`; этот метод
   * закрывает только те резервы, которые остались после сбоя/рестарта.
   */
  async listManualRestocks(since: Date, limit: number): Promise<RestockedStockRow[]> {
    if (limit <= 0) {
      return [];
    }
    const rows = await this.prisma.stockMovement.findMany({
      where: {
        reason: 'MANUAL_ADJUSTMENT',
        delta: { gt: 0 },
        createdAt: { gte: since },
        // Видимость товара: снятые, скрытые и отложенные модерацией в ленту не попадают.
        variant: {
          product: { status: 'PUBLISHED', isHidden: false, moderationHiddenAt: null },
        },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit,
      select: { createdAt: true, variant: { select: { productId: true } } },
    });
    return rows.map((row) => ({ productId: row.variant.productId, restockedAt: row.createdAt }));
  }

  async releaseExpiredReservations(
    limit: number,
    transaction?: DbTransaction,
  ): Promise<readonly string[]> {
    const execute = async (tx: Prisma.TransactionClient): Promise<readonly string[]> => {
      const reservations = await tx.stockReservation.findMany({
        where: { status: 'ACTIVE', expiresAt: { lt: new Date() } },
        include: { variant: { select: { productId: true, stockQty: true } } },
        orderBy: { expiresAt: 'asc' },
        take: limit,
      });
      if (reservations.length === 0) {
        return [];
      }

      const productIds = new Set<string>();
      for (const reservation of reservations) {
        if (reservation.variant.stockQty !== null) {
          await tx.$executeRaw`
            UPDATE "catalog"."ProductVariant"
            SET "reservedQty" = "reservedQty" - ${reservation.qty},
                "version" = "version" + 1
            WHERE "id" = ${reservation.variantId}
              AND "reservedQty" >= ${reservation.qty}
          `;
        }
        productIds.add(reservation.variant.productId);
      }

      await tx.stockReservation.updateMany({
        where: {
          id: { in: reservations.map((reservation) => reservation.id) },
          status: 'ACTIVE',
        },
        data: { status: 'EXPIRED', releasedAt: new Date() },
      });

      return [...productIds];
    };

    return transaction
      ? execute(asTransaction(transaction))
      : this.prisma.$transaction(execute);
  }

  async releaseSessionReservations(
    checkoutSessionId: string,
    transaction?: DbTransaction,
  ): Promise<readonly string[]> {
    const execute = async (tx: Prisma.TransactionClient): Promise<readonly string[]> => {
      const reservations = await tx.stockReservation.findMany({
        where: { checkoutSessionId, status: 'ACTIVE' },
        include: { variant: { select: { productId: true, stockQty: true } } },
      });
      if (reservations.length === 0) {
        return [];
      }

      const productIds = new Set<string>();
      for (const reservation of reservations) {
        if (reservation.variant.stockQty !== null) {
          await tx.$executeRaw`
            UPDATE "catalog"."ProductVariant"
            SET "reservedQty" = "reservedQty" - ${reservation.qty},
                "version" = "version" + 1
            WHERE "id" = ${reservation.variantId}
              AND "reservedQty" >= ${reservation.qty}
          `;
        }
        productIds.add(reservation.variant.productId);
      }

      await tx.stockReservation.updateMany({
        where: { checkoutSessionId, status: 'ACTIVE' },
        data: { status: 'RELEASED', releasedAt: new Date() },
      });

      return [...productIds];
    };

    return transaction
      ? execute(asTransaction(transaction))
      : this.prisma.$transaction(execute);
  }

  async listSessionReservations(checkoutSessionId: string): Promise<SessionReservation[]> {
    const rows = await this.prisma.stockReservation.findMany({
      where: { checkoutSessionId },
      orderBy: { createdAt: 'asc' },
      select: { variantId: true, qty: true, kind: true, status: true, expiresAt: true },
    });
    return rows.map((row) => ({
      variantId: row.variantId,
      qty: row.qty,
      kind: row.kind,
      status: row.status,
      expiresAt: row.expiresAt,
    }));
  }
}

function toVariant(row: VariantRow): ProductVariant {
  return {
    id: row.id,
    productId: row.productId,
    shopId: row.shopId,
    title: row.title,
    attributes: (row.attributes ?? {}) as Record<string, string>,
    axisValues: (row.axisValues ?? {}) as Record<string, string>,
    sku: row.sku,
    imageMediaId: row.imageMediaId,
    priceMinor: row.priceMinor,
    stockQty: row.stockQty,
    reservedQty: row.reservedQty,
    version: row.version,
    isDefault: row.isDefault,
    isActive: row.isActive,
    leadTimeDays: row.leadTimeDays,
  };
}

/** Непрозрачный `DbTransaction` — единственное место приведения к типу Prisma. */
function asTransaction(tx: DbTransaction): Prisma.TransactionClient {
  return tx as unknown as Prisma.TransactionClient;
}

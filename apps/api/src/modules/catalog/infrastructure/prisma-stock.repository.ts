import { Injectable } from '@nestjs/common';
import { violatesConstraint } from '../../../shared/database/prisma-errors.js';
import { PrismaService } from '../../../shared/database/prisma.service.js';
import { Prisma } from '../../../generated/prisma/client.js';
import { DomainError } from '../../../shared/kernel/errors/domain-error.js';
import type { DbTransaction } from '../../../shared/kernel/persistence/transaction.js';
import type { ProductVariant } from '../domain/product.entity.js';
import { RESERVATION_TTL_MS, type AdjustStockInput, type ReserveItem } from '../domain/stock.entity.js';
import { StockRepository } from '../domain/stock.repository.js';

const MTO_CONSTRAINT = 'ProductVariant_mto_no_reserve_chk';
const RESERVED_RANGE_CONSTRAINT = 'ProductVariant_reservedQty_range_chk';

interface VariantRow {
  id: string;
  productId: string;
  title: string;
  attributes: unknown;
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

  async reserve(items: readonly ReserveItem[]): Promise<void> {
    if (items.length === 0) {
      return;
    }
    const expiresAt = new Date(Date.now() + RESERVATION_TTL_MS);

    await this.prisma.$transaction(async (tx) => {
      for (const item of items) {
        const variant = await tx.productVariant.findUnique({
          where: { id: item.variantId },
          select: { stockQty: true, isActive: true },
        });
        if (!variant || !variant.isActive) {
          throw DomainError.conflict('OUT_OF_STOCK', 'Товар недоступен', {
            variantId: item.variantId,
          });
        }

        // Безлимит (MTO) не резервируется: CHECK запрещает reservedQty > 0 при stockQty IS NULL.
        if (variant.stockQty === null) {
          continue;
        }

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
          throw DomainError.conflict('OUT_OF_STOCK', 'Товара не хватает', {
            variantId: item.variantId,
          });
        }

        await tx.stockReservation.create({
          data: {
            variantId: item.variantId,
            orderId: item.orderId,
            orderItemId: item.orderItemId,
            qty: item.qty,
            expiresAt,
          },
        });
      }
    });
  }

  async commitReservation(orderId: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const reservations = await tx.stockReservation.findMany({
        where: { orderId, status: 'ACTIVE' },
      });
      if (reservations.length === 0) {
        return;
      }

      for (const reservation of reservations) {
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

      await tx.stockReservation.updateMany({
        where: { orderId, status: 'ACTIVE' },
        data: { status: 'COMMITTED', committedAt: new Date() },
      });
    });
  }

  async releaseReservation(orderId: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const reservations = await tx.stockReservation.findMany({
        where: { orderId, status: 'ACTIVE' },
      });
      if (reservations.length === 0) {
        return;
      }

      for (const reservation of reservations) {
        // Остаток при резерве не менялся — возвращаем только `reservedQty`.
        await tx.$executeRaw`
          UPDATE "catalog"."ProductVariant"
          SET "reservedQty" = "reservedQty" - ${reservation.qty},
              "version" = "version" + 1
          WHERE "id" = ${reservation.variantId}
            AND "reservedQty" >= ${reservation.qty}
        `;
      }

      await tx.stockReservation.updateMany({
        where: { orderId, status: 'ACTIVE' },
        data: { status: 'RELEASED', releasedAt: new Date() },
      });
    });
  }
}

function toVariant(row: VariantRow): ProductVariant {
  return {
    id: row.id,
    productId: row.productId,
    title: row.title,
    attributes: (row.attributes ?? {}) as Record<string, string>,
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

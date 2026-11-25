import { Injectable } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client.js';
import { PrismaService } from '../../../shared/database/prisma.service.js';
import { isUniqueViolation } from '../../../shared/database/prisma-errors.js';
import type { DbTransaction } from '../../../shared/kernel/persistence/transaction.js';
import {
  IdempotencyRepository,
  type IdempotencyRecordView,
} from '../domain/idempotency.repository.js';

@Injectable()
export class PrismaIdempotencyRepository extends IdempotencyRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async create(
    input: {
      readonly scope: string;
      readonly key: string;
      readonly requestHash: string;
      readonly response: unknown;
      readonly statusCode: number;
      readonly expiresAt: Date;
    },
    transaction?: DbTransaction,
  ): Promise<boolean> {
    const db = transaction ? asTransaction(transaction) : this.prisma;
    try {
      await db.idempotencyRecord.create({
        data: {
          scope: input.scope,
          key: input.key,
          requestHash: input.requestHash,
          response: input.response as Prisma.InputJsonValue,
          statusCode: input.statusCode,
          expiresAt: input.expiresAt,
        },
      });
      return true;
    } catch (error) {
      if (isUniqueViolation(error)) {
        return false;
      }
      throw error;
    }
  }

  async find(
    scope: string,
    key: string,
    transaction?: DbTransaction,
  ): Promise<IdempotencyRecordView | null> {
    const db = transaction ? asTransaction(transaction) : this.prisma;
    const row = await db.idempotencyRecord.findUnique({
      where: { scope_key: { scope, key } },
      select: {
        id: true,
        requestHash: true,
        response: true,
        statusCode: true,
        createdAt: true,
        expiresAt: true,
      },
    });
    return row
      ? {
          id: row.id,
          requestHash: row.requestHash,
          response: row.response,
          statusCode: row.statusCode,
          createdAt: row.createdAt,
          expiresAt: row.expiresAt,
        }
      : null;
  }

  async complete(
    id: string,
    response: unknown,
    statusCode: number,
    transaction?: DbTransaction,
  ): Promise<void> {
    const db = transaction ? asTransaction(transaction) : this.prisma;
    await db.idempotencyRecord.update({
      where: { id },
      data: { response: response as Prisma.InputJsonValue, statusCode },
    });
  }

  async abort(id: string, transaction?: DbTransaction): Promise<void> {
    const db = transaction ? asTransaction(transaction) : this.prisma;
    await db.idempotencyRecord.deleteMany({ where: { id, statusCode: 0 } });
  }

  async delete(id: string, transaction?: DbTransaction): Promise<void> {
    const db = transaction ? asTransaction(transaction) : this.prisma;
    await db.idempotencyRecord.deleteMany({ where: { id } });
  }

  async deleteExpired(before: Date, transaction?: DbTransaction): Promise<number> {
    const db = transaction ? asTransaction(transaction) : this.prisma;
    const result = await db.idempotencyRecord.deleteMany({
      where: { expiresAt: { lt: before } },
    });
    return result.count;
  }
}

function asTransaction(tx: DbTransaction): Prisma.TransactionClient {
  return tx as unknown as Prisma.TransactionClient;
}
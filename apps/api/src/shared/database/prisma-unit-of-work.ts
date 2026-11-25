import { Injectable } from '@nestjs/common';
import type { DbTransaction } from '../kernel/persistence/transaction.js';
import { UnitOfWork } from '../kernel/persistence/unit-of-work.js';
import { PrismaService } from './prisma.service.js';

/** Единственное место, где непрозрачный `DbTransaction` превращается в транзакцию Prisma. */
@Injectable()
export class PrismaUnitOfWork extends UnitOfWork {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  run<T>(callback: (tx: DbTransaction) => Promise<T>): Promise<T> {
    return this.prisma.$transaction((tx) => callback(tx as unknown as DbTransaction));
  }
}

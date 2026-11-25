import { createHash } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import type { DbTransaction } from '../../../shared/kernel/persistence/transaction.js';
import { DomainError } from '../../../shared/kernel/errors/domain-error.js';
import {
  IdempotencyRepository,
  type IdempotencyRecordView,
} from '../domain/idempotency.repository.js';

export type IdempotencyBegin =
  | { readonly state: 'new'; readonly recordId: string }
  | { readonly state: 'replay'; readonly record: IdempotencyRecordView }
  | { readonly state: 'in_progress' };

const IDEMPOTENCY_TTL_MS = 24 * 60 * 60 * 1000;
/**
 * Сколько «выполняющийся» placeholder считается живым. Checkout/оплата в MVP
 * укладываются в секунды; если процесс упал, ключ не должен быть занят 24 часа.
 */
const IN_PROGRESS_TTL_MS = 10 * 60 * 1000;

/**
 * Placeholder `statusCode = 0` — операция уже выполняется. Уникальный
 * `(scope, key)` сериализует параллельные checkout/оплаты без блокировок.
 */
@Injectable()
export class IdempotencyService {
  private readonly logger = new Logger(IdempotencyService.name);

  constructor(private readonly records: IdempotencyRepository) {}

  hash(value: unknown): string {
    return createHash('sha256').update(JSON.stringify(value)).digest('hex');
  }

  async begin(
    scope: string,
    key: string,
    requestHash: string,
    tx?: DbTransaction,
  ): Promise<IdempotencyBegin> {
    const now = new Date();
    const expiresAt = new Date(now.getTime() + IDEMPOTENCY_TTL_MS);
    const created = await this.records.create(
      {
        scope,
        key,
        requestHash,
        response: {},
        statusCode: 0,
        expiresAt,
      },
      tx,
    );

    if (created) {
      return { state: 'new', recordId: await this.findId(scope, key, tx) };
    }

    let record = await this.records.find(scope, key, tx);
    if (!record) {
      // Гонка с удалением/истечением: просим повторить запрос.
      return { state: 'in_progress' };
    }

    // Просроченный ключ можно использовать снова. Иначе повтор после падения
    // процесса получал бы `IDEMPOTENCY_IN_PROGRESS` до истечения суток.
    if (isStale(record, now)) {
      this.logger.warn(
        `idempotency ${scope}:${key} просрочен, запись сбрасывается`,
      );
      await this.records.delete(record.id, tx);
      const retried = await this.records.create(
        {
          scope,
          key,
          requestHash,
          response: {},
          statusCode: 0,
          expiresAt,
        },
        tx,
      );
      if (retried) {
        return { state: 'new', recordId: await this.findId(scope, key, tx) };
      }

      record = await this.records.find(scope, key, tx);
      if (!record) {
        return { state: 'in_progress' };
      }
      if (isStale(record, now)) {
        return { state: 'in_progress' };
      }
    }

    if (record.requestHash !== requestHash) {
      throw DomainError.conflict(
        'IDEMPOTENCY_KEY_REUSED',
        'Idempotency-Key уже использован с другим телом запроса',
      );
    }
    if (record.statusCode === 0) {
      return { state: 'in_progress' };
    }
    return { state: 'replay', record };
  }

  async complete(
    recordId: string,
    statusCode: number,
    response: unknown,
    tx?: DbTransaction,
  ): Promise<void> {
    await this.records.complete(recordId, response, statusCode, tx);
  }

  async abort(recordId: string, tx?: DbTransaction): Promise<void> {
    await this.records.abort(recordId, tx);
  }

  /** Maintenance: удаляет записи, срок которых истёк. */
  async pruneExpired(before: Date = new Date()): Promise<number> {
    return this.records.deleteExpired(before);
  }

  private async findId(
    scope: string,
    key: string,
    tx?: DbTransaction,
  ): Promise<string> {
    const record = await this.records.find(scope, key, tx);
    if (!record) {
      // Строка создана в этой же транзакции; повторный SELECT её видит.
      this.logger.error(`idempotency record ${scope}:${key} not found after create`);
      throw new Error('IDEMPOTENCY_RECORD_NOT_FOUND');
    }
    return record.id;
  }
}

function isStale(record: IdempotencyRecordView, now: Date): boolean {
  if (record.expiresAt.getTime() <= now.getTime()) {
    return true;
  }
  return (
    record.statusCode === 0 &&
    record.createdAt.getTime() + IN_PROGRESS_TTL_MS <= now.getTime()
  );
}

import type { DbTransaction } from '../../../shared/kernel/persistence/transaction.js';

/** Строка `platform.IdempotencyRecord` в терминах домена. */
export interface IdempotencyRecordView {
  readonly id: string;
  readonly requestHash: string;
  readonly response: unknown;
  readonly statusCode: number;
  readonly createdAt: Date;
  readonly expiresAt: Date;
}

export abstract class IdempotencyRepository {
  /** `false` — пара `(scope, key)` уже занята; решение принимает сервис. */
  abstract create(
    input: {
      readonly scope: string;
      readonly key: string;
      readonly requestHash: string;
      readonly response: unknown;
      readonly statusCode: number;
      readonly expiresAt: Date;
    },
    tx?: DbTransaction,
  ): Promise<boolean>;

  abstract find(
    scope: string,
    key: string,
    tx?: DbTransaction,
  ): Promise<IdempotencyRecordView | null>;

  abstract complete(
    id: string,
    response: unknown,
    statusCode: number,
    tx?: DbTransaction,
  ): Promise<void>;

  /** Удаляет placeholder, если запрос упал до создания заказов/платежа. */
  abstract abort(id: string, tx?: DbTransaction): Promise<void>;

  /** Удаляет просроченную запись, чтобы ключ можно было использовать снова. */
  abstract delete(id: string, tx?: DbTransaction): Promise<void>;

  /** Удаляет все записи с истёкшим `expiresAt`; возвращает количество. */
  abstract deleteExpired(before: Date, tx?: DbTransaction): Promise<number>;
}
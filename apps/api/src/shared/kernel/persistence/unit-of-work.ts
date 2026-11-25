import type { DbTransaction } from './transaction.js';

/**
 * Единица работы: несколько записей разных модулей должны попасть в одну транзакцию.
 * Главный сценарий MVP — задача эмбеддинга ставится вместе с товаром (§7.1):
 * падение между коммитами не должно терять задачу.
 */
export abstract class UnitOfWork {
  abstract run<T>(callback: (tx: DbTransaction) => Promise<T>): Promise<T>;
}

import { Injectable } from '@nestjs/common';
import type { DbTransaction } from '../../../shared/kernel/persistence/transaction.js';
import { SearchRepository } from '../domain/search.repository.js';

/**
 * Публичный API `search` для `catalog`: поставить задачу пересчёта.
 * `tx` обязателен по смыслу — задача должна попасть в транзакцию правки товара.
 */
@Injectable()
export class EmbeddingQueue {
  constructor(private readonly search: SearchRepository) {}

  enqueue(productId: string, tx?: DbTransaction): Promise<void> {
    return this.search.enqueue(productId, tx);
  }
}

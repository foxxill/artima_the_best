import { Injectable } from '@nestjs/common';
import type { DbTransaction } from '../../../shared/kernel/persistence/transaction.js';
import { SearchRepository } from '../domain/search.repository.js';

/**
 * Публичный API `search` для `catalog`: обновить цену/наличие/видимость в проекции
 * без вызова модели (MVP §7.3.1). Вызывается в той же транзакции, что и правка.
 */
@Injectable()
export class SearchProjection {
  constructor(private readonly search: SearchRepository) {}

  refresh(productId: string, tx?: DbTransaction): Promise<void> {
    return this.search.refreshProjection(productId, tx);
  }
}

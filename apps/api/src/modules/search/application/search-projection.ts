import { Injectable } from '@nestjs/common';
import { buildDocument } from '../domain/build-document.js';
import type {
  ApplyProductSearchOptions,
  CategorySearchSnapshot,
  ProductSearchSnapshot,
} from '../domain/product-search-snapshot.js';
import { EmbeddingProvider } from '../domain/ports/embedding-provider.port.js';
import { SearchRepository } from '../domain/search.repository.js';
import { hashDocument } from '../domain/source-hash.js';

/**
 * Публичный API `search` для `catalog`: принимает полный снимок товара.
 * `search` сам считает документ и, если нужно, ставит задачу — чужие схемы не читаются.
 */
@Injectable()
export class SearchProjection {
  constructor(
    private readonly search: SearchRepository,
    private readonly provider: EmbeddingProvider,
  ) {}

  async apply(
    snapshot: ProductSearchSnapshot,
    options: ApplyProductSearchOptions,
  ): Promise<void> {
    const document = buildDocument(snapshot);
    const sourceHash = hashDocument(document, this.provider.model, this.provider.dimensions);
    await this.search.applyProjection(
      { ...snapshot, document, sourceHash },
      options,
    );
  }

  applyCategories(categories: readonly CategorySearchSnapshot[]): Promise<void> {
    return this.search.applyCategories(categories);
  }

  /** Убирает из фильтра поиска категории, удалённые в `catalog` (этап 4 «Демо v2»). */
  removeCategories(slugs: readonly string[]): Promise<void> {
    return this.search.removeCategories(slugs);
  }

  remove(productId: string): Promise<void> {
    return this.search.removeProjection(productId);
  }
}

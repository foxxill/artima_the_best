import { Injectable } from '@nestjs/common';
import {
  CollectionSearchPort,
  type SearchCollectionHit,
} from '../../../shared/kernel/editorial/collection-search.port.js';
import { EditorialService } from './editorial.service.js';

/**
 * Адаптер kernel-порта `CollectionSearchPort` (этап 5.1): `search` показывает
 * опубликованные подборки в секции «Подборки и материалы», не импортируя `editorial`.
 */
@Injectable()
export class CollectionSearchService extends CollectionSearchPort {
  constructor(private readonly editorial: EditorialService) {
    super();
  }

  async listPublished(): Promise<SearchCollectionHit[]> {
    const collections = await this.editorial.listPublished();
    return collections.map((collection) => ({
      slug: collection.slug,
      title: collection.title,
      description: collection.description,
      coverUrl: collection.coverUrl,
    }));
  }
}

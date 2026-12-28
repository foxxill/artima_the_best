import { Injectable } from '@nestjs/common';
import {
  EditorialLabelPort,
  type ProductEditorialBadge,
} from '../../../shared/kernel/editorial/editorial-label.port.js';
import { CollectionRepository } from '../domain/collection.repository.js';
import { isSelectionActive } from '../domain/selection.entity.js';
import { SelectionRepository } from '../domain/selection.repository.js';

/**
 * Адаптер kernel-порта `EditorialLabelPort` (этап 4.5): `catalog` получает активные метки
 * «Выбор редакции» для плиток листинга, не импортируя `editorial` (иначе цикл).
 * Метка скрытого товара не отдаётся: `catalog` и так не показывает скрытые товары.
 */
@Injectable()
export class EditorialLabelService extends EditorialLabelPort {
  constructor(
    private readonly selections: SelectionRepository,
    private readonly collections: CollectionRepository,
  ) {
    super();
  }

  async productBadges(
    productIds: readonly string[],
    now: Date,
  ): Promise<ReadonlyMap<string, ProductEditorialBadge>> {
    const rows = await this.selections.findActiveByTargets('PRODUCT', productIds);
    const active = rows.filter((row) => isSelectionActive(row, now));
    if (active.length === 0) {
      return new Map();
    }

    const collectionIds = [
      ...new Set(active.map((row) => row.collectionId).filter((id): id is string => id !== null)),
    ];
    const collections = await Promise.all(collectionIds.map((id) => this.collections.findById(id)));
    const published = new Map(
      collections
        .filter((collection) => collection !== null && collection.status === 'PUBLISHED')
        .map((collection) => [collection!.id, collection!]),
    );

    const badges = new Map<string, ProductEditorialBadge>();
    for (const row of active) {
      const collection = row.collectionId ? published.get(row.collectionId) : undefined;
      badges.set(row.targetId, {
        collectionSlug: collection?.slug ?? null,
        collectionTitle: collection?.title ?? null,
        expiresAt: row.expiresAt,
      });
    }
    return badges;
  }
}

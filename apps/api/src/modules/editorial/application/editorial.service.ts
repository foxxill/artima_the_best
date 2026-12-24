import { Injectable } from '@nestjs/common';
import { DomainError } from '../../../shared/kernel/errors/domain-error.js';
import { CatalogService, type ProductListItem } from '../../catalog/index.js';
import {
  nextCollectionStatus,
  normalizeItemIds,
  toCollectionSummary,
  type CollectionAction,
  type CollectionStatus,
  type CollectionSummary,
  type CollectionWithItems,
} from '../domain/collection.entity.js';
import { CollectionRepository } from '../domain/collection.repository.js';
import type { CreateCollectionBody, UpdateCollectionBody } from './dto/collection.dto.js';

/** Карточка опубликованной подборки: состав — только видимые товары. */
export interface CollectionView extends CollectionSummary {
  readonly items: readonly ProductListItem[];
}

/** Подборка в админке: все статусы, полный список id и превью видимых товаров. */
export interface AdminCollectionView {
  readonly id: string;
  readonly slug: string;
  readonly title: string;
  readonly description: string;
  readonly status: CollectionStatus;
  readonly isSponsored: boolean;
  readonly position: number;
  readonly publishedAt: Date | null;
  readonly itemIds: readonly string[];
  readonly items: readonly ProductListItem[];
}

/**
 * Редакционные подборки ARTIMA SELECTS (этап 7 «Демо v1»): собираются вручную,
 * публика видят только `PUBLISHED`, состав обогащается через `catalog`.
 */
@Injectable()
export class EditorialService {
  constructor(
    private readonly collections: CollectionRepository,
    private readonly catalog: CatalogService,
  ) {}

  async listPublished(): Promise<CollectionSummary[]> {
    const rows = await this.collections.listPublished();
    return rows.map(toCollectionSummary);
  }

  async getPublished(slug: string): Promise<CollectionView> {
    const collection = await this.collections.findPublishedBySlug(slug);
    if (!collection) {
      throw DomainError.notFound('COLLECTION_NOT_FOUND', 'Подборка не найдена');
    }
    const items = await this.catalog.getListItemsByIds(
      collection.items.map((item) => item.productId),
    );
    return { ...toCollectionSummary(collection), items };
  }

  async listAll(): Promise<AdminCollectionView[]> {
    const rows = await this.collections.listAll();
    return Promise.all(rows.map((row) => this.toAdminView(row)));
  }

  async create(actorUserId: string, body: CreateCollectionBody): Promise<AdminCollectionView> {
    const created = await this.collections.create({
      slug: body.slug,
      title: body.title,
      description: body.description,
      isSponsored: body.isSponsored ?? false,
      position: body.position ?? 0,
      createdByUserId: actorUserId,
    });
    return this.toAdminView(created);
  }

  async update(id: string, body: UpdateCollectionBody): Promise<AdminCollectionView> {
    const updated = await this.collections.update(id, body);
    if (!updated) {
      throw DomainError.notFound('COLLECTION_NOT_FOUND', 'Подборка не найдена');
    }
    return this.toAdminView(updated);
  }

  /**
   * Полная замена состава. Новые товары должны быть видимыми: скрытый товар
   * или черновик бренда в подборку не добавить (`422 COLLECTION_PRODUCT_UNAVAILABLE`),
   * а уже добавленный и позже скрытый остаётся в списке и просто не показывается публике.
   */
  async replaceItems(id: string, productIds: readonly string[]): Promise<AdminCollectionView> {
    const ids = normalizeItemIds(productIds);
    const current = await this.collections.findById(id);
    if (!current) {
      throw DomainError.notFound('COLLECTION_NOT_FOUND', 'Подборка не найдена');
    }

    const visible = await this.catalog.getListItemsByIds(ids);
    const visibleIds = new Set(visible.map((item) => item.id));
    const existingIds = new Set(current.items.map((item) => item.productId));
    const unavailable = ids.filter(
      (productId) => !visibleIds.has(productId) && !existingIds.has(productId),
    );
    if (unavailable.length > 0) {
      throw DomainError.validation(
        'COLLECTION_PRODUCT_UNAVAILABLE',
        'Товар недоступен для подборки',
        { productIds: unavailable },
      );
    }

    const updated = await this.collections.replaceItems(id, ids);
    if (!updated) {
      throw DomainError.notFound('COLLECTION_NOT_FOUND', 'Подборка не найдена');
    }
    return this.toAdminView(updated);
  }

  publish(id: string): Promise<AdminCollectionView> {
    return this.transition(id, 'PUBLISH');
  }

  unpublish(id: string): Promise<AdminCollectionView> {
    return this.transition(id, 'UNPUBLISH');
  }

  private async transition(id: string, action: CollectionAction): Promise<AdminCollectionView> {
    const current = await this.collections.findById(id);
    if (!current) {
      throw DomainError.notFound('COLLECTION_NOT_FOUND', 'Подборка не найдена');
    }

    const status = nextCollectionStatus(current.status, action);
    const updated = await this.collections.setStatus(
      id,
      status,
      status === 'PUBLISHED' ? new Date() : null,
    );
    if (!updated) {
      throw DomainError.notFound('COLLECTION_NOT_FOUND', 'Подборка не найдена');
    }
    return this.toAdminView(updated);
  }

  private async toAdminView(row: CollectionWithItems): Promise<AdminCollectionView> {
    const itemIds = row.items.map((item) => item.productId);
    const items = await this.catalog.getListItemsByIds(itemIds);
    return {
      id: row.id,
      slug: row.slug,
      title: row.title,
      description: row.description,
      status: row.status,
      isSponsored: row.isSponsored,
      position: row.position,
      publishedAt: row.publishedAt,
      itemIds,
      items,
    };
  }
}
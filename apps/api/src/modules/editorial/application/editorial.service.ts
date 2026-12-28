import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { DomainError, isDomainError } from '../../../shared/kernel/errors/domain-error.js';
import {
  slugifyText,
  withSlugSuffix,
  withSlugTail,
} from '../../../shared/kernel/slug.js';
import { CatalogService, type ProductListItem } from '../../catalog/index.js';
import {
  COLLECTION_SLUG_RULES,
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

/** Сколько суффиксов `-2`, `-3`… перебрать, прежде чем добавить случайный хвост. */
const MAX_SLUG_PICK_ATTEMPTS = 20;
/** Сколько раз повторить create, если адрес успел занять параллельный запрос. */
const MAX_SLUG_RETRIES = 3;

/** Карточка опубликованной подборки: состав — только видимые товары. */
export interface CollectionView extends CollectionSummary {
  readonly items: readonly ProductListItem[];
}

/**
 * Метка редакции на карточке товара (`PDP-22`, этап 4.3): товар входит в
 * опубликованную подборку ARTIMA SELECTS. Срок и ротация метки — этап 4.5.
 * `collection: null` — товара нет в опубликованных подборках.
 */
export interface ProductEditorialLabel {
  readonly collection: { readonly slug: string; readonly title: string } | null;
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

  /**
   * Метка редакции для PDP (`PDP-22`): первая опубликованная подборка с товаром.
   * Скрытый товар в подборке не показывается публике, поэтому метка не ставится.
   */
  async getProductLabel(productId: string): Promise<ProductEditorialLabel> {
    const collection = await this.collections.findPublishedByProduct(productId);
    if (!collection) {
      return { collection: null };
    }
    const visible = await this.catalog.getListItemsByIds([productId]);
    if (visible.length === 0) {
      return { collection: null };
    }
    return { collection: { slug: collection.slug, title: collection.title } };
  }

  async listAll(): Promise<AdminCollectionView[]> {
    const rows = await this.collections.listAll();
    return Promise.all(rows.map((row) => this.toAdminView(row)));
  }

  async create(actorUserId: string, body: CreateCollectionBody): Promise<AdminCollectionView> {
    const created = await this.createWithSlug(actorUserId, body);
    return this.toAdminView(created);
  }

  /**
   * `slug` не передан — адрес строится из названия: `base`, `base-2`, `base-3` …
   * Гонку ловит unique-индекс: репозиторий отдаёт `COLLECTION_SLUG_TAKEN`,
   * и мы подбираем следующий свободный адрес. Явный занятый — `409`.
   */
  private async createWithSlug(
    actorUserId: string,
    body: CreateCollectionBody,
  ): Promise<CollectionWithItems> {
    const requestedSlug = body.slug;

    for (let attempt = 1; ; attempt += 1) {
      const slug = requestedSlug ?? (await this.pickFreeSlug(body.title));
      try {
        return await this.collections.create({
          slug,
          title: body.title,
          description: body.description,
          isSponsored: body.isSponsored ?? false,
          position: body.position ?? 0,
          createdByUserId: actorUserId,
        });
      } catch (error) {
        const canRetry =
          requestedSlug === undefined &&
          attempt < MAX_SLUG_RETRIES &&
          isDomainError(error) &&
          error.code === 'COLLECTION_SLUG_TAKEN';
        if (!canRetry) {
          throw error;
        }
      }
    }
  }

  /** `base`, `base-2`, … до `MAX_SLUG_PICK_ATTEMPTS` попыток, дальше — случайный хвост. */
  private async pickFreeSlug(title: string): Promise<string> {
    const base = slugifyText(title, COLLECTION_SLUG_RULES);
    for (let attempt = 1; attempt <= MAX_SLUG_PICK_ATTEMPTS; attempt += 1) {
      const candidate = withSlugSuffix(base, attempt, COLLECTION_SLUG_RULES);
      if (!(await this.collections.existsBySlug(candidate))) {
        return candidate;
      }
    }
    return withSlugTail(base, randomUUID().replace(/-/g, '').slice(0, 6), COLLECTION_SLUG_RULES);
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
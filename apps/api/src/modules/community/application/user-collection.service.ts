import { Injectable } from '@nestjs/common';
import { DomainError } from '../../../shared/kernel/errors/domain-error.js';
import { CatalogService, type ProductListItem } from '../../catalog/index.js';
import {
  USER_COLLECTION_LIMITS,
  uniqueProductIds,
  type UserCollectionRow,
  type UserCollectionSummary,
  type UserCollectionView,
} from '../domain/user-collection.entity.js';
import { UserCollectionRepository } from '../domain/user-collection.repository.js';
import type {
  CreateUserCollectionBody,
  UpdateUserCollectionBody,
} from './dto/user-collection.dto.js';

/**
 * Персональные подборки покупателя (этап 3 «Кабинеты v1»). Подборки принадлежат только
 * текущему аккаунту; видимость товаров решает `catalog`, скрытые остаются в БД и просто
 * выпадают из ответа (как в избранном).
 */
@Injectable()
export class UserCollectionService {
  constructor(
    private readonly collections: UserCollectionRepository,
    private readonly catalog: CatalogService,
  ) {}

  /**
   * Список подборок; `productId` добавляет `hasProduct` — чекбоксы «В коллекцию» на PDP
   * обходятся без N+1: состав уже в строке (`items`).
   */
  async list(userId: string, productId?: string): Promise<UserCollectionSummary[]> {
    const rows = await this.collections.listByUser(userId);
    return Promise.all(rows.map((row) => this.toSummary(row, productId)));
  }

  async get(userId: string, id: string): Promise<UserCollectionView> {
    const row = await this.requireRow(userId, id);
    return this.toView(row);
  }

  async create(userId: string, body: CreateUserCollectionBody): Promise<UserCollectionSummary> {
    const count = await this.collections.countByUser(userId);
    if (count >= USER_COLLECTION_LIMITS.collections) {
      throw DomainError.conflict(
        'USER_COLLECTION_LIMIT',
        `Не больше ${USER_COLLECTION_LIMITS.collections} коллекций: удалите ненужные`,
        { limit: USER_COLLECTION_LIMITS.collections },
      );
    }
    const row = await this.collections.create(userId, {
      title: body.title,
      description: body.description ?? null,
    });
    return this.toSummary(row);
  }

  async update(
    userId: string,
    id: string,
    body: UpdateUserCollectionBody,
  ): Promise<UserCollectionSummary> {
    const updated = await this.collections.update(userId, id, {
      title: body.title,
      description: body.description,
    });
    if (!updated) {
      throw notFound();
    }
    return this.toSummary(updated);
  }

  async remove(userId: string, id: string): Promise<void> {
    const removed = await this.collections.remove(userId, id);
    if (!removed) {
      throw notFound();
    }
  }

  /**
   * Полная замена состава: новые товары должны быть видимыми, уже добавленный и позже
   * скрытый товар в списке остаётся (как в редакционных подборках).
   */
  async replaceItems(
    userId: string,
    id: string,
    productIds: readonly string[],
  ): Promise<UserCollectionView> {
    const row = await this.requireRow(userId, id);
    const ids = uniqueProductIds(productIds);
    if (ids.length > USER_COLLECTION_LIMITS.items) {
      throw tooManyItems();
    }

    const visible = await this.catalog.getListItemsByIds(ids);
    const visibleIds = new Set(visible.map((item) => item.id));
    const existingIds = new Set(row.items.map((item) => item.productId));
    const unavailable = ids.filter(
      (productId) => !visibleIds.has(productId) && !existingIds.has(productId),
    );
    if (unavailable.length > 0) {
      throw unavailableProduct(unavailable);
    }

    const updated = await this.collections.replaceItems(userId, id, ids);
    if (!updated) {
      throw notFound();
    }
    return this.toView(updated);
  }

  /** Идемпотентно: товар уже в коллекции — без изменений. */
  async addItem(userId: string, id: string, productId: string): Promise<void> {
    const row = await this.requireRow(userId, id);
    if (row.items.some((item) => item.productId === productId)) {
      return;
    }
    if (row.items.length >= USER_COLLECTION_LIMITS.items) {
      throw tooManyItems();
    }

    const visible = await this.catalog.getListItemsByIds([productId]);
    if (visible.length === 0) {
      throw unavailableProduct([productId]);
    }

    const updated = await this.collections.addItem(userId, id, productId);
    if (!updated) {
      throw notFound();
    }
  }

  /** Удаление отсутствующего товара — тоже `204`. */
  async removeItem(userId: string, id: string, productId: string): Promise<void> {
    const updated = await this.collections.removeItem(userId, id, productId);
    if (!updated) {
      throw notFound();
    }
  }

  private async requireRow(userId: string, id: string): Promise<UserCollectionRow> {
    const row = await this.collections.findById(userId, id);
    if (!row) {
      throw notFound();
    }
    return row;
  }

  /** Превью — первые видимые товары состава: `getListItemsByIds` сохраняет порядок. */
  private async toSummary(
    row: UserCollectionRow,
    productId?: string,
  ): Promise<UserCollectionSummary> {
    const items = await this.visibleItems(row);
    return {
      id: row.id,
      title: row.title,
      description: row.description,
      itemCount: row.items.length,
      preview: items.slice(0, USER_COLLECTION_LIMITS.preview),
      ...(productId === undefined
        ? {}
        : { hasProduct: row.items.some((item) => item.productId === productId) }),
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  private async toView(row: UserCollectionRow): Promise<UserCollectionView> {
    return {
      id: row.id,
      title: row.title,
      description: row.description,
      items: await this.visibleItems(row),
      itemCount: row.items.length,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  private visibleItems(row: UserCollectionRow): Promise<ProductListItem[]> {
    if (row.items.length === 0) {
      return Promise.resolve([]);
    }
    return this.catalog.getListItemsByIds(row.items.map((item) => item.productId));
  }
}

function notFound(): DomainError {
  return DomainError.notFound('USER_COLLECTION_NOT_FOUND', 'Коллекция не найдена');
}

function tooManyItems(): DomainError {
  return DomainError.conflict(
    'USER_COLLECTION_ITEMS_LIMIT',
    `В коллекции не может быть больше ${USER_COLLECTION_LIMITS.items} товаров`,
    { limit: USER_COLLECTION_LIMITS.items },
  );
}

function unavailableProduct(productIds: readonly string[]): DomainError {
  return DomainError.validation(
    'COLLECTION_PRODUCT_UNAVAILABLE',
    'Товар недоступен для подборки',
    { productIds: [...productIds] },
  );
}

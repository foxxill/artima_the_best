import { DomainError } from '../../../shared/kernel/errors/domain-error.js';
import type { SlugRules } from '../../../shared/kernel/slug.js';

/** Статус редакционной подборки: черновик виден только команде. */
export type CollectionStatus = 'DRAFT' | 'PUBLISHED';

/** Действия редактора со статусом подборки. */
export type CollectionAction = 'PUBLISH' | 'UNPUBLISH';

/** Лимит товаров в одной подборке (план «Демо v1», этап 7). */
export const MAX_COLLECTION_ITEMS = 24;

/** Правила адреса подборки: как у товара — 3–120 символов, fallback — `podborka`. */
export const COLLECTION_SLUG_RULES: SlugRules = {
  minLength: 3,
  maxLength: 120,
  fallback: 'podborka',
};

/** Ссылка на товар в составе подборки: порядок задаёт `position`. */
export interface CollectionItemLink {
  readonly productId: string;
  readonly position: number;
}

export interface Collection {
  readonly id: string;
  readonly slug: string;
  readonly title: string;
  readonly description: string;
  readonly status: CollectionStatus;
  readonly isSponsored: boolean;
  readonly position: number;
  readonly publishedAt: Date | null;
  /** Автор-куратор подборки (`PUB-16`, этап 4.5): подпись на странице подборки. */
  readonly curatorName: string | null;
  readonly createdByUserId: string;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface CollectionWithItems extends Collection {
  readonly items: readonly CollectionItemLink[];
}

/** Сводка публичного списка: состав отдаёт только карточка подборки. */
export interface CollectionSummary {
  readonly slug: string;
  readonly title: string;
  readonly description: string;
  readonly isSponsored: boolean;
  readonly position: number;
  readonly publishedAt: Date | null;
  readonly curatorName: string | null;
  /** Обложка подборки (`PUB-15`): фото первого видимого товара, `null` — товаров нет. */
  readonly coverUrl: string | null;
  readonly itemCount: number;
}

export interface CreateCollectionData {
  readonly slug: string;
  readonly title: string;
  readonly description: string;
  readonly isSponsored: boolean;
  readonly position: number;
  readonly curatorName: string | null;
  readonly createdByUserId: string;
}

/** `PATCH` подборки: slug не меняется, чтобы не ломать ссылки `/selects/:slug`. */
export interface UpdateCollectionData {
  readonly title?: string;
  readonly description?: string;
  readonly isSponsored?: boolean;
  readonly position?: number;
  readonly curatorName?: string | null;
}

export function toCollectionSummary(collection: CollectionWithItems): CollectionSummary {
  return {
    slug: collection.slug,
    title: collection.title,
    description: collection.description,
    isSponsored: collection.isSponsored,
    position: collection.position,
    publishedAt: collection.publishedAt,
    curatorName: collection.curatorName,
    coverUrl: null,
    itemCount: collection.items.length,
  };
}

/** Переходы статусов: `PUBLISHED → DRAFT` и обратно, повтор — `412 INVALID_STATUS_TRANSITION`. */
export function nextCollectionStatus(
  current: CollectionStatus,
  action: CollectionAction,
): CollectionStatus {
  if (action === 'PUBLISH') {
    if (current === 'PUBLISHED') {
      throw DomainError.precondition('INVALID_STATUS_TRANSITION', 'Подборка уже опубликована', {
        from: current,
        action,
      });
    }
    return 'PUBLISHED';
  }

  if (current === 'DRAFT') {
    throw DomainError.precondition(
      'INVALID_STATUS_TRANSITION',
      'Подборка ещё не опубликована',
      { from: current, action },
    );
  }
  return 'DRAFT';
}

/** Состав подборки: дубли схлопываются, больше 24 товаров — `422 COLLECTION_ITEMS_LIMIT`. */
export function normalizeItemIds(ids: readonly string[]): string[] {
  const unique = [...new Set(ids.map((id) => id.trim()).filter((id) => id.length > 0))];
  if (unique.length > MAX_COLLECTION_ITEMS) {
    throw DomainError.validation(
      'COLLECTION_ITEMS_LIMIT',
      `В подборке не больше ${MAX_COLLECTION_ITEMS} товаров`,
    );
  }
  return unique;
}
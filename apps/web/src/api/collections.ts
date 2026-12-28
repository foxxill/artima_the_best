import { apiRequest } from './client';
import type {
  AdminCollection,
  AdminSelection,
  CollectionDetail,
  CollectionSummary,
  CreateCollectionInput,
  CreateSelectionInput,
  ProductEditorialLabel,
  UpdateCollectionInput,
  UpdateSelectionInput,
} from './types';

/** Опубликованные подборки; `category` — фильтр по разделу (`PUB-15`, этап 4.5). */
export function listCollections(category?: string): Promise<CollectionSummary[]> {
  const query = category ? `?category=${encodeURIComponent(category)}` : '';
  return apiRequest<CollectionSummary[]>(`/collections${query}`);
}

export function getCollection(slug: string): Promise<CollectionDetail> {
  return apiRequest<CollectionDetail>(`/collections/${encodeURIComponent(slug)}`);
}

/** Метка редакции на PDP (`PDP-22`, этап 4.3): `collection: null` — товара нет в подборках. */
export function getProductEditorialLabel(productId: string): Promise<ProductEditorialLabel> {
  return apiRequest<ProductEditorialLabel>(
    `/collections/product/${encodeURIComponent(productId)}`,
  );
}

export function listAdminCollections(): Promise<AdminCollection[]> {
  return apiRequest<AdminCollection[]>('/admin/collections');
}

export function createCollection(input: CreateCollectionInput): Promise<AdminCollection> {
  return apiRequest<AdminCollection>('/admin/collections', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function updateCollection(
  id: string,
  input: UpdateCollectionInput,
): Promise<AdminCollection> {
  return apiRequest<AdminCollection>(`/admin/collections/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
}

export function replaceCollectionItems(
  id: string,
  productIds: readonly string[],
): Promise<AdminCollection> {
  return apiRequest<AdminCollection>(`/admin/collections/${encodeURIComponent(id)}/items`, {
    method: 'PUT',
    body: JSON.stringify({ productIds }),
  });
}

export function publishCollection(id: string): Promise<AdminCollection> {
  return apiRequest<AdminCollection>(`/admin/collections/${encodeURIComponent(id)}/publish`, {
    method: 'POST',
  });
}

export function unpublishCollection(id: string): Promise<AdminCollection> {
  return apiRequest<AdminCollection>(`/admin/collections/${encodeURIComponent(id)}/unpublish`, {
    method: 'POST',
  });
}

/** Метки «Выбор редакции» в админке (`ADM-26`, этап 4.5): все статусы. */
export function listAdminSelections(): Promise<AdminSelection[]> {
  return apiRequest<AdminSelection[]>('/admin/selections');
}

export function createSelection(input: CreateSelectionInput): Promise<AdminSelection> {
  return apiRequest<AdminSelection>('/admin/selections', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function updateSelection(
  id: string,
  input: UpdateSelectionInput,
): Promise<AdminSelection> {
  return apiRequest<AdminSelection>(`/admin/selections/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
}

/** Снятие метки: запись остаётся в истории со статусом `REVOKED`. */
export function revokeSelection(id: string): Promise<AdminSelection> {
  return apiRequest<AdminSelection>(`/admin/selections/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}
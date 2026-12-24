import { apiRequest } from './client';
import type {
  AdminCollection,
  CollectionDetail,
  CollectionSummary,
  CreateCollectionInput,
  UpdateCollectionInput,
} from './types';

export function listCollections(): Promise<CollectionSummary[]> {
  return apiRequest<CollectionSummary[]>('/collections');
}

export function getCollection(slug: string): Promise<CollectionDetail> {
  return apiRequest<CollectionDetail>(`/collections/${encodeURIComponent(slug)}`);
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
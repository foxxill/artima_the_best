import { apiRequest } from './client';
import type { UserCollectionSummary, UserCollectionView } from './types';

export interface UserCollectionInput {
  readonly title: string;
  readonly description?: string | null;
}

/**
 * Персональные подборки покупателя (этап 3 «Кабинеты v1»): только текущий аккаунт.
 * Скрытые товары не попадают в ответ, но остаются в составе.
 */
export function listUserCollections(productId?: string): Promise<UserCollectionSummary[]> {
  // `?product=` добавляет `hasProduct`: чекбоксы «В коллекцию» на карточке товара.
  const query = productId ? `?product=${encodeURIComponent(productId)}` : '';
  return apiRequest<UserCollectionSummary[]>(`/me/collections${query}`);
}

export function getUserCollection(id: string): Promise<UserCollectionView> {
  return apiRequest<UserCollectionView>(`/me/collections/${encodeURIComponent(id)}`);
}

export function createUserCollection(input: UserCollectionInput): Promise<UserCollectionSummary> {
  return apiRequest<UserCollectionSummary>('/me/collections', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function updateUserCollection(
  id: string,
  patch: Partial<UserCollectionInput>,
): Promise<UserCollectionSummary> {
  return apiRequest<UserCollectionSummary>(`/me/collections/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
}

export function deleteUserCollection(id: string): Promise<void> {
  return apiRequest<void>(`/me/collections/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

/** Полная замена состава: порядок массива = порядок в коллекции. */
export function replaceUserCollectionItems(
  id: string,
  productIds: readonly string[],
): Promise<UserCollectionView> {
  return apiRequest<UserCollectionView>(`/me/collections/${encodeURIComponent(id)}/items`, {
    method: 'PUT',
    body: JSON.stringify({ productIds }),
  });
}

export function addProductToUserCollection(id: string, productId: string): Promise<void> {
  return apiRequest<void>(
    `/me/collections/${encodeURIComponent(id)}/items/${encodeURIComponent(productId)}`,
    { method: 'PUT' },
  );
}

export function removeProductFromUserCollection(id: string, productId: string): Promise<void> {
  return apiRequest<void>(
    `/me/collections/${encodeURIComponent(id)}/items/${encodeURIComponent(productId)}`,
    { method: 'DELETE' },
  );
}

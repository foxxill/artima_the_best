import { apiRequest } from './client';
import type { ReviewResult } from './types';
import type {
  BulkProductsInput,
  BulkProductResult,
  CreateProductInput,
  SellerProduct,
  SellerVariant,
  UpdateProductInput,
} from './types';

export function listSellerProducts(): Promise<SellerProduct[]> {
  return apiRequest<SellerProduct[]>('/seller/products');
}

export function createProduct(body: CreateProductInput): Promise<SellerProduct> {
  return apiRequest<SellerProduct>('/seller/products', {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

/** Массовые действия (этап 6): пачка до 50 товаров, частичные ошибки — в `failed`. */
export function bulkUpdateProducts(input: BulkProductsInput): Promise<BulkProductResult> {
  return apiRequest<BulkProductResult>('/seller/products/bulk', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

/** Копия товара: новый черновик без остатка и истории (этап 6). */
export function duplicateProduct(productId: string): Promise<SellerProduct> {
  return apiRequest<SellerProduct>(
    `/seller/products/${encodeURIComponent(productId)}/duplicate`,
    { method: 'POST' },
  );
}

/** Отложенная публикация черновика (этап 7): ISO-дата с временной зоной. */
export function scheduleProductPublish(
  productId: string,
  publishAt: string,
): Promise<SellerProduct> {
  return apiRequest<SellerProduct>(
    `/seller/products/${encodeURIComponent(productId)}/schedule`,
    { method: 'POST', body: JSON.stringify({ publishAt }) },
  );
}

/** Снятие расписания: `204`, отсутствие даты — не ошибка. */
export function cancelProductSchedule(productId: string): Promise<void> {
  return apiRequest<void>(`/seller/products/${encodeURIComponent(productId)}/schedule`, {
    method: 'DELETE',
  });
}

export function publishProduct(productId: string): Promise<SellerProduct> {
  return apiRequest<SellerProduct>(`/seller/products/${encodeURIComponent(productId)}/publish`, {
    method: 'POST',
  });
}

/** Подача карточки на проверку (этапы 2.2–2.3): автопроверка и, при риске, очередь. */
export function submitProduct(productId: string): Promise<ReviewResult> {
  return apiRequest<ReviewResult>(`/seller/products/${encodeURIComponent(productId)}/submit`, {
    method: 'POST',
  });
}

export function unpublishProduct(productId: string): Promise<SellerProduct> {
  return apiRequest<SellerProduct>(`/seller/products/${encodeURIComponent(productId)}/unpublish`, {
    method: 'POST',
  });
}

export function archiveProduct(productId: string): Promise<SellerProduct> {
  return apiRequest<SellerProduct>(`/seller/products/${encodeURIComponent(productId)}/archive`, {
    method: 'POST',
  });
}

export function restoreProduct(productId: string): Promise<SellerProduct> {
  return apiRequest<SellerProduct>(`/seller/products/${encodeURIComponent(productId)}/restore`, {
    method: 'POST',
  });
}

/** Удаление черновика (этап 2.5): `204`; товар с заказами — `409 PRODUCT_HAS_ORDERS`. */
export function deleteProduct(productId: string): Promise<void> {
  return apiRequest<void>(`/seller/products/${encodeURIComponent(productId)}`, {
    method: 'DELETE',
  });
}

export function setProductVisibility(
  productId: string,
  isHidden: boolean,
): Promise<SellerProduct> {
  return apiRequest<SellerProduct>(
    `/seller/products/${encodeURIComponent(productId)}/visibility`,
    { method: 'PATCH', body: JSON.stringify({ isHidden }) },
  );
}

export function updateProduct(
  productId: string,
  body: UpdateProductInput,
): Promise<SellerProduct> {
  return apiRequest<SellerProduct>(`/seller/products/${encodeURIComponent(productId)}`, {
    method: 'PATCH',
    body: JSON.stringify(body),
  });
}

export interface AdjustStockBody {
  readonly stockQty: number | null;
  readonly note?: string;
}

export function adjustStock(
  productId: string,
  variantId: string,
  body: AdjustStockBody,
): Promise<SellerVariant> {
  return apiRequest<SellerVariant>(
    `/seller/products/${encodeURIComponent(productId)}/variants/${encodeURIComponent(variantId)}/stock`,
    { method: 'PATCH', body: JSON.stringify(body) },
  );
}

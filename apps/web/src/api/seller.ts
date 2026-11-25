import { apiRequest } from './client';
import type {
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

export function publishProduct(productId: string): Promise<SellerProduct> {
  return apiRequest<SellerProduct>(`/seller/products/${encodeURIComponent(productId)}/publish`, {
    method: 'POST',
  });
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

import { apiRequest } from './client';
import type { CartView } from './cart-types';

export function getCart(): Promise<CartView> {
  return apiRequest<CartView>('/cart');
}

export function addCartItem(variantId: string, qty: number): Promise<CartView> {
  return apiRequest<CartView>('/cart/items', {
    method: 'POST',
    body: JSON.stringify({ variantId, qty }),
  });
}

export function updateCartItemQty(itemId: string, qty: number): Promise<CartView> {
  return apiRequest<CartView>(`/cart/items/${encodeURIComponent(itemId)}`, {
    method: 'PATCH',
    body: JSON.stringify({ qty }),
  });
}

export function removeCartItem(itemId: string): Promise<CartView> {
  return apiRequest<CartView>(`/cart/items/${encodeURIComponent(itemId)}`, {
    method: 'DELETE',
  });
}

export function clearCart(): Promise<void> {
  return apiRequest<void>('/cart', { method: 'DELETE' });
}

/** Слияние гостевой корзины после входа (`CRT-05`). */
export function mergeCart(): Promise<CartView> {
  return apiRequest<CartView>('/cart/merge', { method: 'POST' });
}

/** Подтверждение новых цен (`E-04`): без `itemIds` — все позиции. */
export function confirmCartPrices(itemIds?: readonly string[]): Promise<CartView> {
  return apiRequest<CartView>('/cart/confirm-prices', {
    method: 'POST',
    body: JSON.stringify(itemIds ? { itemIds } : {}),
  });
}
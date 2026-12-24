import { apiRequest } from './client';
import type {
  CheckoutInput,
  CheckoutResponse,
  Order,
  PayResponse,
} from './orders-types';

export function createCheckout(
  input: CheckoutInput,
  idempotencyKey: string,
): Promise<CheckoutResponse> {
  return apiRequest<CheckoutResponse>('/checkout', {
    method: 'POST',
    headers: { 'Idempotency-Key': idempotencyKey },
    body: JSON.stringify(input),
  });
}

export function listOrders(): Promise<Order[]> {
  return apiRequest<Order[]>('/orders');
}

export function getOrder(orderId: string): Promise<Order> {
  return apiRequest<Order>(`/orders/${encodeURIComponent(orderId)}`);
}

export function payOrder(
  orderId: string,
  action: 'approve' | 'decline',
  idempotencyKey: string,
): Promise<PayResponse> {
  return apiRequest<PayResponse>(`/orders/${encodeURIComponent(orderId)}/pay`, {
    method: 'POST',
    headers: { 'Idempotency-Key': idempotencyKey },
    body: JSON.stringify({ action }),
  });
}

export function completeOrder(orderId: string): Promise<Order> {
  return apiRequest<Order>(`/orders/${encodeURIComponent(orderId)}/complete`, {
    method: 'POST',
  });
}

export function cancelOrder(orderId: string, reason?: string): Promise<Order> {
  return apiRequest<Order>(`/orders/${encodeURIComponent(orderId)}/cancel`, {
    method: 'POST',
    body: JSON.stringify({ reason }),
  });
}

export function listSellerOrders(): Promise<Order[]> {
  return apiRequest<Order[]>('/seller/orders');
}

export function getSellerOrder(orderId: string): Promise<Order> {
  return apiRequest<Order>(`/seller/orders/${encodeURIComponent(orderId)}`);
}

export function cancelSellerOrder(orderId: string, reason?: string): Promise<Order> {
  return apiRequest<Order>(`/seller/orders/${encodeURIComponent(orderId)}/cancel`, {
    method: 'POST',
    body: JSON.stringify({ reason }),
  });
}

export function shipOrder(
  orderId: string,
  input: { readonly carrierName?: string; readonly trackingNumber?: string },
): Promise<Order> {
  return apiRequest<Order>(`/seller/orders/${encodeURIComponent(orderId)}/ship`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
}
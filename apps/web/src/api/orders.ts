import { apiRequest } from './client';
import type {
  CheckoutInput,
  CheckoutResponse,
  ClaimOrdersResponse,
  GuestActionResponse,
  GuestOrderAction,
  Order,
  PayResponse,
  TrackLinkResponse,
  TrackedOrders,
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

/** Гостевой трекинг (`ORD-05`, этап 6.5): email + номер заказа → письмо со ссылкой. */
export function requestTrackLink(
  email: string,
  orderNumber: string,
): Promise<TrackLinkResponse> {
  return apiRequest<TrackLinkResponse>('/track/orders', {
    method: 'POST',
    body: JSON.stringify({ email, orderNumber }),
  });
}

/** Заказы по magic-link из письма (`PUB-28`). */
export function getTrackedOrders(token: string): Promise<TrackedOrders> {
  return apiRequest<TrackedOrders>(`/track/orders/${encodeURIComponent(token)}`);
}

/** Действие гостя по заказу: отмена до принятия брендом или сообщение о проблеме. */
export function guestOrderAction(
  orderId: string,
  input: { readonly token: string; readonly action: GuestOrderAction; readonly reason?: string },
): Promise<GuestActionResponse> {
  return apiRequest<GuestActionResponse>(`/orders/${encodeURIComponent(orderId)}/guest-actions`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

/** Привязка гостевых заказов к аккаунту после регистрации (`CRT-20`). */
export function claimOrders(token: string): Promise<ClaimOrdersResponse> {
  return apiRequest<ClaimOrdersResponse>('/auth/claim-orders', {
    method: 'POST',
    body: JSON.stringify({ token }),
  });
}
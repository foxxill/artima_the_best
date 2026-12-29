import { apiRequest } from './client';
import type {
  CheckoutContactInput,
  CheckoutPaymentInput,
  CheckoutSession,
  CheckoutShippingInput,
} from './checkout-types';

/** Checkout-сессия (этап 6.2): шаги `COM-02…COM-05` и резерв (6.3). */
export function openCheckoutSession(): Promise<CheckoutSession> {
  return apiRequest<CheckoutSession>('/checkout/session', { method: 'POST' });
}

export function updateCheckoutContact(input: CheckoutContactInput): Promise<CheckoutSession> {
  return apiRequest<CheckoutSession>('/checkout/session/contact', {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
}

export function updateCheckoutShipping(input: CheckoutShippingInput): Promise<CheckoutSession> {
  return apiRequest<CheckoutSession>('/checkout/session/shipping', {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
}

export function updateCheckoutPayment(input: CheckoutPaymentInput): Promise<CheckoutSession> {
  return apiRequest<CheckoutSession>('/checkout/session/payment', {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
}

export function getCheckoutReview(): Promise<CheckoutSession> {
  return apiRequest<CheckoutSession>('/checkout/session/review');
}

export function reserveCheckoutSession(): Promise<CheckoutSession> {
  return apiRequest<CheckoutSession>('/checkout/session/reserve', { method: 'POST' });
}

export function cancelCheckoutSession(): Promise<void> {
  return apiRequest<void>('/checkout/session', { method: 'DELETE' });
}

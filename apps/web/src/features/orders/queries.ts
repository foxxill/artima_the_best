import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  cancelCheckoutSession,
  openCheckoutSession,
  reserveCheckoutSession,
  updateCheckoutContact,
  updateCheckoutPayment,
  updateCheckoutShipping,
} from '../../api/checkout';
import type {
  CheckoutContactInput,
  CheckoutPaymentInput,
  CheckoutSession,
  CheckoutShippingInput,
} from '../../api/checkout-types';
import {
  cancelOrder,
  cancelSellerOrder,
  completeOrder,
  createCheckout,
  getOrder,
  getSellerOrder,
  listOrders,
  listSellerOrders,
  payOrder,
  shipOrder,
} from '../../api/orders';
import type { CheckoutInput } from '../../api/orders-types';
import { cartKey } from '../cart/queries';
import { recommendationsKey } from '../recommendations/queries';

export const ordersKey = ['orders'] as const;
export const sellerOrdersKey = ['seller-orders'] as const;
export const orderKey = (id: string) => ['order', id] as const;
export const sellerOrderKey = (id: string) => ['seller-order', id] as const;
export const checkoutSessionKey = ['checkout-session'] as const;

export function useOrders() {
  return useQuery({
    queryKey: ordersKey,
    queryFn: listOrders,
    retry: false,
  });
}

export function useSellerOrders(enabled = true) {
  return useQuery({
    queryKey: sellerOrdersKey,
    queryFn: listSellerOrders,
    enabled,
    retry: false,
  });
}

export function useOrder(id: string | undefined) {
  return useQuery({
    queryKey: orderKey(id ?? ''),
    queryFn: () => getOrder(id ?? ''),
    enabled: Boolean(id),
    retry: false,
  });
}

/** Детали заказа бренда: грузятся только при раскрытии карточки. */
export function useSellerOrder(id: string | undefined, enabled = true) {
  return useQuery({
    queryKey: sellerOrderKey(id ?? ''),
    queryFn: () => getSellerOrder(id ?? ''),
    enabled: Boolean(id) && enabled,
    retry: false,
  });
}

function useInvalidateOrders() {
  const client = useQueryClient();
  return async () => {
    await Promise.all([
      client.invalidateQueries({ queryKey: ordersKey }),
      client.invalidateQueries({ queryKey: sellerOrdersKey }),
      client.invalidateQueries({ queryKey: ['order'] }),
      client.invalidateQueries({ queryKey: ['seller-order'] }),
      client.invalidateQueries({ queryKey: recommendationsKey }),
    ]);
  };
}

export function useCheckout() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: { readonly body: CheckoutInput; readonly key: string }) =>
      createCheckout(input.body, input.key),
    onSuccess: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: cartKey }),
        client.invalidateQueries({ queryKey: ordersKey }),
        client.invalidateQueries({ queryKey: recommendationsKey }),
      ]);
    },
  });
}

/** Checkout-сессия (этап 6.2): открывается при входе на страницу оформления. */
export function useCheckoutSession() {
  return useQuery({
    queryKey: checkoutSessionKey,
    queryFn: openCheckoutSession,
    retry: false,
    staleTime: 0,
    gcTime: 0,
  });
}

function useSessionMutation<TInput>(
  mutationFn: (input: TInput) => Promise<CheckoutSession>,
) {
  const client = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: (session) => {
      client.setQueryData(checkoutSessionKey, session);
    },
  });
}

export function useCheckoutContact() {
  return useSessionMutation<CheckoutContactInput>(updateCheckoutContact);
}

export function useCheckoutShipping() {
  return useSessionMutation<CheckoutShippingInput>(updateCheckoutShipping);
}

export function useCheckoutPayment() {
  return useSessionMutation<CheckoutPaymentInput>(updateCheckoutPayment);
}

export function useCheckoutReserve() {
  return useSessionMutation<void>(() => reserveCheckoutSession());
}

export function useCancelCheckoutSession() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: cancelCheckoutSession,
    onSuccess: () => {
      client.removeQueries({ queryKey: checkoutSessionKey });
    },
  });
}

export function usePayOrder() {
  const invalidate = useInvalidateOrders();
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: {
      readonly orderId: string;
      readonly action: 'approve' | 'decline';
      readonly key: string;
    }) => payOrder(input.orderId, input.action, input.key),
    onSuccess: async () => {
      await Promise.all([
        invalidate(),
        client.invalidateQueries({ queryKey: cartKey }),
      ]);
    },
  });
}

export function useCompleteOrder() {
  const invalidate = useInvalidateOrders();
  return useMutation({
    mutationFn: completeOrder,
    onSuccess: invalidate,
  });
}

export function useCancelOrder() {
  const invalidate = useInvalidateOrders();
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: { readonly orderId: string; readonly reason?: string }) =>
      cancelOrder(input.orderId, input.reason),
    onSuccess: async () => {
      await Promise.all([
        invalidate(),
        client.invalidateQueries({ queryKey: cartKey }),
      ]);
    },
  });
}

/** Отмена заказа продавцом: идёт через seller-маршрут, чтобы вернуть остаток. */
export function useCancelSellerOrder() {
  const invalidate = useInvalidateOrders();
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: { readonly orderId: string; readonly reason?: string }) =>
      cancelSellerOrder(input.orderId, input.reason),
    onSuccess: async () => {
      await Promise.all([
        invalidate(),
        client.invalidateQueries({ queryKey: cartKey }),
      ]);
    },
  });
}

export function useShipOrder() {
  const invalidate = useInvalidateOrders();
  return useMutation({
    mutationFn: (input: {
      readonly orderId: string;
      readonly carrierName?: string;
      readonly trackingNumber?: string;
    }) => shipOrder(input.orderId, input),
    onSuccess: invalidate,
  });
}
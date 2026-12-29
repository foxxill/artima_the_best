import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  addCartItem,
  clearCart,
  confirmCartPrices,
  getCart,
  mergeCart,
  removeCartItem,
  updateCartItemQty,
} from '../../api/cart';
import { recommendationsKey } from '../recommendations/queries';

export const cartKey = ['cart'] as const;

/** Корзина работает и для гостя (cookie `guest_cart`), и для вошедшего (этап 6.1). */
export function useCart(enabled = true) {
  return useQuery({
    queryKey: cartKey,
    queryFn: getCart,
    enabled,
    retry: false,
  });
}

export interface AddToCartInput {
  readonly variantId: string;
  readonly qty?: number;
}

export function useAddToCart() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: AddToCartInput) => addCartItem(input.variantId, input.qty ?? 1),
    onSuccess: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: cartKey }),
        client.invalidateQueries({ queryKey: recommendationsKey }),
      ]);
    },
  });
}

export interface UpdateCartQtyInput {
  readonly itemId: string;
  readonly qty: number;
}

export function useUpdateCartQty() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: UpdateCartQtyInput) => updateCartItemQty(input.itemId, input.qty),
    onSuccess: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: cartKey }),
        client.invalidateQueries({ queryKey: recommendationsKey }),
      ]);
    },
  });
}

export function useRemoveCartItem() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: removeCartItem,
    onSuccess: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: cartKey }),
        client.invalidateQueries({ queryKey: recommendationsKey }),
      ]);
    },
  });
}

export function useClearCart() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: clearCart,
    onSuccess: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: cartKey }),
        client.invalidateQueries({ queryKey: recommendationsKey }),
      ]);
    },
  });
}

/** Слияние гостевой корзины после входа (`CRT-05`). */
export function useMergeCart() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: mergeCart,
    onSuccess: async (cart) => {
      client.setQueryData(cartKey, cart);
      await client.invalidateQueries({ queryKey: recommendationsKey });
    },
  });
}

/** Подтверждение новых цен (`E-04`). */
export function useConfirmCartPrices() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (itemIds?: readonly string[]) => confirmCartPrices(itemIds),
    onSuccess: (cart) => {
      client.setQueryData(cartKey, cart);
    },
  });
}
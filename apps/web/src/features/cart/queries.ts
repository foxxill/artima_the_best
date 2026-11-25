import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  addCartItem,
  clearCart,
  getCart,
  removeCartItem,
  updateCartItemQty,
} from '../../api/cart';

export const cartKey = ['cart'] as const;

export function useCart(enabled: boolean) {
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
      await client.invalidateQueries({ queryKey: cartKey });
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
      await client.invalidateQueries({ queryKey: cartKey });
    },
  });
}

export function useRemoveCartItem() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: removeCartItem,
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: cartKey });
    },
  });
}

export function useClearCart() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: clearCart,
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: cartKey });
    },
  });
}
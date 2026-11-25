import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createShop, getMyShop, updateMyShop } from '../../api/shops';
import {
  adjustStock,
  createProduct,
  listSellerProducts,
  publishProduct,
  updateProduct,
  type AdjustStockBody,
} from '../../api/seller';
import type { UpdateProductInput } from '../../api/types';

export const myShopKey = ['my-shop'] as const;
export const sellerProductsKey = ['seller-products'] as const;

export function useMyShop() {
  return useQuery({
    queryKey: myShopKey,
    queryFn: getMyShop,
    retry: false,
  });
}

export function useSellerProducts(enabled: boolean) {
  return useQuery({
    queryKey: sellerProductsKey,
    queryFn: listSellerProducts,
    enabled,
  });
}

export function useCreateShop() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: createShop,
    onSuccess: async () => {
      // Cookie уже перевыпущен сервером с ролью SELLER — обновляем и сессию, и мастерскую.
      await Promise.all([
        client.invalidateQueries({ queryKey: myShopKey }),
        client.invalidateQueries({ queryKey: ['session'] }),
      ]);
    },
  });
}

export function useUpdateMyShop() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: updateMyShop,
    onSuccess: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: myShopKey }),
        client.invalidateQueries({ queryKey: ['shop'] }),
      ]);
    },
  });
}

export function useCreateProduct() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: createProduct,
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: sellerProductsKey });
    },
  });
}

export function usePublishProduct() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: publishProduct,
    onSuccess: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: sellerProductsKey }),
        client.invalidateQueries({ queryKey: ['products'] }),
      ]);
    },
  });
}

export function useUpdateProduct() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: { readonly productId: string; readonly body: UpdateProductInput }) =>
      updateProduct(input.productId, input.body),
    onSuccess: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: sellerProductsKey }),
        client.invalidateQueries({ queryKey: ['products'] }),
        client.invalidateQueries({ queryKey: ['product'] }),
      ]);
    },
  });
}

export interface AdjustStockInput {
  readonly productId: string;
  readonly variantId: string;
  readonly body: AdjustStockBody;
}

export function useAdjustStock() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: AdjustStockInput) =>
      adjustStock(input.productId, input.variantId, input.body),
    onSuccess: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: sellerProductsKey }),
        client.invalidateQueries({ queryKey: ['products'] }),
        client.invalidateQueries({ queryKey: ['product'] }),
      ]);
    },
  });
}

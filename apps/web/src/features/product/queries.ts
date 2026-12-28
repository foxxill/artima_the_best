import { useQuery } from '@tanstack/react-query';
import { listProducts } from '../../api/catalog';
import { getProductEditorialLabel } from '../../api/collections';

/** Сколько товаров бренда показываем в блоке «Ещё от бренда» (`PDP-16`). */
const BRAND_PRODUCTS_LIMIT = 5;

/**
 * «Ещё от бренда» (`PDP-16`, этап 4.3): свежие товары бренда без текущего.
 * Лишний товар в лимите — запас, если текущий попадёт в выдачу.
 */
export function useBrandProducts(shopSlug: string, excludeProductId: string) {
  return useQuery({
    queryKey: ['brand-products', shopSlug, excludeProductId] as const,
    queryFn: async () => {
      const page = await listProducts({ shop: shopSlug, limit: BRAND_PRODUCTS_LIMIT });
      return page.items.filter((item) => item.id !== excludeProductId).slice(0, 4);
    },
    enabled: shopSlug !== '',
    retry: false,
    staleTime: 60_000,
  });
}

/** Метка редакции на PDP (`PDP-22`, этап 4.3): `null` — товара нет в подборках. */
export function useEditorialLabel(productId: string) {
  return useQuery({
    queryKey: ['editorial-label', productId] as const,
    queryFn: () => getProductEditorialLabel(productId),
    enabled: productId !== '',
    retry: false,
    staleTime: 60_000,
  });
}

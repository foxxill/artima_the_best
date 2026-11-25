import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { listCategories, listProducts } from '../../api/catalog';

export const categoriesKey = ['categories'] as const;

export function useCategories() {
  return useQuery({
    queryKey: categoriesKey,
    queryFn: listCategories,
    staleTime: 5 * 60_000,
  });
}

export interface CatalogFilters {
  readonly category?: string;
  readonly shop?: string;
  readonly minPriceMinor?: number;
  readonly maxPriceMinor?: number;
  readonly inStock: boolean;
}

const PAGE_SIZE = 12;

export function useProductList(filters: CatalogFilters, enabled = true) {
  return useInfiniteQuery({
    queryKey: ['products', filters] as const,
    queryFn: ({ pageParam }) =>
      listProducts({ ...filters, cursor: pageParam, limit: PAGE_SIZE }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    enabled,
  });
}

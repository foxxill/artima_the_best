import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { listCategories, listListings, listNewProducts, listProducts } from '../../api/catalog';
import type { AvailabilityMode, ListingSort } from '../../api/types';

export const categoriesKey = ['categories'] as const;

export function useCategories() {
  return useQuery({
    queryKey: categoriesKey,
    queryFn: listCategories,
    staleTime: 5 * 60_000,
  });
}

/** Фильтры листинга витрины (этап 4.2): всё, что отражается в адресе (`CAT-01`). */
export interface ListingFilters {
  readonly category?: string;
  readonly sub?: string;
  readonly tags?: readonly string[];
  readonly attributes?: Readonly<Record<string, readonly string[]>>;
  readonly brand?: string;
  readonly city?: string;
  readonly availability?: readonly AvailabilityMode[];
  readonly maxLeadDays?: number;
  readonly sort?: ListingSort;
  readonly minPriceMinor?: number;
  readonly maxPriceMinor?: number;
  readonly inStock?: boolean;
}

const PAGE_SIZE = 16;

/** Фильтры `GET /api/products`: витрина бренда, блоки главной и подборки. */
export interface CatalogFilters {
  readonly category?: string;
  readonly shop?: string;
  readonly tags?: readonly string[];
  readonly sort?: ListingSort;
  readonly minPriceMinor?: number;
  readonly maxPriceMinor?: number;
  readonly inStock: boolean;
}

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

/**
 * Листинг витрины (этап 4.2): подгрузка следующих страниц курсором без смены адреса
 * (`CAT-01`), счётчик и фасеты приходят с первой страницей.
 */
export function useListing(filters: ListingFilters, enabled = true) {
  return useInfiniteQuery({
    queryKey: ['listings', filters] as const,
    queryFn: ({ pageParam }) =>
      listListings({ ...filters, cursor: pageParam, limit: PAGE_SIZE }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    enabled,
  });
}

/**
 * «Новинки» (`PUB-13`, `CAT-13`, этап 4.5): тот же листинг с окном публикации 30 дней.
 * Отдельный ключ кеша: выдача `/new` не совпадает с общим листингом.
 */
export function useNewProducts(filters: ListingFilters, enabled = true) {
  return useInfiniteQuery({
    queryKey: ['new-products', filters] as const,
    queryFn: ({ pageParam }) =>
      listNewProducts({ ...filters, cursor: pageParam, limit: PAGE_SIZE }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    enabled,
  });
}

/**
 * Счётчики категорий для мега-меню (`NAV-01`): фасет листинга без фильтров.
 * Пустые подкатегории по ним скрываются; пока счётчиков нет — показываем всё дерево.
 */
export function useCategoryCounts() {
  return useQuery({
    queryKey: ['listings', 'category-counts'] as const,
    queryFn: async () => {
      const page = await listListings({ limit: 1 });
      return new Map(page.facets.categories.map((facet) => [facet.slug, facet.count]));
    },
    staleTime: 5 * 60_000,
  });
}

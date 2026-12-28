import { apiRequest } from './client';
import type {
  AdminCategory,
  ArchiveCard,
  AvailabilityMode,
  Category,
  CreateCategoryInput,
  ListingPage,
  ListingSort,
  ProductCard,
  ProductPage,
  UpdateCategoryInput,
} from './types';

export interface CatalogQuery {
  readonly category?: string;
  readonly shop?: string;
  /** OR-семантика: товар подходит, если есть хотя бы один тег. */
  readonly tags?: readonly string[];
  /**
   * Фильтры по характеристикам (этап 1.3): код определения → значения.
   * Уходят как повторяющиеся `attr[<код>]`; внутри кода — OR, между кодами — AND.
   */
  readonly attributes?: Readonly<Record<string, readonly string[]>>;
  readonly sort?: ListingSort;
  readonly minPriceMinor?: number;
  readonly maxPriceMinor?: number;
  readonly inStock?: boolean;
  readonly cursor?: string;
  readonly limit?: number;
}

export function listCategories(): Promise<Category[]> {
  return apiRequest<Category[]>('/categories');
}

/** Дерево категорий для админки (этап 4 «Демо v2», только `ADMIN`). */
export function listAdminCategories(): Promise<AdminCategory[]> {
  return apiRequest<AdminCategory[]>('/admin/categories');
}

export function createCategory(input: CreateCategoryInput): Promise<AdminCategory> {
  return apiRequest<AdminCategory>('/admin/categories', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

/** Переименование, перенос и порядок: `slug` категории не меняется. */
export function updateCategory(id: string, input: UpdateCategoryInput): Promise<AdminCategory> {
  return apiRequest<AdminCategory>(`/admin/categories/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
}

/** Удалить можно только пустую категорию; иначе `409 CATEGORY_NOT_EMPTY`. */
export function deleteCategory(id: string): Promise<void> {
  return apiRequest<void>(`/admin/categories/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export function listProducts(query: CatalogQuery = {}): Promise<ProductPage> {
  const params = new URLSearchParams();
  if (query.category) params.set('category', query.category);
  if (query.shop) params.set('shop', query.shop);
  if (query.tags && query.tags.length > 0) params.set('tags', query.tags.join(','));
  if (query.attributes) {
    // Каждое значение — отдельный `attr[<код>]`: сервер трактует повторы как OR.
    for (const [code, values] of Object.entries(query.attributes)) {
      for (const value of values) {
        if (value.length > 0) {
          params.append(`attr[${code}]`, value);
        }
      }
    }
  }
  if (query.sort && query.sort !== 'new') params.set('sort', query.sort);
  if (query.minPriceMinor !== undefined) params.set('minPriceMinor', String(query.minPriceMinor));
  if (query.maxPriceMinor !== undefined) params.set('maxPriceMinor', String(query.maxPriceMinor));
  if (query.inStock) params.set('inStock', 'true');
  if (query.cursor) params.set('cursor', query.cursor);
  if (query.limit !== undefined) params.set('limit', String(query.limit));

  const search = params.toString();
  return apiRequest<ProductPage>(`/products${search ? `?${search}` : ''}`);
}

/** Фильтры листинга витрины (этап 4.2, `CAT-01…CAT-06`). */
export interface ListingQuery {
  readonly category?: string;
  readonly sub?: string;
  /** OR-семантика: товар подходит, если есть хотя бы один тег. */
  readonly tags?: readonly string[];
  /** Характеристики: код определения → значения (`attr[<код>]`). */
  readonly attributes?: Readonly<Record<string, readonly string[]>>;
  readonly brand?: string;
  readonly city?: string;
  readonly availability?: readonly AvailabilityMode[];
  readonly maxLeadDays?: number;
  readonly sort?: ListingSort;
  readonly minPriceMinor?: number;
  readonly maxPriceMinor?: number;
  readonly inStock?: boolean;
  readonly cursor?: string;
  readonly limit?: number;
}

/**
 * Листинг витрины (этап 4.2): выдача, счётчик «N товаров» и фасеты одним запросом.
 * Любая комбинация фильтров воспроизводится по ссылке (`CAT-01`).
 */
export function listListings(query: ListingQuery = {}): Promise<ListingPage> {
  return apiRequest<ListingPage>(`/listings${listingSearch(query)}`);
}

/**
 * «Новинки» (`PUB-13`, `CAT-13`, этап 4.5): товары, опубликованные за 30 дней.
 * Фильтры и фасеты те же, что у листинга; сортировка по умолчанию — «Свежее».
 */
export function listNewProducts(query: ListingQuery = {}): Promise<ListingPage> {
  return apiRequest<ListingPage>(`/new${listingSearch(query)}`);
}

/** Query-строка листинга: одна сборка для `/listings` и `/new`. */
function listingSearch(query: ListingQuery): string {
  const params = new URLSearchParams();
  if (query.category) params.set('category', query.category);
  if (query.sub) params.set('sub', query.sub);
  if (query.tags && query.tags.length > 0) params.set('tags', query.tags.join(','));
  if (query.attributes) {
    for (const [code, values] of Object.entries(query.attributes)) {
      for (const value of values) {
        if (value.length > 0) {
          params.append(`attr[${code}]`, value);
        }
      }
    }
  }
  if (query.brand) params.set('brand', query.brand);
  if (query.city) params.set('city', query.city);
  if (query.availability && query.availability.length > 0) {
    params.set('availability', query.availability.join(','));
  }
  if (query.maxLeadDays !== undefined) params.set('maxLeadDays', String(query.maxLeadDays));
  if (query.sort && query.sort !== 'recommended') params.set('sort', query.sort);
  if (query.minPriceMinor !== undefined) params.set('minPriceMinor', String(query.minPriceMinor));
  if (query.maxPriceMinor !== undefined) params.set('maxPriceMinor', String(query.maxPriceMinor));
  if (query.inStock) params.set('inStock', 'true');
  if (query.cursor) params.set('cursor', query.cursor);
  if (query.limit !== undefined) params.set('limit', String(query.limit));

  const search = params.toString();
  return search ? `?${search}` : '';
}

export function getProductCard(shopSlug: string, productSlug: string): Promise<ProductCard> {
  return apiRequest<ProductCard>(
    `/shops/${encodeURIComponent(shopSlug)}/products/${encodeURIComponent(productSlug)}`,
  );
}

/** Карточка по id (этап 4.1): адрес `/p/{slug}-{id}` не несёт slug бренда. */
export function getProductCardById(productId: string): Promise<ProductCard> {
  return apiRequest<ProductCard>(`/products/${encodeURIComponent(productId)}`);
}

/** Архивная страница (`PUB-30`, этап 2.5): проданный или снятый с продажи товар. */
export function getArchiveCard(productId: string): Promise<ArchiveCard> {
  return apiRequest<ArchiveCard>(`/archive/${encodeURIComponent(productId)}`);
}

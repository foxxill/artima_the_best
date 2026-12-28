import { useQuery } from '@tanstack/react-query';
import { getProductCard, getProductCardById } from '../../api/catalog';

export interface ProductRef {
  /** id товара из адреса `/p/{slug}-{id}` (этап 4.1). */
  readonly productId: string | null;
  /** Старый адрес `/shops/{shopSlug}/products/{slug}` живёт алиасом. */
  readonly shopSlug?: string | null;
  readonly productSlug?: string | null;
}

/**
 * Карточка товара по id (новый адрес) или по бренду и slug (старый адрес-алиас).
 * Ключ кэша один на товар: после канонического редиректа запрос не повторяется.
 */
export function useProductCard({ productId, shopSlug, productSlug }: ProductRef) {
  const legacyKey = `${shopSlug ?? ''}/${productSlug ?? ''}`;
  return useQuery({
    queryKey: ['product', productId ? `id:${productId}` : legacyKey],
    queryFn: () =>
      productId
        ? getProductCardById(productId)
        : getProductCard(shopSlug ?? '', productSlug ?? ''),
    enabled: Boolean(productId || (shopSlug && productSlug)),
    retry: false,
  });
}
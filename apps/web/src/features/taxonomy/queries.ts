import { useQuery } from '@tanstack/react-query';
import { getTaxonomy } from '../../api/taxonomy';

export const taxonomyKey = ['taxonomy'] as const;

/**
 * Живой словарь характеристик (этап 1.2): редактор товара берёт отсюда применимые
 * определения, подсказки об обязательных полях и названия значений справочника.
 */
export function useTaxonomy(enabled = true) {
  return useQuery({
    queryKey: taxonomyKey,
    queryFn: getTaxonomy,
    enabled,
    staleTime: 5 * 60_000,
  });
}

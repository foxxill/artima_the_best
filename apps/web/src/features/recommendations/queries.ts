import { useQuery } from '@tanstack/react-query';
import { getRecommendations } from '../../api/recommendations';

export const recommendationsKey = ['recommendations'] as const;

/**
 * Рекомендации нужны только вошедшему (аноним получает 401).
 * `staleTime: 0`: после просмотров/корзины блок должен обновиться при возврате на главную.
 */
export function useRecommendations(enabled: boolean) {
  return useQuery({
    queryKey: recommendationsKey,
    queryFn: getRecommendations,
    enabled,
    retry: false,
  });
}
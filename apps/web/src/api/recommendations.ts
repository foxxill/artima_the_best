import { apiRequest } from './client';
import type { SearchItem } from './search-types';

export interface RecommendationsResponse {
  readonly items: readonly SearchItem[];
  /** `true` — истории/векторов нет, показано популярное. */
  readonly degraded: boolean;
}

export function getRecommendations(): Promise<RecommendationsResponse> {
  return apiRequest<RecommendationsResponse>('/recommendations');
}
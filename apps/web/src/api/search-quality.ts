import { apiRequest } from './client';
import type {
  GoldenQuery,
  GoldenQueryInput,
  SearchQualitySnapshot,
  SearchQualityView,
  SearchSynonym,
  SearchSynonymInput,
} from './search-types';

/**
 * Консоль качества поиска (`ADM-33`, `AI-A04`, этап 5.3): метрики периода,
 * срезы для сравнения версий ранжирования, golden set и словарь синонимов.
 * Доступ — `ADMIN` и `EDITOR`.
 */
export function getSearchQuality(days = 30): Promise<SearchQualityView> {
  return apiRequest<SearchQualityView>(`/admin/search-quality?days=${String(days)}`);
}

/** Срез периода с `NDCG@10` на golden set: с ним сравнивают следующую версию. */
export function createSearchQualitySnapshot(days = 30): Promise<SearchQualitySnapshot> {
  return apiRequest<SearchQualitySnapshot>(`/admin/search-quality/snapshots?days=${String(days)}`, {
    method: 'POST',
  });
}

export function listGoldenQueries(): Promise<GoldenQuery[]> {
  return apiRequest<GoldenQuery[]>('/admin/search-quality/golden');
}

/** Разметка golden set: запросы добавляются и обновляются по тексту запроса. */
export function putGoldenQueries(items: readonly GoldenQueryInput[]): Promise<GoldenQuery[]> {
  return apiRequest<GoldenQuery[]>('/admin/search-quality/golden', {
    method: 'PUT',
    body: JSON.stringify({ items }),
  });
}

export function listSearchSynonyms(): Promise<SearchSynonym[]> {
  return apiRequest<SearchSynonym[]>('/admin/search-quality/synonyms');
}

/** Правка словаря синонимов: термины нормализует сервер. */
export function putSearchSynonyms(items: readonly SearchSynonymInput[]): Promise<SearchSynonym[]> {
  return apiRequest<SearchSynonym[]>('/admin/search-quality/synonyms', {
    method: 'PUT',
    body: JSON.stringify({ items }),
  });
}

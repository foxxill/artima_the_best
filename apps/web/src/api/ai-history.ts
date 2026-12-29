import { apiRequest } from './client';

/** Признак кадра референса в истории AI (`AI-F17`, этап 5.4). */
export interface AiHistoryFeature {
  readonly code: string;
  readonly name: string;
  readonly value: string;
}

/** Элемент истории AI: текстовый запрос или референс визуального поиска. */
export interface AiHistoryItem {
  readonly id: string;
  readonly kind: 'QUERY' | 'IMAGE';
  readonly createdAt: string;
  readonly query?: string;
  readonly normalized?: string;
  readonly intent?: 'PRODUCT' | 'BRAND' | 'MATERIAL' | 'GIFT' | 'INFO';
  readonly refId?: string;
  readonly features?: readonly AiHistoryFeature[];
  readonly expiresAt?: string;
}

/** История AI пользователя (`GET /api/me/ai-history`, `ACC-22`, этап 5.4). */
export interface AiHistoryView {
  readonly items: readonly AiHistoryItem[];
  /** Согласие на обучение моделей (`ACC-20`): по умолчанию выключено. */
  readonly aiTrainingOptIn: boolean;
  readonly retentionDays: { readonly queries: number; readonly images: number };
}

export function getAiHistory(): Promise<AiHistoryView> {
  return apiRequest<AiHistoryView>('/me/ai-history');
}

/** Удаление всей истории: запросы, референсы, файлы и векторы. */
export function deleteAiHistory(): Promise<void> {
  return apiRequest<void>('/me/ai-history', { method: 'DELETE' });
}

/** Удаление одного элемента; чужой или неизвестный — `404 AI_HISTORY_NOT_FOUND`. */
export function deleteAiHistoryItem(id: string): Promise<void> {
  return apiRequest<void>(`/me/ai-history/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

/** Согласие на обучение моделей (`ACC-20`): opt-in, по умолчанию выключен. */
export function setAiTrainingOptIn(
  optIn: boolean,
): Promise<{ readonly aiTrainingOptIn: boolean }> {
  return apiRequest<{ readonly aiTrainingOptIn: boolean }>('/me/privacy/ai-training', {
    method: 'PATCH',
    body: JSON.stringify({ optIn }),
  });
}

import type { ImageFeature } from './image-features.js';
import type { SearchItem } from './search-result.entity.js';

/** Статус референса (`ai.ImageReference.status`, этап 5.2). */
export type ImageReferenceStatus = 'PENDING' | 'READY' | 'REJECTED' | 'DELETED';

/**
 * Владелец референса: вошедший пользователь или гостевая сессия.
 * Ровно одно из полей — это же проверяет CHECK `ImageReference_owner_chk`.
 */
export interface ImageReferenceOwner {
  readonly userId?: string;
  readonly guestSessionId?: string;
}

/** Область интереса на фото: доли кадра 0…1 (этап 5.2, `AI-03`). */
export interface ImageCrop {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** Сохранённый референс: вектор читается из `ai.ImageReference.embedding`. */
export interface ImageReferenceRecord {
  readonly id: string;
  readonly userId: string | null;
  readonly guestSessionId: string | null;
  readonly mediaId: string;
  readonly model: string;
  readonly features: readonly ImageFeature[];
  readonly status: ImageReferenceStatus;
  readonly expiresAt: Date;
  readonly vector: readonly number[] | null;
}

export interface SaveImageReferenceInput {
  readonly owner: ImageReferenceOwner;
  readonly mediaId: string;
  readonly model: string;
  readonly vector: readonly number[] | null;
  readonly features: readonly ImageFeature[];
  readonly expiresAt: Date;
}

/** Истёкший референс для maintenance-воркера: строка и её файл. */
export interface ExpiredImageReference {
  readonly id: string;
  readonly mediaId: string;
}

/**
 * Ответ визуального поиска (`AI-F05`, `AI-03`, этап 5.2): признаки кадра
 * («предположительно») и товары, похожие на фото.
 */
export interface VisualSearchResult {
  readonly refId: string;
  readonly status: ImageReferenceStatus;
  readonly features: readonly ImageFeature[];
  readonly items: readonly SearchItem[];
  /** `true` — вектор недоступен, выдача построена по словам (FTS). */
  readonly degraded: boolean;
  readonly expiresAt: Date;
}

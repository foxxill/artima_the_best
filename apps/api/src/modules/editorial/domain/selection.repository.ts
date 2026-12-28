import type {
  CreateSelectionData,
  EditorialSelection,
  EditorialSelectionTarget,
  UpdateSelectionData,
} from './selection.entity.js';

export abstract class SelectionRepository {
  /** Все метки для админки: активные первыми, затем по сроку. */
  abstract listAll(): Promise<EditorialSelection[]>;

  abstract findById(id: string): Promise<EditorialSelection | null>;

  /** Активная метка объекта (по статусу, без проверки срока): дубль — `409`. */
  abstract findActiveByTarget(
    targetType: EditorialSelectionTarget,
    targetId: string,
  ): Promise<EditorialSelection | null>;

  /** Активные метки по списку объектов: метки листинга и PDP (`CAT-08`). */
  abstract findActiveByTargets(
    targetType: EditorialSelectionTarget,
    targetIds: readonly string[],
  ): Promise<EditorialSelection[]>;

  /** Занятый активный объект — `409 SELECTION_ALREADY_ACTIVE`. */
  abstract create(data: CreateSelectionData): Promise<EditorialSelection>;

  /** `null` — метки нет. */
  abstract update(id: string, data: UpdateSelectionData): Promise<EditorialSelection | null>;

  /** Отзыв редактором: `ACTIVE → REVOKED` с датой; `null` — метки нет. */
  abstract revoke(id: string, revokedAt: Date): Promise<EditorialSelection | null>;

  /** Снять просроченные (`ACTIVE` с `expiresAt <= now`): возвращает снятые метки. */
  abstract expireDue(now: Date): Promise<EditorialSelection[]>;
}

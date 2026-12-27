/** Причина модерации из словаря `catalog.ModerationReason` (этап 2.3, `ADM-07`). */
export interface ModerationReason {
  readonly code: string;
  readonly label: string;
  /** Поле карточки, к которому относится причина; `null` — общая причина решения. */
  readonly field: string | null;
}

/**
 * Словарь причин модерации: коды — данные, тексты правит админка (сейчас — миграция).
 * Проверка причин идёт по кодам; `listActive` отдаёт активные пары «код — подпись».
 */
export abstract class ModerationReasonRepository {
  abstract listActive(): Promise<ModerationReason[]>;
}

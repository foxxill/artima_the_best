/** Причина решения по заявке из словаря (этап 3.2, ADF-02). */
export interface ApplicationReason {
  readonly id: string;
  readonly code: string;
  readonly label: string;
  /** Действие, для которого уместна причина; `null` — для любого решения. */
  readonly action: string | null;
  readonly isActive: boolean;
}

/** Словарь внутренних причин: коды проверяет домен, подписи показывает админка. */
export abstract class ApplicationReasonRepository {
  abstract listActive(): Promise<ApplicationReason[]>;

  abstract findByCode(code: string): Promise<ApplicationReason | null>;
}

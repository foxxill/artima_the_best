/** Внутренняя заметка staff о бренде (этап 3.2, ADF-03): бренду не показывается. */
export interface BrandNote {
  readonly id: string;
  readonly shopId: string;
  readonly authorUserId: string;
  readonly body: string;
  readonly createdAt: Date;
}

export interface CreateBrandNoteData {
  readonly shopId: string;
  readonly authorUserId: string;
  readonly body: string;
}

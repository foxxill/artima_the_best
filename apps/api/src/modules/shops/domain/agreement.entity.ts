/** Версия договора продавца (этап 3.3, `STF-05`, `STU-33`): текст и дата публикации. */
export interface AgreementDocument {
  readonly id: string;
  readonly version: string;
  readonly title: string;
  readonly body: string;
  /** Черновик до юридического утверждения (`D-03`): в интерфейсе помечается «проект». */
  readonly isDraft: boolean;
  readonly isActive: boolean;
  readonly publishedAt: Date;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

/** Принятие договора брендом: одна запись на бренд и версию. */
export interface SellerAgreement {
  readonly id: string;
  readonly shopId: string;
  readonly documentId: string;
  readonly version: string;
  readonly acceptedByUserId: string;
  readonly acceptedAt: Date;
}

export interface AcceptAgreementInput {
  readonly shopId: string;
  readonly documentId: string;
  readonly version: string;
  readonly acceptedByUserId: string;
}

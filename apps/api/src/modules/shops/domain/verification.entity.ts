/** Проверка KYC/KYB бренда (этап 3.3, `STF-04`): статус ведёт провайдер. */
export const VERIFICATION_STATUSES = ['PENDING', 'VERIFIED', 'REJECTED'] as const;

export type VerificationStatus = (typeof VERIFICATION_STATUSES)[number];

export const VERIFICATION_DOCUMENT_STATUSES = [
  'REQUIRED',
  'UPLOADED',
  'ACCEPTED',
  'REJECTED',
] as const;

export type VerificationDocumentStatus = (typeof VERIFICATION_DOCUMENT_STATUSES)[number];

/** Требуемый провайдером документ и его статус. */
export interface VerificationDocument {
  readonly code: string;
  readonly title: string;
  readonly status: VerificationDocumentStatus;
}

/** Проверка бренда: одна на бренд, история статусов не ведётся (её хранит провайдер). */
export interface VerificationCase {
  readonly id: string;
  readonly shopId: string;
  readonly status: VerificationStatus;
  readonly provider: string;
  readonly providerReference: string | null;
  readonly documents: readonly VerificationDocument[];
  readonly startedAt: Date;
  readonly reviewedAt: Date | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface SaveVerificationCaseInput {
  readonly shopId: string;
  readonly status: VerificationStatus;
  readonly provider: string;
  readonly providerReference: string | null;
  readonly documents: readonly VerificationDocument[];
  readonly startedAt: Date;
  readonly reviewedAt: Date | null;
}

/** Документы из JSON `VerificationCase.documents`: чужая форма отбрасывается. */
export function parseVerificationDocuments(value: unknown): VerificationDocument[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const documents: VerificationDocument[] = [];
  for (const item of value) {
    if (!item || typeof item !== 'object') {
      continue;
    }
    const record = item as Record<string, unknown>;
    if (
      typeof record.code === 'string' &&
      typeof record.title === 'string' &&
      typeof record.status === 'string' &&
      (VERIFICATION_DOCUMENT_STATUSES as readonly string[]).includes(record.status)
    ) {
      documents.push({
        code: record.code,
        title: record.title,
        status: record.status as VerificationDocumentStatus,
      });
    }
  }
  return documents;
}

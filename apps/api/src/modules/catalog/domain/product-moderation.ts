import { DomainError } from '../../../shared/kernel/errors/domain-error.js';
import type { ProductModerationAction } from './product.entity.js';

export interface ProductModerationNotes {
  readonly internalReason?: string | null;
  readonly publicMessage?: string | null;
}

/**
 * Пояснения модератора товара (этап 4 «Демо v1»): внутренняя причина нужна для
 * любого решения, публичное сообщение — только при скрытии, его видит бренд.
 */
export function assertProductModerationNotes(
  action: ProductModerationAction,
  notes: ProductModerationNotes,
): void {
  if (!hasText(notes.internalReason)) {
    throw DomainError.validation(
      'MODERATION_REASON_REQUIRED',
      'Укажите внутреннюю причину решения',
      { action },
    );
  }
  if (action === 'HIDE' && !hasText(notes.publicMessage)) {
    throw DomainError.validation(
      'MODERATION_MESSAGE_REQUIRED',
      'Укажите сообщение для бренда',
      { action },
    );
  }
}

function hasText(value: string | null | undefined): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

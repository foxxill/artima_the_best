import { Inject, Injectable } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../../../shared/kernel/config/index.js';
import type { VerificationDocument } from '../domain/verification.entity.js';
import {
  VerificationProvider,
  type VerificationMode,
  type VerificationRefreshInput,
  type VerificationSnapshot,
  type VerificationStartInput,
} from '../domain/ports/verification-provider.port.js';

/** Документы, которые запрашивает заглушка KYC/KYB: реальный провайдер заменит список (`D-09`). */
const REQUIRED_DOCUMENTS: readonly { readonly code: string; readonly title: string }[] = [
  { code: 'IDENTITY', title: 'Документ, удостоверяющий личность' },
  { code: 'BUSINESS', title: 'Регистрационные данные (ИНН/ОГРН)' },
];

/**
 * Заглушка KYC/KYB (`ST-03`, этап 3.3): документы не проверяются, статус меняется
 * по режиму. `auto` подтверждает сразу, `manual` ждёт решения в кабинете бренда
 * (`POST /api/studio/verification/refresh` с `action`). Провайдер в БД всегда `fake`.
 */
@Injectable()
export class FakeVerificationProvider extends VerificationProvider {
  readonly name = 'fake';

  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {
    super();
  }

  get mode(): VerificationMode {
    return this.config.VERIFICATION_FAKE_MODE;
  }

  async start(input: VerificationStartInput): Promise<VerificationSnapshot> {
    const auto = this.mode === 'auto';
    return {
      providerReference: `fake-verification-${input.shopId}`,
      status: auto ? 'VERIFIED' : 'PENDING',
      documents: documents(auto ? 'ACCEPTED' : 'REQUIRED'),
    };
  }

  async refresh(input: VerificationRefreshInput): Promise<VerificationSnapshot> {
    const reference = input.providerReference ?? `fake-verification-${input.shopId}`;
    if (this.mode === 'auto') {
      return { providerReference: reference, status: 'VERIFIED', documents: documents('ACCEPTED') };
    }
    if (input.action === 'approve') {
      return { providerReference: reference, status: 'VERIFIED', documents: documents('ACCEPTED') };
    }
    if (input.action === 'decline') {
      return { providerReference: reference, status: 'REJECTED', documents: documents('REJECTED') };
    }
    // Без решения провайдера статус не меняется: документы ждут проверки.
    const status = input.currentStatus === 'VERIFIED' ? 'ACCEPTED' : 'REQUIRED';
    return { providerReference: reference, status: input.currentStatus, documents: documents(status) };
  }
}

function documents(
  status: VerificationDocument['status'],
): VerificationDocument[] {
  return REQUIRED_DOCUMENTS.map((document) => ({ ...document, status }));
}

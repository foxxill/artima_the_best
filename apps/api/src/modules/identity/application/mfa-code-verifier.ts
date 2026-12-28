import { Injectable } from '@nestjs/common';
import { AccountRepository } from '../domain/account.repository.js';
import { MfaSecretCipher } from '../domain/ports/mfa-secret-cipher.js';
import { hashRecoveryCode, isRecoveryCode, normalizeRecoveryCode } from '../domain/recovery-code.js';
import { verifyTotp } from '../domain/totp.js';

/**
 * Проверка второго фактора (этап 3.5): сначала код из приложения (окно ±30 секунд),
 * затем резервный код — он списывается атомарно и второй раз не сработает.
 * Общий шаг для входа с 2FA и отключения проверки.
 */
@Injectable()
export class MfaCodeVerifier {
  constructor(
    private readonly accounts: AccountRepository,
    private readonly cipher: MfaSecretCipher,
  ) {}

  async verify(accountId: string, secretEnc: string, code: string): Promise<boolean> {
    if (this.verifyTotpCode(secretEnc, code)) {
      return true;
    }

    const normalized = normalizeRecoveryCode(code);
    if (!isRecoveryCode(normalized)) {
      return false;
    }
    return this.accounts.consumeRecoveryCode(accountId, hashRecoveryCode(normalized), new Date());
  }

  /** Проверка только TOTP: на шаге включения резервных кодов ещё нет. */
  verifyTotpCode(secretEnc: string, code: string): boolean {
    try {
      return verifyTotp(this.cipher.decrypt(secretEnc), code);
    } catch {
      // Повреждённый шифртекст или другой ключ шифрования — код не может считаться верным.
      return false;
    }
  }
}
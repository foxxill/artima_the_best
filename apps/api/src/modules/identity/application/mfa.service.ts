import { Inject, Injectable } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../../../shared/kernel/config/index.js';
import { DomainError } from '../../../shared/kernel/errors/domain-error.js';
import { AccountRepository } from '../domain/account.repository.js';
import type { Account, AccountMfaState } from '../domain/account.entity.js';
import { isMfaEnforced } from '../domain/mfa-policy.js';
import { MfaSecretCipher } from '../domain/ports/mfa-secret-cipher.js';
import { generateRecoveryCodes, hashRecoveryCode } from '../domain/recovery-code.js';
import { buildOtpAuthUri, generateTotpSecret } from '../domain/totp.js';
import { MfaCodeVerifier } from './mfa-code-verifier.js';

export interface MfaStatusView {
  readonly enabled: boolean;
  /** Роль аккаунта в `MFA_ENFORCED_ROLES`: 2FA обязательна (`D-16`). */
  readonly required: boolean;
  /** Сколько резервных кодов ещё не использовано. */
  readonly recoveryCodesLeft: number;
  readonly requiredAt: Date | null;
}

export interface MfaSetupView {
  readonly secret: string;
  /** `otpauth://`-строка для QR и ручного ввода в приложении-аутентификаторе. */
  readonly otpauthUri: string;
}

export interface MfaEnabledView {
  /** Резервные коды показываются один раз: в БД остаются только их хеши. */
  readonly recoveryCodes: readonly string[];
}

/**
 * Двухфакторная проверка аккаунта (этап 3.5, `ACCF-04`): подключение приложения
 * (`setup` → `verify`), отключение по действующему коду и статус для `/auth/me`.
 * Секрет хранится только шифртекстом, резервные коды — только хешами.
 */
@Injectable()
export class MfaService {
  constructor(
    private readonly accounts: AccountRepository,
    private readonly cipher: MfaSecretCipher,
    private readonly codes: MfaCodeVerifier,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  /** Требование 2FA по ролям: список ролей задаёт `MFA_ENFORCED_ROLES` (`D-16`). */
  isRequired(roles: readonly string[]): boolean {
    return isMfaEnforced(roles, this.config.MFA_ENFORCED_ROLES);
  }

  async status(account: Account): Promise<MfaStatusView> {
    const state = await this.accounts.findMfaState(account.id);
    return {
      enabled: state?.enabled ?? false,
      required: this.isRequired(account.roles),
      recoveryCodesLeft: state?.recoveryCodesLeft ?? 0,
      requiredAt: account.mfaRequiredAt,
    };
  }

  /** Новый секрет и `otpauth://`-ссылка; 2FA включится только после кода из `verify`. */
  async setup(accountId: string, email: string): Promise<MfaSetupView> {
    const state = await this.requireState(accountId);
    if (state.enabled) {
      throw DomainError.conflict('MFA_ALREADY_ENABLED', 'Двухфакторная проверка уже включена');
    }

    const secret = generateTotpSecret();
    await this.accounts.savePendingTotpSecret(accountId, this.cipher.encrypt(secret));
    return { secret, otpauthUri: buildOtpAuthUri({ secret, email }) };
  }

  /** Подтверждение секрета кодом: включает 2FA и выдаёт резервные коды (один раз). */
  async verify(accountId: string, code: string): Promise<MfaEnabledView> {
    const state = await this.requireState(accountId);
    if (state.enabled) {
      throw DomainError.conflict('MFA_ALREADY_ENABLED', 'Двухфакторная проверка уже включена');
    }
    if (!state.secretEnc) {
      throw DomainError.conflict('MFA_NOT_STARTED', 'Сначала начните подключение 2FA');
    }
    if (!this.codes.verifyTotpCode(state.secretEnc, code)) {
      await this.accounts.recordMfaEvent(accountId, 'MFA_FAILED');
      throw DomainError.unauthorized('MFA_CODE_INVALID', 'Неверный код из приложения');
    }

    const recoveryCodes = generateRecoveryCodes();
    await this.accounts.enableMfa(accountId, new Date(), recoveryCodes.map(hashRecoveryCode));
    return { recoveryCodes };
  }

  /** Отключение по действующему коду (TOTP или резервный); обязательную 2FA снять нельзя. */
  async disable(accountId: string, roles: readonly string[], code: string): Promise<void> {
    const state = await this.requireState(accountId);
    if (!state.enabled || !state.secretEnc) {
      throw DomainError.conflict('MFA_NOT_ENABLED', 'Двухфакторная проверка не включена');
    }
    if (this.isRequired(roles)) {
      throw DomainError.conflict(
        'MFA_DISABLE_FORBIDDEN',
        'Для вашей роли двухфакторная проверка обязательна',
      );
    }
    if (!(await this.codes.verify(accountId, state.secretEnc, code))) {
      await this.accounts.recordMfaEvent(accountId, 'MFA_FAILED');
      throw DomainError.unauthorized('MFA_CODE_INVALID', 'Неверный код подтверждения');
    }

    await this.accounts.disableMfa(accountId, new Date());
  }

  private async requireState(accountId: string): Promise<AccountMfaState> {
    const state = await this.accounts.findMfaState(accountId);
    if (!state) {
      throw DomainError.notFound('ACCOUNT_NOT_FOUND', 'Аккаунт не найден');
    }
    return state;
  }
}
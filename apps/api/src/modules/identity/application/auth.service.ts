import { Inject, Injectable } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../../../shared/kernel/config/index.js';
import { DomainError } from '../../../shared/kernel/errors/domain-error.js';
import type { Result } from '../../../shared/kernel/result.js';
import { AccountRepository } from '../domain/account.repository.js';
import type { Account, Role, StaffRole } from '../domain/account.entity.js';
import type { AuthUser } from '../domain/auth-user.js';
import { isMfaEnforced } from '../domain/mfa-policy.js';
import { TokenIssuer } from '../domain/ports/token-issuer.js';
import type { AuthResult } from './auth-result.js';
import { RegisterUseCase } from './register.use-case.js';

/** Публичный API модуля `identity` для остальных модулей (MVP §4). */
@Injectable()
export class AuthService {
  constructor(
    private readonly accounts: AccountRepository,
    private readonly tokens: TokenIssuer,
    private readonly registration: RegisterUseCase,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  getAccount(accountId: string): Promise<Account | null> {
    return this.accounts.findById(accountId);
  }

  /**
   * Согласие на обучение моделей (этап 5.4, `ACC-20`, §6.4): явный выбор пользователя,
   * а без него — значение по умолчанию из конфига (`AI_TRAINING_OPT_IN_DEFAULT`, `false`).
   */
  async getAiTrainingOptIn(accountId: string): Promise<boolean> {
    const stored = await this.accounts.findAiTrainingOptIn(accountId);
    return stored ?? this.config.AI_TRAINING_OPT_IN_DEFAULT;
  }

  /** `PATCH /api/me/privacy/ai-training`: сохраняет явный выбор согласия. */
  async setAiTrainingOptIn(accountId: string, optIn: boolean): Promise<boolean> {
    await this.accounts.setAiTrainingOptIn(accountId, optIn);
    return optIn;
  }

  /** Поиск аккаунта по email: нужен приглашению в команду бренда (этап 3.4). */
  findAccountByEmail(email: string): Promise<Account | null> {
    return this.accounts.findByEmail(email);
  }

  /**
   * Регистрация по приглашению (этап 3.4, `AUTH-07`): тот же поток, что `POST /auth/register`
   * — покупатель, приветственное письмо и профиль. Роль `SELLER` выдаёт приглашение.
   */
  registerAccount(email: string, password: string): Promise<Result<AuthResult>> {
    return this.registration.execute({ email, password });
  }

  async grantRole(accountId: string, role: Role): Promise<void> {
    await this.accounts.grantRole(accountId, role);
  }

  listStaff(): Promise<Account[]> {
    return this.accounts.listStaff();
  }

  /**
   * Меняет staff-роли по email. Снять `ADMIN` с самого себя нельзя: иначе
   * в системе не останется того, кто может управлять командой.
   */
  async setStaffRoles(
    actorId: string,
    email: string,
    roles: readonly StaffRole[],
  ): Promise<Account> {
    const account = await this.accounts.findByEmail(email);
    if (!account) {
      throw DomainError.notFound('ACCOUNT_NOT_FOUND', 'Аккаунт не найден');
    }
    if (account.id === actorId && !roles.includes('ADMIN')) {
      throw DomainError.conflict(
        'CANNOT_REVOKE_OWN_ADMIN',
        'Нельзя снять с себя права администратора',
      );
    }
    const updated = await this.accounts.setStaffRoles(account.id, roles, actorId);

    // Роль из `MFA_ENFORCED_ROLES` обязывает включить 2FA (этап 3.5, D-16): отметка
    // нужна для `GET /auth/me` и экрана безопасности; гард проверяет требование сам.
    if (isMfaEnforced(updated.roles, this.config.MFA_ENFORCED_ROLES)) {
      await this.accounts.markMfaRequired(account.id, new Date());
    }
    return updated;
  }

  /** Актуальные роли для нового токена: после выдачи `SELLER` старый cookie устарел. */
  async buildUser(accountId: string): Promise<AuthUser> {
    const account = await this.accounts.findById(accountId);
    if (!account) {
      throw DomainError.notFound('ACCOUNT_NOT_FOUND', 'Аккаунт не найден');
    }
    return { userId: account.id, email: account.email, roles: account.roles };
  }

  issueToken(user: AuthUser): Promise<string> {
    return this.tokens.issue(user);
  }

  verifyToken(token: string): Promise<AuthUser | null> {
    return this.tokens.verify(token);
  }
}

import type { DbTransaction } from '../../../shared/kernel/persistence/transaction.js';
import type {
  Account,
  AccountCursor,
  AccountMfaState,
  AdminAccount,
  AdminAccountListQuery,
  AdminAccountStatus,
  Role,
  StaffRole,
} from './account.entity.js';
import type { MfaEventType } from './mfa-policy.js';

export interface CreateAccountInput {
  readonly email: string;
  readonly passwordHash: string;
  readonly role: Role;
  readonly lastLoginAt: Date;
}

export interface AccountCredentials {
  readonly account: Account;
  readonly passwordHash: string | null;
}

export abstract class AccountRepository {
  abstract findByEmail(email: string): Promise<Account | null>;
  abstract findById(id: string): Promise<Account | null>;

  /** Пароль читается только при входе: остальному коду хеш не нужен. */
  abstract findCredentialsByEmail(email: string): Promise<AccountCredentials | null>;

  /**
   * Аккаунт и первая роль — одной транзакцией: аккаунта без ролей существовать не должно.
   * `tx` передаёт вызывающий use-case, когда в ту же транзакцию входит ещё и событие
   * уведомления (этап 0.4, ADR-0010).
   */
  abstract createWithRole(input: CreateAccountInput, tx?: DbTransaction): Promise<Account>;

  /** Идемпотентно: повторная выдача роли не меняет `grantedAt`. */
  abstract grantRole(accountId: string, role: Role): Promise<void>;

  abstract touchLastLogin(accountId: string, at: Date): Promise<void>;

  /** Аккаунты с хотя бы одной staff-ролью: `roles` — только staff-роли, сортировка по email. */
  abstract listStaff(): Promise<Account[]>;

  /**
   * Заменяет staff-роли аккаунта на `roles` и пишет `RoleChangeEvent` в той же транзакции.
   * `BUYER`/`SELLER` не трогаются; пустой набор допустим.
   */
  abstract setStaffRoles(
    accountId: string,
    roles: readonly StaffRole[],
    actorUserId: string,
  ): Promise<Account>;

  /** Список аккаунтов для админки (этап 5 «Демо v2»): фильтры и keyset `createdAt DESC, id`. */
  abstract listForAdmin(
    query: AdminAccountListQuery,
  ): Promise<{ readonly items: AdminAccount[]; readonly nextCursor: AccountCursor | null }>;

  abstract findForAdmin(id: string): Promise<AdminAccount | null>;

  /**
   * Меняет статус на `ACTIVE` или `BLOCKED`. `DELETED` не трогается: `null`, если
   * аккаунта нет или он удалён.
   */
  abstract setStatus(id: string, status: AdminAccountStatus): Promise<AdminAccount | null>;

  /** Состояние 2FA аккаунта (этап 3.5): `null`, если аккаунта нет. */
  abstract findMfaState(accountId: string): Promise<AccountMfaState | null>;

  /** Шаг настройки: секрет сохранён, но 2FA ещё не включена (`totpEnabledAt` пуст). */
  abstract savePendingTotpSecret(accountId: string, secretEnc: string): Promise<void>;

  /**
   * Подтверждение кода: включает 2FA, переписывает резервные коды и пишет событие
   * `MFA_ENABLED` одной транзакцией.
   */
  abstract enableMfa(
    accountId: string,
    at: Date,
    recoveryCodeHashes: readonly string[],
  ): Promise<void>;

  /** Отключение 2FA: стирает секрет и коды, пишет событие `MFA_DISABLED`. */
  abstract disableMfa(accountId: string, at: Date): Promise<void>;

  /** Одноразовость резервного кода: `true`, только если код ещё не использован. */
  abstract consumeRecoveryCode(accountId: string, codeHash: string, at: Date): Promise<boolean>;

  /** Журнал 2FA: включение, отключение и неудачные попытки. */
  abstract recordMfaEvent(accountId: string, type: MfaEventType): Promise<void>;

  /** Отметка требования 2FA по роли: повторно не переписывается. */
  abstract markMfaRequired(accountId: string, at: Date): Promise<void>;

  /**
   * Согласие на обучение моделей (этап 5.4, `ACC-20`): `null` — выбор не сделан
   * (действует значение по умолчанию из конфига), `null`-аккаунт — тоже `null`.
   */
  abstract findAiTrainingOptIn(accountId: string): Promise<boolean | null>;

  /** Записывает явный выбор согласия на обучение моделей (этап 5.4). */
  abstract setAiTrainingOptIn(accountId: string, optIn: boolean): Promise<void>;
}

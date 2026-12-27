import { Injectable } from '@nestjs/common';
import { DomainError, isDomainError } from '../../../shared/kernel/errors/domain-error.js';
import {
  AUTH_WELCOME_EVENT,
  NotificationQueue,
} from '../../../shared/kernel/notifications/notification-queue.port.js';
import type { DbTransaction } from '../../../shared/kernel/persistence/transaction.js';
import { UnitOfWork } from '../../../shared/kernel/persistence/unit-of-work.js';
import { err, ok, type Result } from '../../../shared/kernel/result.js';
import { UsersService } from '../../users/index.js';
import { AccountRepository } from '../domain/account.repository.js';
import type { Account } from '../domain/account.entity.js';
import type { AuthUser } from '../domain/auth-user.js';
import { defaultDisplayName } from '../domain/display-name.js';
import { isValidEmail, normalizeEmail } from '../domain/email.js';
import { PasswordHasher } from '../domain/ports/password-hasher.js';
import { TokenIssuer } from '../domain/ports/token-issuer.js';
import type { AuthResult } from './auth-result.js';
import type { RegisterBody } from './dto/register.dto.js';

@Injectable()
export class RegisterUseCase {
  constructor(
    private readonly accounts: AccountRepository,
    private readonly passwords: PasswordHasher,
    private readonly tokens: TokenIssuer,
    private readonly users: UsersService,
    private readonly uow: UnitOfWork,
    private readonly notifications: NotificationQueue,
  ) {}

  async execute(input: RegisterBody): Promise<Result<AuthResult>> {
    const email = normalizeEmail(input.email);
    if (!isValidEmail(email)) {
      return err(DomainError.validation('INVALID_EMAIL', 'Некорректный email'));
    }

    // Ранняя проверка даёт понятную ошибку; гонку двух регистраций ловит unique-индекс.
    if (await this.accounts.findByEmail(email)) {
      return err(DomainError.conflict('EMAIL_TAKEN', 'Аккаунт с таким email уже существует'));
    }

    const passwordHash = await this.passwords.hash(input.password);
    const now = new Date();
    const displayName = defaultDisplayName(email);

    let account: Account;
    try {
      // Аккаунт и приветственное письмо — одна транзакция (ADR-0010): письма без
      // аккаунта и аккаунта без письма быть не должно. Профиль создаётся после —
      // его схемой владеет `users`, а `ensureProfile` идемпотентен.
      account = await this.uow.run((tx) =>
        this.createBuyer({ email, passwordHash, lastLoginAt: now, displayName }, tx),
      );
    } catch (error) {
      if (isDomainError(error) && error.code === 'EMAIL_TAKEN') {
        return err(error);
      }
      throw error;
    }

    const profile = await this.users.ensureProfile(account.id, displayName);
    const user: AuthUser = { userId: account.id, email: account.email, roles: account.roles };
    const token = await this.tokens.issue(user);

    return ok({ token, user, profile });
  }

  /** Создание покупателя и постановка письма: обе записи в переданной транзакции. */
  private async createBuyer(
    input: {
      readonly email: string;
      readonly passwordHash: string;
      readonly lastLoginAt: Date;
      readonly displayName: string;
    },
    tx: DbTransaction,
  ): Promise<Account> {
    const account = await this.accounts.createWithRole(
      {
        email: input.email,
        passwordHash: input.passwordHash,
        role: 'BUYER',
        lastLoginAt: input.lastLoginAt,
      },
      tx,
    );

    await this.notifications.enqueue(
      {
        eventType: AUTH_WELCOME_EVENT,
        recipientUserId: account.id,
        recipientEmail: account.email,
        // Ключ события детерминирован: повтор регистрации не создаст второе письмо.
        idempotencyKey: `${AUTH_WELCOME_EVENT}:${account.id}`,
        // Ссылка относительная: домен витрины подставляет воркер (`D-07`).
        data: { displayName: input.displayName, link: '/account' },
      },
      tx,
    );

    return account;
  }
}


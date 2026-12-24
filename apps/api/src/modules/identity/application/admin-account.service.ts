import { Injectable, Logger } from '@nestjs/common';
import { DomainError, isDomainError } from '../../../shared/kernel/errors/domain-error.js';
import { UsersService } from '../../users/index.js';
import { decodeAccountCursor, encodeAccountCursor } from '../domain/account-cursor.js';
import { AccountRepository } from '../domain/account.repository.js';
import type { AdminAccount } from '../domain/account.entity.js';
import type {
  ListAdminAccountsQuery,
  SetAccountStatusBody,
} from './dto/admin-accounts.dto.js';

/** Профиль в карточке покупателя; `null`, если профиль ещё не создавался. */
export interface AdminAccountProfileView {
  readonly displayName: string | null;
  readonly phone: string | null;
  readonly avatarUrl: string | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface AdminAccountDetailView extends AdminAccount {
  readonly profile: AdminAccountProfileView | null;
}

export interface AdminAccountList {
  readonly items: readonly AdminAccount[];
  readonly nextCursor: string | null;
}

/**
 * Аккаунты в админке (этап 5 «Демо v2»): список с поиском по email, фильтрами
 * и keyset-пагинацией, карточка с профилем и блокировка/разблокировка.
 * Чтение доступно `ADMIN`/`MODERATOR`, смена статуса — только `ADMIN` (гварды в контроллере).
 */
@Injectable()
export class AdminAccountService {
  private readonly logger = new Logger(AdminAccountService.name);

  constructor(
    private readonly accounts: AccountRepository,
    private readonly users: UsersService,
  ) {}

  async list(query: ListAdminAccountsQuery): Promise<AdminAccountList> {
    const cursor = query.cursor ? decodeAccountCursor(query.cursor) : undefined;
    if (query.cursor && !cursor) {
      throw DomainError.validation('INVALID_CURSOR', 'Курсор недействителен');
    }

    const page = await this.accounts.listForAdmin({
      ...(query.q ? { q: query.q } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(query.role ? { role: query.role } : {}),
      ...(cursor ? { cursor } : {}),
      limit: query.limit,
    });
    return {
      items: page.items,
      nextCursor: page.nextCursor ? encodeAccountCursor(page.nextCursor) : null,
    };
  }

  async get(id: string): Promise<AdminAccountDetailView> {
    const account = await this.accounts.findForAdmin(id);
    if (!account) {
      throw DomainError.notFound('ACCOUNT_NOT_FOUND', 'Аккаунт не найден');
    }
    return { ...account, profile: await this.profileOf(id) };
  }

  async setStatus(
    actorId: string,
    id: string,
    body: SetAccountStatusBody,
  ): Promise<AdminAccount> {
    const account = await this.accounts.findForAdmin(id);
    if (!account) {
      throw DomainError.notFound('ACCOUNT_NOT_FOUND', 'Аккаунт не найден');
    }
    if (account.status === 'DELETED') {
      throw DomainError.conflict(
        'ACCOUNT_DELETED',
        'Удалённый аккаунт нельзя заблокировать или разблокировать',
        { accountId: id },
      );
    }
    if (id === actorId && body.status === 'BLOCKED') {
      throw DomainError.conflict(
        'CANNOT_BLOCK_SELF',
        'Нельзя заблокировать самого себя',
      );
    }
    if (account.status === body.status) {
      return account;
    }

    const updated = await this.accounts.setStatus(id, body.status);
    if (!updated) {
      throw DomainError.notFound('ACCOUNT_NOT_FOUND', 'Аккаунт не найден');
    }
    // В лог — только идентификаторы и статусы: email/телефон покупателя не логируем.
    this.logger.warn(
      `Статус аккаунта изменён: ${id} ${account.status} → ${updated.status}, актор ${actorId}`,
    );
    return updated;
  }

  /** Профиль best-effort: аккаунт без профиля (ни разу не входил) — не ошибка карточки. */
  private async profileOf(accountId: string): Promise<AdminAccountProfileView | null> {
    try {
      const profile = await this.users.getProfile(accountId);
      return {
        displayName: profile.displayName,
        phone: profile.phone,
        avatarUrl: profile.avatarUrl,
        createdAt: profile.createdAt,
        updatedAt: profile.updatedAt,
      };
    } catch (error) {
      if (isDomainError(error) && error.code === 'PROFILE_NOT_FOUND') {
        return null;
      }
      throw error;
    }
  }
}
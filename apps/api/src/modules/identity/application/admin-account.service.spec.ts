import { Logger } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { DomainError } from '../../../shared/kernel/errors/domain-error.js';
import type { UsersService } from '../../users/index.js';
import { decodeAccountCursor, encodeAccountCursor } from '../domain/account-cursor.js';
import type { AccountRepository } from '../domain/account.repository.js';
import type { AdminAccount, AdminAccountStatus } from '../domain/account.entity.js';
import { AdminAccountService } from './admin-account.service.js';

const createdAt = new Date('2026-12-01T10:00:00.000Z');

function account(
  partial: Partial<AdminAccount> & Pick<AdminAccount, 'id' | 'email'>,
): AdminAccount {
  return {
    status: 'ACTIVE',
    roles: ['BUYER'],
    lastLoginAt: null,
    mfaEnabled: false,
    mfaRequiredAt: null,
    createdAt,
    ...partial,
  };
}

const buyer = account({ id: 'a1', email: 'buyer@example.com' });
const blocked = account({ id: 'a2', email: 'blocked@example.com', status: 'BLOCKED' });
const deleted = account({ id: 'a3', email: 'deleted@example.com', status: 'DELETED' });
const all = [buyer, blocked, deleted];
const profile = {
  id: 'p1',
  accountId: 'a1',
  displayName: 'Анна',
  phone: '+79000000000',
  avatarUrl: null,
  createdAt,
  updatedAt: createdAt,
};

interface Stubs {
  accounts?: Partial<AccountRepository>;
  users?: Partial<UsersService>;
}

function build(stubs: Stubs = {}) {
  const accounts = {
    listForAdmin: vi.fn(async () => ({ items: [buyer], nextCursor: null })),
    findForAdmin: vi.fn(async (id: string) => all.find((item) => item.id === id) ?? null),
    setStatus: vi.fn(async (id: string, status: AdminAccountStatus) => {
      const found = all.find((item) => item.id === id);
      return found ? { ...found, status } : null;
    }),
    ...stubs.accounts,
  };
  const users = {
    getProfile: vi.fn(async () => profile),
    ...stubs.users,
  };

  const service = new AdminAccountService(
    accounts as unknown as AccountRepository,
    users as unknown as UsersService,
  );
  return { service, accounts, users };
}

describe('AdminAccountService.list', () => {
  it('кодирует следующий курсор и передаёт limit', async () => {
    const next = { createdAt, id: 'acc-12345678' };
    const { service, accounts } = build({
      accounts: { listForAdmin: vi.fn(async () => ({ items: [buyer], nextCursor: next })) },
    });

    const page = await service.list({ limit: 20 });

    expect(accounts.listForAdmin).toHaveBeenCalledWith({ limit: 20 });
    expect(page.items).toEqual([buyer]);
    expect(page.nextCursor).not.toBeNull();
    expect(decodeAccountCursor(page.nextCursor ?? '')).toEqual(next);
  });

  it('передаёт поиск, фильтры и декодированный курсор', async () => {
    const cursor = encodeAccountCursor({ createdAt, id: 'acc-12345678' });
    const { service, accounts } = build();

    await service.list({ q: 'buy', status: 'BLOCKED', role: 'SELLER', cursor, limit: 10 });

    expect(accounts.listForAdmin).toHaveBeenCalledWith({
      q: 'buy',
      status: 'BLOCKED',
      role: 'SELLER',
      cursor: { createdAt, id: 'acc-12345678' },
      limit: 10,
    });
  });

  it('битый курсор — 422 INVALID_CURSOR без запроса в БД', async () => {
    const { service, accounts } = build();

    await expect(service.list({ cursor: 'garbage', limit: 20 })).rejects.toMatchObject({
      code: 'INVALID_CURSOR',
      httpStatus: 422,
    });
    expect(accounts.listForAdmin).not.toHaveBeenCalled();
  });
});

describe('AdminAccountService.get', () => {
  it('возвращает аккаунт с профилем', async () => {
    const { service } = build();

    const detail = await service.get('a1');

    expect(detail).toMatchObject({
      id: 'a1',
      email: 'buyer@example.com',
      createdAt,
      profile: { displayName: 'Анна', phone: '+79000000000' },
    });
  });

  it('аккаунт без профиля отдаётся с profile: null', async () => {
    const { service } = build({
      users: {
        getProfile: vi.fn(async () => {
          throw DomainError.notFound('PROFILE_NOT_FOUND', 'Профиль не найден');
        }),
      },
    });

    await expect(service.get('a1')).resolves.toMatchObject({ id: 'a1', profile: null });
  });

  it('неизвестный аккаунт — 404 ACCOUNT_NOT_FOUND', async () => {
    const { service } = build();

    await expect(service.get('missing')).rejects.toMatchObject({
      code: 'ACCOUNT_NOT_FOUND',
      httpStatus: 404,
    });
  });
});

describe('AdminAccountService.setStatus', () => {
  it('блокирует аккаунт и пишет в лог только id, статусы и актора', async () => {
    const warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const { service, accounts } = build();

    const updated = await service.setStatus('admin-1', 'a1', { status: 'BLOCKED' });

    expect(accounts.setStatus).toHaveBeenCalledWith('a1', 'BLOCKED');
    expect(updated.status).toBe('BLOCKED');
    expect(warn).toHaveBeenCalledTimes(1);
    const message = String(warn.mock.calls[0]?.[0]);
    expect(message).toContain('a1');
    expect(message).toContain('admin-1');
    expect(message).not.toContain('buyer@example.com');
    warn.mockRestore();
  });

  it('разблокировка возвращает ACTIVE', async () => {
    const { service, accounts } = build();

    const updated = await service.setStatus('admin-1', 'a2', { status: 'ACTIVE' });

    expect(accounts.setStatus).toHaveBeenCalledWith('a2', 'ACTIVE');
    expect(updated.status).toBe('ACTIVE');
  });

  it('повторная установка того же статуса идемпотентна и не пишет в БД', async () => {
    const warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const { service, accounts } = build();

    const updated = await service.setStatus('admin-1', 'a1', { status: 'ACTIVE' });

    expect(updated).toEqual(buyer);
    expect(accounts.setStatus).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it('заблокировать себя нельзя — 409 CANNOT_BLOCK_SELF', async () => {
    const { service, accounts } = build();

    await expect(service.setStatus('a1', 'a1', { status: 'BLOCKED' })).rejects.toMatchObject({
      code: 'CANNOT_BLOCK_SELF',
      httpStatus: 409,
    });
    expect(accounts.setStatus).not.toHaveBeenCalled();
  });

  it('удалённый аккаунт не меняет статус — 409 ACCOUNT_DELETED', async () => {
    const { service, accounts } = build();

    await expect(service.setStatus('admin-1', 'a3', { status: 'ACTIVE' })).rejects.toMatchObject({
      code: 'ACCOUNT_DELETED',
      httpStatus: 409,
    });
    expect(accounts.setStatus).not.toHaveBeenCalled();
  });

  it('неизвестный аккаунт — 404 ACCOUNT_NOT_FOUND', async () => {
    const { service } = build();

    await expect(
      service.setStatus('admin-1', 'missing', { status: 'BLOCKED' }),
    ).rejects.toMatchObject({ code: 'ACCOUNT_NOT_FOUND', httpStatus: 404 });
  });
});
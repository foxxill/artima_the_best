import { describe, expect, it, vi } from 'vitest';
import { DomainError } from '../../../shared/kernel/errors/domain-error.js';
import type { NotificationQueue } from '../../../shared/kernel/notifications/notification-queue.port.js';
import type { DbTransaction } from '../../../shared/kernel/persistence/transaction.js';
import type { UnitOfWork } from '../../../shared/kernel/persistence/unit-of-work.js';
import type { Profile, UsersService } from '../../users/index.js';
import { RegisterUseCase } from './register.use-case.js';
import type { AccountRepository } from '../domain/account.repository.js';
import type { Account } from '../domain/account.entity.js';
import type { PasswordHasher } from '../domain/ports/password-hasher.js';
import type { TokenIssuer } from '../domain/ports/token-issuer.js';

const email = 'anna@example.com';
const tx = {} as DbTransaction;
const account: Account = {
  id: 'a1',
  email,
  status: 'ACTIVE',
  roles: ['BUYER'],
  lastLoginAt: null,
  mfaEnabled: false,
  mfaRequiredAt: null,
};
const profile: Profile = {
  id: 'p1',
  accountId: 'a1',
  displayName: 'anna',
  phone: null,
  avatarUrl: null,
  createdAt: new Date('2026-01-01T00:00:00.000Z'),
  updatedAt: new Date('2026-01-01T00:00:00.000Z'),
};

function setup() {
  const accounts = {
    findByEmail: vi.fn(),
    findById: vi.fn(),
    findCredentialsByEmail: vi.fn(),
    createWithRole: vi.fn(),
    grantRole: vi.fn(),
    touchLastLogin: vi.fn(),
  } as unknown as AccountRepository;
  const passwords = {
    hash: vi.fn(async () => 'hashed-password'),
    verify: vi.fn(),
    dummyHash: vi.fn(),
  } as unknown as PasswordHasher;
  const tokens = { issue: vi.fn(async () => 'token-1'), verify: vi.fn() } as unknown as TokenIssuer;
  const users = { ensureProfile: vi.fn(async () => profile) } as unknown as UsersService;
  const uow = {
    run: vi.fn(async (callback: (transaction: DbTransaction) => Promise<unknown>) => callback(tx)),
  } as unknown as UnitOfWork;
  const notifications = {
    enqueue: vi.fn(async () => ({ queued: true })),
  } as unknown as NotificationQueue;

  const useCase = new RegisterUseCase(accounts, passwords, tokens, users, uow, notifications);
  return { useCase, accounts, passwords, tokens, users, uow, notifications };
}

describe('RegisterUseCase', () => {
  it('создаёт покупателя, письмо, профиль и токен', async () => {
    const { useCase, accounts, passwords, tokens, users, notifications } = setup();
    vi.mocked(accounts.findByEmail).mockResolvedValue(null);
    vi.mocked(accounts.createWithRole).mockResolvedValue(account);

    const result = await useCase.execute({ email: '  ANNA@example.com ', password: 'password-123' });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value).toEqual({
      token: 'token-1',
      user: { userId: 'a1', email, roles: ['BUYER'] },
      profile,
    });
    expect(passwords.hash).toHaveBeenCalledWith('password-123');
    expect(accounts.createWithRole).toHaveBeenCalledWith(
      {
        email,
        passwordHash: 'hashed-password',
        role: 'BUYER',
        lastLoginAt: expect.any(Date),
      },
      tx,
    );
    expect(notifications.enqueue).toHaveBeenCalledWith(
      {
        eventType: 'auth.welcome',
        recipientUserId: 'a1',
        recipientEmail: email,
        idempotencyKey: 'auth.welcome:a1',
        data: { displayName: 'anna', link: '/account' },
      },
      tx,
    );
    expect(users.ensureProfile).toHaveBeenCalledWith('a1', 'anna');
    expect(tokens.issue).toHaveBeenCalledWith({ userId: 'a1', email, roles: ['BUYER'] });
  });

  it('не хеширует пароль, если email уже занят', async () => {
    const { useCase, accounts, passwords } = setup();
    vi.mocked(accounts.findByEmail).mockResolvedValue(account);

    const result = await useCase.execute({ email, password: 'password-123' });

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe('EMAIL_TAKEN');
    expect(passwords.hash).not.toHaveBeenCalled();
  });

  it('превращает гонку регистраций в EMAIL_TAKEN', async () => {
    const { useCase, accounts } = setup();
    vi.mocked(accounts.findByEmail).mockResolvedValue(null);
    vi.mocked(accounts.createWithRole).mockRejectedValue(
      DomainError.conflict('EMAIL_TAKEN', 'Аккаунт уже существует'),
    );

    const result = await useCase.execute({ email, password: 'password-123' });

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe('EMAIL_TAKEN');
  });

  it('роняет регистрацию, если письмо не удалось поставить в outbox', async () => {
    const { useCase, accounts, notifications, users } = setup();
    vi.mocked(accounts.findByEmail).mockResolvedValue(null);
    vi.mocked(accounts.createWithRole).mockResolvedValue(account);
    vi.mocked(notifications.enqueue).mockRejectedValueOnce(new Error('outbox недоступен'));

    await expect(useCase.execute({ email, password: 'password-123' })).rejects.toThrow(
      'outbox недоступен',
    );
    expect(users.ensureProfile).not.toHaveBeenCalled();
  });

  it('отклоняет некорректный email до обращения к БД', async () => {
    const { useCase, accounts, uow } = setup();

    const result = await useCase.execute({ email: 'anna@localhost', password: 'password-123' });

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe('INVALID_EMAIL');
    expect(accounts.findByEmail).not.toHaveBeenCalled();
    expect(uow.run).not.toHaveBeenCalled();
  });
});


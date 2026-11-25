import { describe, expect, it, vi } from 'vitest';
import type { Profile } from '../../users/index.js';
import type { UsersService } from '../../users/index.js';
import { AccountRepository, type CreateAccountInput } from '../domain/account.repository.js';
import type { Account, Role } from '../domain/account.entity.js';
import type { AuthUser } from '../domain/auth-user.js';
import { TokenIssuer } from '../domain/ports/token-issuer.js';
import { DevLoginUseCase } from './dev-login.use-case.js';

class InMemoryAccountRepository extends AccountRepository {
  readonly accounts = new Map<string, Account>();
  readonly touched: string[] = [];

  override async findByEmail(email: string): Promise<Account | null> {
    return [...this.accounts.values()].find((account) => account.email === email) ?? null;
  }

  override async findById(id: string): Promise<Account | null> {
    return this.accounts.get(id) ?? null;
  }

  override async createWithRole(input: CreateAccountInput): Promise<Account> {
    const account: Account = {
      id: `acc-${this.accounts.size + 1}`,
      email: input.email,
      status: 'ACTIVE',
      roles: [input.role],
      lastLoginAt: input.lastLoginAt,
    };
    this.accounts.set(account.id, account);
    return account;
  }

  override async grantRole(accountId: string, role: Role): Promise<void> {
    const account = this.accounts.get(accountId);
    if (account) {
      this.accounts.set(accountId, { ...account, roles: [...account.roles, role] });
    }
  }

  override async touchLastLogin(accountId: string): Promise<void> {
    this.touched.push(accountId);
  }
}

function usersStub(): UsersService {
  return {
    ensureProfile: vi.fn(
      async (accountId: string, displayName: string): Promise<Profile> => ({
        id: 'profile-1',
        accountId,
        displayName,
        phone: null,
        avatarUrl: null,
        createdAt: new Date(0),
        updatedAt: new Date(0),
      }),
    ),
  } as unknown as UsersService;
}

function tokensStub(): TokenIssuer {
  return {
    issue: vi.fn(async (user: AuthUser) => `token:${user.userId}:${user.roles.join(',')}`),
    verify: vi.fn(async () => null),
  } as unknown as TokenIssuer;
}

describe('DevLoginUseCase', () => {
  it('создаёт аккаунт с ролью BUYER, профиль и токен при первом входе', async () => {
    const accounts = new InMemoryAccountRepository();
    const users = usersStub();
    const useCase = new DevLoginUseCase(accounts, tokensStub(), users);

    const result = await useCase.execute('  Anna@Example.COM ');

    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.value.user).toEqual({
      userId: 'acc-1',
      email: 'anna@example.com',
      roles: ['BUYER'],
    });
    expect(result.value.profile.displayName).toBe('anna');
    expect(result.value.token).toBe('token:acc-1:BUYER');
    expect(accounts.touched).toEqual(['acc-1']);
    expect(users.ensureProfile).toHaveBeenCalledWith('acc-1', 'anna');
  });

  it('повторный вход не создаёт второй аккаунт', async () => {
    const accounts = new InMemoryAccountRepository();
    const useCase = new DevLoginUseCase(accounts, tokensStub(), usersStub());

    const first = await useCase.execute('anna@example.com');
    const second = await useCase.execute('ANNA@example.com');

    expect(first.ok && second.ok).toBe(true);
    expect(accounts.accounts.size).toBe(1);
  });

  it('отклоняет адрес, который не пройдёт CHECK в БД', async () => {
    const useCase = new DevLoginUseCase(
      new InMemoryAccountRepository(),
      tokensStub(),
      usersStub(),
    );

    const result = await useCase.execute('anna@localhost');

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('INVALID_EMAIL');
      expect(result.error.httpStatus).toBe(422);
    }
  });

  it('не пускает заблокированный аккаунт и не выпускает токен', async () => {
    const accounts = new InMemoryAccountRepository();
    accounts.accounts.set('acc-1', {
      id: 'acc-1',
      email: 'anna@example.com',
      status: 'BLOCKED',
      roles: ['BUYER'],
      lastLoginAt: null,
    });
    const tokens = tokensStub();
    const useCase = new DevLoginUseCase(accounts, tokens, usersStub());

    const result = await useCase.execute('anna@example.com');

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('ACCOUNT_BLOCKED');
      expect(result.error.httpStatus).toBe(403);
    }
    expect(tokens.issue).not.toHaveBeenCalled();
  });
});

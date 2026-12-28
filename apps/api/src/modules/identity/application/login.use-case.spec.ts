import { describe, expect, it, vi } from 'vitest';
import type { Profile, UsersService } from '../../users/index.js';
import { LoginUseCase } from './login.use-case.js';
import type { AccountCredentials, AccountRepository } from '../domain/account.repository.js';
import type { Account } from '../domain/account.entity.js';
import type { MfaChallengeTokens } from '../domain/ports/mfa-challenge-tokens.js';
import type { PasswordHasher } from '../domain/ports/password-hasher.js';
import type { TokenIssuer } from '../domain/ports/token-issuer.js';

const email = 'anna@example.com';
const account: Account = {
  id: 'a1',
  email,
  status: 'ACTIVE',
  roles: ['BUYER'],
  lastLoginAt: null,
  mfaEnabled: false,
  mfaRequiredAt: null,
};
const credentials: AccountCredentials = { account, passwordHash: 'stored-hash' };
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
    hash: vi.fn(),
    verify: vi.fn(),
    dummyHash: vi.fn(async () => 'dummy-hash'),
  } as unknown as PasswordHasher;
  const tokens = { issue: vi.fn(async () => 'token-1'), verify: vi.fn() } as unknown as TokenIssuer;
  const users = { ensureProfile: vi.fn(async () => profile) } as unknown as UsersService;
  const challenges = {
    issue: vi.fn(async () => 'challenge-1'),
    verify: vi.fn(async () => null),
  } as unknown as MfaChallengeTokens;

  const useCase = new LoginUseCase(accounts, passwords, tokens, users, challenges);
  return { useCase, accounts, passwords, tokens, users, challenges };
}

describe('LoginUseCase', () => {
  it('проверяет пароль и выпускает токен', async () => {
    const { useCase, accounts, passwords, tokens, users } = setup();
    vi.mocked(accounts.findCredentialsByEmail).mockResolvedValue(credentials);
    vi.mocked(passwords.verify).mockResolvedValue(true);

    const result = await useCase.execute({ email: ' ANNA@example.com ', password: 'password-123' });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value).toEqual({
      mfaRequired: false,
      token: 'token-1',
      user: { userId: 'a1', email, roles: ['BUYER'] },
      profile,
    });
    expect(accounts.findCredentialsByEmail).toHaveBeenCalledWith(email);
    expect(passwords.verify).toHaveBeenCalledWith('stored-hash', 'password-123');
    expect(accounts.touchLastLogin).toHaveBeenCalledWith('a1', expect.any(Date));
    expect(users.ensureProfile).toHaveBeenCalledWith('a1', 'anna');
    expect(tokens.issue).toHaveBeenCalledWith({ userId: 'a1', email, roles: ['BUYER'] });
  });

  it('для неизвестного email проверяет пустышку и отвечает 401', async () => {
    const { useCase, accounts, passwords, tokens } = setup();
    vi.mocked(accounts.findCredentialsByEmail).mockResolvedValue(null);
    vi.mocked(passwords.verify).mockResolvedValue(false);

    const result = await useCase.execute({ email, password: 'password-123' });

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe('INVALID_CREDENTIALS');
    expect(passwords.dummyHash).toHaveBeenCalled();
    expect(passwords.verify).toHaveBeenCalledWith('dummy-hash', 'password-123');
    expect(tokens.issue).not.toHaveBeenCalled();
  });

  it('не пускает с неверным паролем', async () => {
    const { useCase, accounts, passwords } = setup();
    vi.mocked(accounts.findCredentialsByEmail).mockResolvedValue(credentials);
    vi.mocked(passwords.verify).mockResolvedValue(false);

    const result = await useCase.execute({ email, password: 'wrong-password' });

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe('INVALID_CREDENTIALS');
  });

  it('не пускает старый аккаунт без пароля', async () => {
    const { useCase, accounts, passwords } = setup();
    vi.mocked(accounts.findCredentialsByEmail).mockResolvedValue({
      account,
      passwordHash: null,
    });
    vi.mocked(passwords.verify).mockResolvedValue(false);

    const result = await useCase.execute({ email, password: 'password-123' });

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe('INVALID_CREDENTIALS');
  });

  it('заблокированный аккаунт — 403 даже с верным паролем', async () => {
    const { useCase, accounts, passwords } = setup();
    vi.mocked(accounts.findCredentialsByEmail).mockResolvedValue({
      account: { ...account, status: 'BLOCKED' },
      passwordHash: 'stored-hash',
    });
    vi.mocked(passwords.verify).mockResolvedValue(true);

    const result = await useCase.execute({ email, password: 'password-123' });

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe('ACCOUNT_BLOCKED');
  });

  it('с включённой 2FA не выдаёт токен, а возвращает challenge (этап 3.5)', async () => {
    const { useCase, accounts, passwords, tokens, users, challenges } = setup();
    vi.mocked(accounts.findCredentialsByEmail).mockResolvedValue({
      account: { ...account, mfaEnabled: true },
      passwordHash: 'stored-hash',
    });
    vi.mocked(passwords.verify).mockResolvedValue(true);

    const result = await useCase.execute({ email, password: 'password-123' });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value).toEqual({ mfaRequired: true, challengeToken: 'challenge-1' });
    expect(challenges.issue).toHaveBeenCalledWith('a1');
    expect(tokens.issue).not.toHaveBeenCalled();
    expect(users.ensureProfile).not.toHaveBeenCalled();
    expect(accounts.touchLastLogin).not.toHaveBeenCalled();
  });
});

import { describe, expect, it, vi } from 'vitest';
import type { AppConfig } from '../../../shared/kernel/config/index.js';
import { isDomainError } from '../../../shared/kernel/errors/domain-error.js';
import type { AccountMfaState } from '../domain/account.entity.js';
import type { AccountRepository } from '../domain/account.repository.js';
import { totpCode, totpStep } from '../domain/totp.js';
import { AesGcmMfaSecretCipher } from '../infrastructure/aes-gcm-mfa-secret-cipher.js';
import { MfaCodeVerifier } from './mfa-code-verifier.js';
import { MfaService } from './mfa.service.js';

const accountId = 'a1';

function createCipher(): AesGcmMfaSecretCipher {
  const config = {
    JWT_ACCESS_SECRET: 'test-secret-0123456789abcdef-0123456789abcdef',
  } as unknown as AppConfig;
  return new AesGcmMfaSecretCipher(config);
}

/** Хранилище 2FA в памяти: повторяет контракт `AccountRepository` для MFA-методов. */
function createStore() {
  let state: AccountMfaState = {
    enabled: false,
    secretEnc: null,
    enabledAt: null,
    recoveryCodesLeft: 0,
  };
  const codes = new Map<string, Date | null>();
  const events: string[] = [];

  const repo = {
    findMfaState: vi.fn(async () => state),
    savePendingTotpSecret: vi.fn(async (_id: string, secretEnc: string) => {
      state = { ...state, secretEnc };
    }),
    enableMfa: vi.fn(async (_id: string, at: Date, hashes: readonly string[]) => {
      state = {
        enabled: true,
        secretEnc: state.secretEnc,
        enabledAt: at,
        recoveryCodesLeft: hashes.length,
      };
      codes.clear();
      for (const hash of hashes) {
        codes.set(hash, null);
      }
      events.push('MFA_ENABLED');
    }),
    disableMfa: vi.fn(async () => {
      state = { enabled: false, secretEnc: null, enabledAt: null, recoveryCodesLeft: 0 };
      codes.clear();
      events.push('MFA_DISABLED');
    }),
    consumeRecoveryCode: vi.fn(async (_id: string, codeHash: string, at: Date) => {
      if (!codes.has(codeHash) || codes.get(codeHash) !== null) {
        return false;
      }
      codes.set(codeHash, at);
      state = { ...state, recoveryCodesLeft: state.recoveryCodesLeft - 1 };
      return true;
    }),
    recordMfaEvent: vi.fn(async (_id: string, type: string) => {
      events.push(type);
    }),
  } as unknown as AccountRepository;

  return { repo, events, codes };
}

function setup(enforced: readonly string[] = ['ADMIN']) {
  const store = createStore();
  const cipher = createCipher();
  const verifier = new MfaCodeVerifier(store.repo, cipher);
  const config = { MFA_ENFORCED_ROLES: [...enforced] } as unknown as AppConfig;
  const service = new MfaService(store.repo, cipher, verifier, config);
  return { service, verifier, cipher, ...store };
}

async function expectDomainError(promise: Promise<unknown>, code: string, status: number) {
  try {
    await promise;
    expect.unreachable(`ожидалась ошибка ${code}`);
  } catch (error) {
    expect(isDomainError(error)).toBe(true);
    if (isDomainError(error)) {
      expect(error.code).toBe(code);
      expect(error.httpStatus).toBe(status);
    }
  }
}

const buyerAccount = {
  id: accountId,
  email: 'anna@example.com',
  status: 'ACTIVE' as const,
  roles: ['BUYER'] as const,
  lastLoginAt: null,
  mfaEnabled: true,
  mfaRequiredAt: null,
};

describe('MfaService', () => {
  it('setup возвращает секрет и otpauth-ссылку, в БД секрет лежит шифртекстом', async () => {
    const { service, repo } = setup();

    const view = await service.setup(accountId, 'anna@example.com');

    expect(view.secret).toMatch(/^[A-Z2-7]{32}$/);
    expect(view.otpauthUri).toContain('otpauth://totp/ARTIMA:anna%40example.com');
    expect(view.otpauthUri).toContain(`secret=${view.secret}`);
    const stored = vi.mocked(repo.savePendingTotpSecret).mock.calls[0]?.[1] ?? '';
    expect(stored).not.toContain(view.secret);
    expect(stored.startsWith('v1:')).toBe(true);
  });

  it('verify с верным кодом включает 2FA и выдаёт 10 резервных кодов', async () => {
    const { service, events } = setup(['ADMIN']);
    const { secret } = await service.setup(accountId, 'anna@example.com');

    const result = await service.verify(accountId, totpCode(secret, totpStep()));

    expect(result.recoveryCodes).toHaveLength(10);
    expect(events).toEqual(['MFA_ENABLED']);
    const status = await service.status({ ...buyerAccount, roles: ['BUYER'] });
    expect(status).toMatchObject({ enabled: true, required: false, recoveryCodesLeft: 10 });
  });

  it('verify с неверным кодом — 401 MFA_CODE_INVALID и запись MFA_FAILED', async () => {
    const { service, events } = setup();
    await service.setup(accountId, 'anna@example.com');

    await expectDomainError(service.verify(accountId, '000000'), 'MFA_CODE_INVALID', 401);
    expect(events).toEqual(['MFA_FAILED']);
  });

  it('verify без начатого подключения — 409 MFA_NOT_STARTED', async () => {
    const { service } = setup();
    await expectDomainError(service.verify(accountId, '123456'), 'MFA_NOT_STARTED', 409);
  });

  it('повторный setup при включённой 2FA — 409 MFA_ALREADY_ENABLED', async () => {
    const { service } = setup();
    const { secret } = await service.setup(accountId, 'anna@example.com');
    await service.verify(accountId, totpCode(secret, totpStep()));

    await expectDomainError(
      service.setup(accountId, 'anna@example.com'),
      'MFA_ALREADY_ENABLED',
      409,
    );
  });

  it('disable отключает 2FA по коду для роли без требования', async () => {
    const { service, events } = setup();
    const { secret } = await service.setup(accountId, 'anna@example.com');
    await service.verify(accountId, totpCode(secret, totpStep()));

    await service.disable(accountId, ['BUYER'], totpCode(secret, totpStep()));

    expect(events).toEqual(['MFA_ENABLED', 'MFA_DISABLED']);
  });

  it('disable обязательной роли — 409 MFA_DISABLE_FORBIDDEN', async () => {
    const { service } = setup(['ADMIN']);
    const { secret } = await service.setup(accountId, 'admin@example.com');
    await service.verify(accountId, totpCode(secret, totpStep()));

    await expectDomainError(
      service.disable(accountId, ['ADMIN'], totpCode(secret, totpStep())),
      'MFA_DISABLE_FORBIDDEN',
      409,
    );
  });

  it('без включённой 2FA disable — 409 MFA_NOT_ENABLED', async () => {
    const { service } = setup();
    await expectDomainError(service.disable(accountId, ['BUYER'], '123456'), 'MFA_NOT_ENABLED', 409);
  });

  it('isRequired читает список ролей из конфига (D-16)', () => {
    const { service } = setup(['ADMIN', 'SHOP_OWNER']);
    expect(service.isRequired(['ADMIN'])).toBe(true);
    expect(service.isRequired(['SHOP_OWNER'])).toBe(true);
    expect(service.isRequired(['BUYER'])).toBe(false);
  });
});

describe('MfaCodeVerifier', () => {
  it('резервный код одноразовый и не зависит от дефисов и регистра', async () => {
    const cipher = createCipher();
    const secretEnc = cipher.encrypt('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ');
    const used = new Set<string>();
    const repo = {
      consumeRecoveryCode: async (_id: string, codeHash: string) => {
        if (used.has(codeHash)) {
          return false;
        }
        used.add(codeHash);
        return true;
      },
    } as unknown as AccountRepository;
    const verifier = new MfaCodeVerifier(repo, cipher);

    expect(await verifier.verify(accountId, secretEnc, 'abcde-fghij')).toBe(true);
    expect(await verifier.verify(accountId, secretEnc, 'ABCDE-FGHIJ')).toBe(false);
    expect(await verifier.verify(accountId, secretEnc, 'abcdefghij')).toBe(false);
    expect(await verifier.verify(accountId, secretEnc, '000000')).toBe(false);
  });

  it('код из приложения не тратит резервные коды', async () => {
    const cipher = createCipher();
    const consumeRecoveryCode = vi.fn(async () => false);
    const repo = { consumeRecoveryCode } as unknown as AccountRepository;
    const verifier = new MfaCodeVerifier(repo, cipher);
    const secret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';

    expect(
      await verifier.verify(accountId, cipher.encrypt(secret), totpCode(secret, totpStep())),
    ).toBe(true);
    expect(consumeRecoveryCode).not.toHaveBeenCalled();
  });

  it('нечитаемый шифртекст — код не считается верным', async () => {
    const cipher = createCipher();
    const repo = { consumeRecoveryCode: vi.fn(async () => false) } as unknown as AccountRepository;
    const verifier = new MfaCodeVerifier(repo, cipher);

    expect(await verifier.verify(accountId, 'broken-ciphertext', '123456')).toBe(false);
  });
});
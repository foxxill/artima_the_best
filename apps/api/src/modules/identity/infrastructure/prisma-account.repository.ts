import { Injectable } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client.js';
import { isUniqueViolation } from '../../../shared/database/prisma-errors.js';
import { PrismaService } from '../../../shared/database/prisma.service.js';
import { DomainError } from '../../../shared/kernel/errors/domain-error.js';
import type { DbTransaction } from '../../../shared/kernel/persistence/transaction.js';
import {
  AccountRepository,
  type AccountCredentials,
  type CreateAccountInput,
} from '../domain/account.repository.js';
import type {
  Account,
  AccountCursor,
  AccountMfaState,
  AccountStatus,
  AdminAccount,
  AdminAccountListQuery,
  AdminAccountStatus,
  Role,
  StaffRole,
} from '../domain/account.entity.js';
import type { MfaEventType } from '../domain/mfa-policy.js';
import { STAFF_ROLES } from '../domain/account.entity.js';

interface AccountRow {
  id: string;
  email: string;
  passwordHash: string | null;
  status: string;
  lastLoginAt: Date | null;
  totpEnabledAt: Date | null;
  mfaRequiredAt: Date | null;
  createdAt: Date;
  roles: { role: string }[];
}

@Injectable()
export class PrismaAccountRepository extends AccountRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async findByEmail(email: string): Promise<Account | null> {
    const row = await this.prisma.account.findUnique({
      where: { email },
      include: { roles: { select: { role: true } } },
    });
    return row ? toAccount(row) : null;
  }

  async findById(id: string): Promise<Account | null> {
    const row = await this.prisma.account.findUnique({
      where: { id },
      include: { roles: { select: { role: true } } },
    });
    return row ? toAccount(row) : null;
  }

  async findCredentialsByEmail(email: string): Promise<AccountCredentials | null> {
    const row = await this.prisma.account.findUnique({
      where: { email },
      include: { roles: { select: { role: true } } },
    });
    return row ? { account: toAccount(row), passwordHash: row.passwordHash } : null;
  }

  async createWithRole(input: CreateAccountInput, tx?: DbTransaction): Promise<Account> {
    const execute = async (db: Prisma.TransactionClient) => {
      const account = await db.account.create({
        data: {
          email: input.email,
          passwordHash: input.passwordHash,
          lastLoginAt: input.lastLoginAt,
        },
      });
      await db.accountRole.create({ data: { accountId: account.id, role: input.role } });
      return account;
    };

    try {
      // Внешняя транзакция (регистрация + письмо в outbox) важнее собственной:
      // вложенный `$transaction` внутри `tx` Prisma не поддерживает.
      const row = tx
        ? await execute(asTransaction(tx))
        : await this.prisma.$transaction(execute);

      return {
        id: row.id,
        email: row.email,
        status: row.status as AccountStatus,
        roles: [input.role],
        lastLoginAt: row.lastLoginAt,
        mfaEnabled: row.totpEnabledAt !== null,
        mfaRequiredAt: row.mfaRequiredAt,
      };
    } catch (error) {
      // Регистрация не идемпотентна: занятый email — доменная ошибка, а не повторный вход.
      if (isUniqueViolation(error)) {
        throw DomainError.conflict('EMAIL_TAKEN', 'Аккаунт с таким email уже существует');
      }
      throw error;
    }
  }

  async grantRole(accountId: string, role: Role): Promise<void> {
    await this.prisma.accountRole.upsert({
      where: { accountId_role: { accountId, role } },
      create: { accountId, role },
      update: {},
    });
  }

  async touchLastLogin(accountId: string, at: Date): Promise<void> {
    await this.prisma.account.update({ where: { id: accountId }, data: { lastLoginAt: at } });
  }

  async listStaff(): Promise<Account[]> {
    const rows = await this.prisma.account.findMany({
      where: { roles: { some: { role: { in: [...STAFF_ROLES] } } } },
      include: {
        roles: { where: { role: { in: [...STAFF_ROLES] } }, select: { role: true } },
      },
      orderBy: { email: 'asc' },
    });
    return rows.map(toAccount);
  }

  async setStaffRoles(
    accountId: string,
    roles: readonly StaffRole[],
    actorUserId: string,
  ): Promise<Account> {
    const row = await this.prisma.$transaction(async (tx) => {
      await tx.accountRole.deleteMany({
        where: { accountId, role: { in: [...STAFF_ROLES], notIn: [...roles] } },
      });
      if (roles.length > 0) {
        await tx.accountRole.createMany({
          data: roles.map((role) => ({ accountId, role })),
          skipDuplicates: true,
        });
      }
      await tx.roleChangeEvent.create({
        data: { accountId, roles: [...roles], actorUserId },
      });
      return tx.account.findUniqueOrThrow({
        where: { id: accountId },
        include: { roles: { select: { role: true } } },
      });
    });
    return toAccount(row);
  }

  async listForAdmin(
    query: AdminAccountListQuery,
  ): Promise<{ readonly items: AdminAccount[]; readonly nextCursor: AccountCursor | null }> {
    const where: Prisma.AccountWhereInput = {
      ...(query.q ? { email: { contains: query.q, mode: 'insensitive' } } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(query.role ? { roles: { some: { role: query.role } } } : {}),
      ...(query.cursor
        ? {
            OR: [
              { createdAt: { lt: query.cursor.createdAt } },
              { createdAt: query.cursor.createdAt, id: { lt: query.cursor.id } },
            ],
          }
        : {}),
    };

    const rows = await this.prisma.account.findMany({
      where,
      include: { roles: { select: { role: true } } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: query.limit + 1,
    });

    const page = rows.slice(0, query.limit);
    const last = page.at(-1);
    return {
      items: page.map(toAdminAccount),
      nextCursor:
        rows.length > query.limit && last
          ? { createdAt: last.createdAt, id: last.id }
          : null,
    };
  }

  async findForAdmin(id: string): Promise<AdminAccount | null> {
    const row = await this.prisma.account.findUnique({
      where: { id },
      include: { roles: { select: { role: true } } },
    });
    return row ? toAdminAccount(row) : null;
  }

  async setStatus(id: string, status: AdminAccountStatus): Promise<AdminAccount | null> {
    // `DELETED` не реактивируется: условие защищает и от гонки с удалением.
    const result = await this.prisma.account.updateMany({
      where: { id, status: { not: 'DELETED' } },
      data: { status },
    });
    if (result.count === 0) {
      return null;
    }
    return this.findForAdmin(id);
  }

  async findMfaState(accountId: string): Promise<AccountMfaState | null> {
    const row = await this.prisma.account.findUnique({
      where: { id: accountId },
      select: { totpSecretEnc: true, totpEnabledAt: true },
    });
    if (!row) {
      return null;
    }
    const recoveryCodesLeft = await this.prisma.recoveryCode.count({
      where: { accountId, usedAt: null },
    });
    return {
      enabled: row.totpEnabledAt !== null,
      secretEnc: row.totpSecretEnc,
      enabledAt: row.totpEnabledAt,
      recoveryCodesLeft,
    };
  }

  async savePendingTotpSecret(accountId: string, secretEnc: string): Promise<void> {
    // Повторный `setup` до подтверждения переписывает секрет, но не трогает флаг включения.
    await this.prisma.account.update({
      where: { id: accountId },
      data: { totpSecretEnc: secretEnc },
    });
  }

  async enableMfa(
    accountId: string,
    at: Date,
    recoveryCodeHashes: readonly string[],
  ): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await tx.account.update({
        where: { id: accountId },
        data: { totpEnabledAt: at, mfaRequiredAt: null },
      });
      await tx.recoveryCode.deleteMany({ where: { accountId } });
      await tx.recoveryCode.createMany({
        data: recoveryCodeHashes.map((codeHash) => ({ accountId, codeHash })),
      });
      await tx.mfaEvent.create({ data: { accountId, type: 'MFA_ENABLED' } });
    });
  }

  async disableMfa(accountId: string, at: Date): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await tx.account.update({
        where: { id: accountId },
        data: { totpSecretEnc: null, totpEnabledAt: null },
      });
      await tx.recoveryCode.deleteMany({ where: { accountId } });
      await tx.mfaEvent.create({ data: { accountId, type: 'MFA_DISABLED', createdAt: at } });
    });
  }

  async consumeRecoveryCode(accountId: string, codeHash: string, at: Date): Promise<boolean> {
    // Условие `usedAt: null` — атомарная защита от повторного использования кода.
    const result = await this.prisma.recoveryCode.updateMany({
      where: { accountId, codeHash, usedAt: null },
      data: { usedAt: at },
    });
    return result.count > 0;
  }

  async recordMfaEvent(accountId: string, type: MfaEventType): Promise<void> {
    await this.prisma.mfaEvent.create({ data: { accountId, type } });
  }

  async markMfaRequired(accountId: string, at: Date): Promise<void> {
    // Требование фиксируется один раз и снимается при включении 2FA (`enableMfa`).
    await this.prisma.account.updateMany({
      where: { id: accountId, mfaRequiredAt: null, totpEnabledAt: null },
      data: { mfaRequiredAt: at },
    });
  }

  async findAiTrainingOptIn(accountId: string): Promise<boolean | null> {
    const row = await this.prisma.account.findUnique({
      where: { id: accountId },
      select: { aiTrainingOptIn: true },
    });
    return row?.aiTrainingOptIn ?? null;
  }

  async setAiTrainingOptIn(accountId: string, optIn: boolean): Promise<void> {
    await this.prisma.account.update({ where: { id: accountId }, data: { aiTrainingOptIn: optIn } });
  }
}

function toAccount(row: AccountRow): Account {
  return {
    id: row.id,
    email: row.email,
    status: row.status as AccountStatus,
    roles: row.roles.map((item) => item.role as Role),
    lastLoginAt: row.lastLoginAt,
    mfaEnabled: row.totpEnabledAt !== null,
    mfaRequiredAt: row.mfaRequiredAt,
  };
}

function toAdminAccount(row: AccountRow): AdminAccount {
  return { ...toAccount(row), createdAt: row.createdAt };
}

function asTransaction(tx: DbTransaction): Prisma.TransactionClient {
  return tx as unknown as Prisma.TransactionClient;
}

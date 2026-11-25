import { Injectable } from '@nestjs/common';
import { isUniqueViolation } from '../../../shared/database/prisma-errors.js';
import { PrismaService } from '../../../shared/database/prisma.service.js';
import { AccountRepository, type CreateAccountInput } from '../domain/account.repository.js';
import type { Account, AccountStatus, Role } from '../domain/account.entity.js';

interface AccountRow {
  id: string;
  email: string;
  status: string;
  lastLoginAt: Date | null;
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

  async createWithRole(input: CreateAccountInput): Promise<Account> {
    try {
      const row = await this.prisma.$transaction(async (tx) => {
        const account = await tx.account.create({
          data: { email: input.email, lastLoginAt: input.lastLoginAt },
        });
        await tx.accountRole.create({ data: { accountId: account.id, role: input.role } });
        return account;
      });

      return {
        id: row.id,
        email: row.email,
        status: row.status as AccountStatus,
        roles: [input.role],
        lastLoginAt: row.lastLoginAt,
      };
    } catch (error) {
      // Два одновременных входа с одним email: проигравший читает созданный аккаунт,
      // вход остаётся идемпотентным без отдельной блокировки.
      if (isUniqueViolation(error)) {
        const existing = await this.findByEmail(input.email);
        if (existing) {
          return existing;
        }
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
}

function toAccount(row: AccountRow): Account {
  return {
    id: row.id,
    email: row.email,
    status: row.status as AccountStatus,
    roles: row.roles.map((item) => item.role as Role),
    lastLoginAt: row.lastLoginAt,
  };
}

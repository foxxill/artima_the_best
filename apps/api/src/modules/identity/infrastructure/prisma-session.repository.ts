import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../shared/database/prisma.service.js';
import type { CreateSessionData, Session } from '../domain/session.entity.js';
import { SessionRepository } from '../domain/session.repository.js';

interface SessionRow {
  id: string;
  accountId: string;
  familyId: string;
  refreshTokenHash: string;
  createdAt: Date;
  expiresAt: Date;
  revokedAt: Date | null;
  replacedBySessionId: string | null;
}

@Injectable()
export class PrismaSessionRepository extends SessionRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async create(data: CreateSessionData): Promise<Session> {
    const row = await this.prisma.session.create({
      data: {
        accountId: data.accountId,
        familyId: data.familyId,
        refreshTokenHash: data.refreshTokenHash,
        expiresAt: data.expiresAt,
        userAgent: data.userAgent,
        ip: data.ip,
      },
    });
    return toSession(row);
  }

  async findByTokenHash(refreshTokenHash: string): Promise<Session | null> {
    const row = await this.prisma.session.findUnique({ where: { refreshTokenHash } });
    return row ? toSession(row) : null;
  }

  async rotate(currentId: string, next: CreateSessionData): Promise<Session> {
    return this.prisma.$transaction(async (tx) => {
      const created = await tx.session.create({
        data: {
          accountId: next.accountId,
          familyId: next.familyId,
          refreshTokenHash: next.refreshTokenHash,
          expiresAt: next.expiresAt,
          userAgent: next.userAgent,
          ip: next.ip,
        },
      });
      await tx.session.update({
        where: { id: currentId },
        data: { revokedAt: new Date(), replacedBySessionId: created.id },
      });
      return toSession(created);
    });
  }

  async revoke(id: string): Promise<void> {
    await this.prisma.session.updateMany({
      where: { id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  async revokeFamily(familyId: string): Promise<void> {
    await this.prisma.session.updateMany({
      where: { familyId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }
}

function toSession(row: SessionRow): Session {
  return {
    id: row.id,
    accountId: row.accountId,
    familyId: row.familyId,
    refreshTokenHash: row.refreshTokenHash,
    createdAt: row.createdAt,
    expiresAt: row.expiresAt,
    revokedAt: row.revokedAt,
    replacedBySessionId: row.replacedBySessionId,
  };
}

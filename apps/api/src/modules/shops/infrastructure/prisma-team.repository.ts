import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../shared/database/prisma.service.js';
import type { InvitableShopRole, ShopRole } from '../domain/shop-permissions.js';
import type {
  CreateInvitationData,
  InvitationStatus,
  RefreshInvitationData,
  ShopInvitation,
  ShopMember,
  UpsertMemberData,
} from '../domain/team.entity.js';
import { TeamRepository } from '../domain/team.repository.js';

interface MemberRow {
  shopId: string;
  accountId: string;
  role: string;
  invitedByUserId: string | null;
  createdAt: Date;
  updatedAt: Date;
}

interface InvitationRow {
  id: string;
  shopId: string;
  email: string;
  role: string;
  status: string;
  invitedByUserId: string;
  expiresAt: Date;
  acceptedAt: Date | null;
  acceptedByUserId: string | null;
  createdAt: Date;
  updatedAt: Date;
}

/** Команда бренда: `shops."ShopMember"` и `shops."ShopInvitation"` (этап 3.4). */
@Injectable()
export class PrismaTeamRepository extends TeamRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async listMembers(shopId: string): Promise<ShopMember[]> {
    const rows = await this.prisma.shopMember.findMany({
      where: { shopId },
      orderBy: [{ createdAt: 'asc' }, { accountId: 'asc' }],
    });
    return rows.map(toMember);
  }

  async findMember(shopId: string, accountId: string): Promise<ShopMember | null> {
    const row = await this.prisma.shopMember.findUnique({
      where: { shopId_accountId: { shopId, accountId } },
    });
    return row ? toMember(row) : null;
  }

  async findMembershipByAccount(accountId: string): Promise<ShopMember | null> {
    const row = await this.prisma.shopMember.findFirst({
      where: { accountId },
      orderBy: { createdAt: 'asc' },
    });
    return row ? toMember(row) : null;
  }

  countMembers(shopId: string): Promise<number> {
    return this.prisma.shopMember.count({ where: { shopId } });
  }

  async upsertMember(data: UpsertMemberData): Promise<ShopMember> {
    const row = await this.prisma.shopMember.upsert({
      where: { shopId_accountId: { shopId: data.shopId, accountId: data.accountId } },
      create: {
        shopId: data.shopId,
        accountId: data.accountId,
        role: data.role,
        invitedByUserId: data.invitedByUserId,
      },
      update: { role: data.role },
    });
    return toMember(row);
  }

  async removeMember(shopId: string, accountId: string): Promise<boolean> {
    const result = await this.prisma.shopMember.deleteMany({ where: { shopId, accountId } });
    return result.count > 0;
  }

  async listInvitations(shopId: string): Promise<ShopInvitation[]> {
    const rows = await this.prisma.shopInvitation.findMany({
      where: { shopId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
    return rows.map(toInvitation);
  }

  async findInvitationById(shopId: string, invitationId: string): Promise<ShopInvitation | null> {
    const row = await this.prisma.shopInvitation.findFirst({
      where: { id: invitationId, shopId },
    });
    return row ? toInvitation(row) : null;
  }

  async findInvitationByTokenHash(tokenHash: string): Promise<ShopInvitation | null> {
    const row = await this.prisma.shopInvitation.findUnique({ where: { tokenHash } });
    return row ? toInvitation(row) : null;
  }

  async findPendingInvitation(shopId: string, email: string): Promise<ShopInvitation | null> {
    const row = await this.prisma.shopInvitation.findFirst({
      where: { shopId, email, status: 'PENDING' },
    });
    return row ? toInvitation(row) : null;
  }

  countPendingInvitations(shopId: string): Promise<number> {
    return this.prisma.shopInvitation.count({ where: { shopId, status: 'PENDING' } });
  }

  async createInvitation(data: CreateInvitationData): Promise<ShopInvitation> {
    const row = await this.prisma.shopInvitation.create({
      data: {
        shopId: data.shopId,
        email: data.email,
        role: data.role,
        tokenHash: data.tokenHash,
        invitedByUserId: data.invitedByUserId,
        expiresAt: data.expiresAt,
      },
    });
    return toInvitation(row);
  }

  async refreshInvitation(data: RefreshInvitationData): Promise<ShopInvitation> {
    const row = await this.prisma.shopInvitation.update({
      where: { id: data.invitationId },
      data: {
        role: data.role,
        tokenHash: data.tokenHash,
        invitedByUserId: data.invitedByUserId,
        expiresAt: data.expiresAt,
      },
    });
    return toInvitation(row);
  }

  async setInvitationStatus(
    invitationId: string,
    status: InvitationStatus,
    acceptedByUserId?: string | null,
  ): Promise<ShopInvitation | null> {
    const existing = await this.prisma.shopInvitation.findUnique({ where: { id: invitationId } });
    if (!existing) {
      return null;
    }
    const row = await this.prisma.shopInvitation.update({
      where: { id: invitationId },
      data: {
        status,
        acceptedAt: status === 'ACCEPTED' ? new Date() : existing.acceptedAt,
        acceptedByUserId: status === 'ACCEPTED' ? (acceptedByUserId ?? null) : existing.acceptedByUserId,
      },
    });
    return toInvitation(row);
  }
}

function toMember(row: MemberRow): ShopMember {
  return {
    shopId: row.shopId,
    accountId: row.accountId,
    role: row.role as ShopRole,
    invitedByUserId: row.invitedByUserId,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function toInvitation(row: InvitationRow): ShopInvitation {
  return {
    id: row.id,
    shopId: row.shopId,
    email: row.email,
    role: row.role as InvitableShopRole,
    status: row.status as InvitationStatus,
    invitedByUserId: row.invitedByUserId,
    expiresAt: row.expiresAt,
    acceptedAt: row.acceptedAt,
    acceptedByUserId: row.acceptedByUserId,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

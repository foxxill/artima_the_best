import type { InvitableShopRole, ShopRole } from './shop-permissions.js';

/** Статусы приглашения в команду бренда (этап 3.4, `AUTH-07`). */
export const INVITATION_STATUSES = [
  'PENDING',
  'ACCEPTED',
  'DECLINED',
  'REVOKED',
  'EXPIRED',
] as const;

export type InvitationStatus = (typeof INVITATION_STATUSES)[number];

/**
 * Участник команды бренда: владелец в таблицу не пишется — он `Shop.ownerUserId`,
 * остальные участники хранятся здесь по одной роли на бренд.
 */
export interface ShopMember {
  readonly shopId: string;
  readonly accountId: string;
  readonly role: ShopRole;
  readonly invitedByUserId: string | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

/** Приглашение в команду: в БД только sha256 токена, сам токен уходит письмом. */
export interface ShopInvitation {
  readonly id: string;
  readonly shopId: string;
  readonly email: string;
  readonly role: InvitableShopRole;
  readonly status: InvitationStatus;
  readonly invitedByUserId: string;
  readonly expiresAt: Date;
  readonly acceptedAt: Date | null;
  readonly acceptedByUserId: string | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface CreateInvitationData {
  readonly shopId: string;
  readonly email: string;
  readonly role: InvitableShopRole;
  readonly tokenHash: string;
  readonly invitedByUserId: string;
  readonly expiresAt: Date;
}

/** Повторное приглашение того же email: срок и роль обновляются у ожидающей записи. */
export interface RefreshInvitationData {
  readonly invitationId: string;
  readonly role: InvitableShopRole;
  readonly tokenHash: string;
  readonly invitedByUserId: string;
  readonly expiresAt: Date;
}

export interface UpsertMemberData {
  readonly shopId: string;
  readonly accountId: string;
  readonly role: InvitableShopRole;
  readonly invitedByUserId: string | null;
}

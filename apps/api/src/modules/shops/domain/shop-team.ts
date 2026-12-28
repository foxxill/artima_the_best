import { DomainError } from '../../../shared/kernel/errors/domain-error.js';
import type { InvitationStatus, ShopInvitation } from './team.entity.js';

/** Срок жизни приглашения в команду бренда (этап 3.4, план §4.5.4). */
export const INVITATION_TTL_DAYS = 7;

/**
 * Предел команды P0: владелец + до двух участников. В лимит входят и ожидающие
 * приглашения — иначе бренд мог бы пригласить больше людей, чем разрешено.
 */
export const TEAM_MEMBER_LIMIT = 2;

/** Срок приглашения: `now + 7 дней`. */
export function invitationExpiresAt(now: Date): Date {
  return new Date(now.getTime() + INVITATION_TTL_DAYS * 24 * 60 * 60 * 1000);
}

/** Приглашение просрочено: срок вышел или статус уже `EXPIRED`. */
export function isInvitationExpired(
  invitation: Pick<ShopInvitation, 'status' | 'expiresAt'>,
  now: Date,
): boolean {
  return invitation.status === 'EXPIRED' || invitation.expiresAt.getTime() <= now.getTime();
}

/**
 * Приглашение можно принять или отклонить, только пока оно ожидает решения.
 * Просроченное — `410 INVITATION_EXPIRED`, использованное — `409 INVITATION_ALREADY_USED`.
 */
export function assertInvitationPending(
  invitation: Pick<ShopInvitation, 'status' | 'expiresAt'>,
  now: Date,
): void {
  if (invitation.status === 'PENDING' && !isInvitationExpired(invitation, now)) {
    return;
  }
  if (isInvitationExpired(invitation, now)) {
    throw DomainError.gone('INVITATION_EXPIRED', 'Срок приглашения истёк', {
      expiresAt: invitation.expiresAt,
    });
  }
  throw DomainError.conflict('INVITATION_ALREADY_USED', 'Приглашение уже использовано', {
    status: invitation.status,
  });
}

/** Лимит команды: считаются участники и ожидающие приглашения. */
export function assertTeamLimit(members: number, pendingInvitations: number): void {
  if (members + pendingInvitations >= TEAM_MEMBER_LIMIT) {
    throw DomainError.conflict('TEAM_LIMIT_REACHED', 'В команде бренда уже максимум участников', {
      limit: TEAM_MEMBER_LIMIT,
      members,
      pendingInvitations,
    });
  }
}

/** Владелец один: его нельзя удалить, понизить или пригласить повторно. */
export function assertNotOwner(): never {
  throw DomainError.conflict('CANNOT_REMOVE_OWNER', 'Владельца бренда нельзя изменить или удалить');
}

/** Статус приглашения, который закрывает его без принятия. */
export const CLOSED_INVITATION_STATUSES: readonly InvitationStatus[] = [
  'ACCEPTED',
  'DECLINED',
  'REVOKED',
  'EXPIRED',
];

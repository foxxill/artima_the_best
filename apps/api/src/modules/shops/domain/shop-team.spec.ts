import { describe, expect, it } from 'vitest';
import { DomainError } from '../../../shared/kernel/errors/domain-error.js';
import {
  assertInvitationPending,
  assertNotOwner,
  assertTeamLimit,
  INVITATION_TTL_DAYS,
  invitationExpiresAt,
  isInvitationExpired,
  TEAM_MEMBER_LIMIT,
} from './shop-team.js';

const NOW = new Date('2026-12-28T10:00:00.000Z');

function invitation(status: 'PENDING' | 'ACCEPTED' | 'DECLINED' | 'REVOKED' | 'EXPIRED', expiresAt: Date) {
  return { status, expiresAt } as const;
}

describe('правила команды бренда (этап 3.4)', () => {
  it('приглашение живёт 7 дней', () => {
    expect(INVITATION_TTL_DAYS).toBe(7);
    expect(invitationExpiresAt(NOW).toISOString()).toBe('2027-01-04T10:00:00.000Z');
  });

  it('просроченным считается истёкший срок и статус EXPIRED', () => {
    expect(isInvitationExpired(invitation('PENDING', new Date(NOW.getTime() + 1)), NOW)).toBe(false);
    expect(isInvitationExpired(invitation('PENDING', NOW), NOW)).toBe(true);
    expect(isInvitationExpired(invitation('PENDING', new Date(NOW.getTime() - 1)), NOW)).toBe(true);
    expect(isInvitationExpired(invitation('EXPIRED', new Date(NOW.getTime() + 1000)), NOW)).toBe(true);
  });

  it('принять можно только ожидающее и не просроченное приглашение', () => {
    expect(() =>
      assertInvitationPending(invitation('PENDING', new Date(NOW.getTime() + 1000)), NOW),
    ).not.toThrow();

    expect(() => assertInvitationPending(invitation('PENDING', NOW), NOW)).toThrowError(
      expect.objectContaining({ code: 'INVITATION_EXPIRED', httpStatus: 410 }),
    );
    for (const status of ['ACCEPTED', 'DECLINED', 'REVOKED'] as const) {
      expect(() =>
        assertInvitationPending(invitation(status, new Date(NOW.getTime() + 1000)), NOW),
      ).toThrowError(expect.objectContaining({ code: 'INVITATION_ALREADY_USED', httpStatus: 409 }));
    }
  });

  it('лимит P0: владелец плюс два участника, ожидающие приглашения считаются', () => {
    expect(TEAM_MEMBER_LIMIT).toBe(2);
    expect(() => assertTeamLimit(0, 0)).not.toThrow();
    expect(() => assertTeamLimit(1, 0)).not.toThrow();
    expect(() => assertTeamLimit(0, 1)).not.toThrow();
    expect(() => assertTeamLimit(2, 0)).toThrowError(
      expect.objectContaining({ code: 'TEAM_LIMIT_REACHED', httpStatus: 409 }),
    );
    expect(() => assertTeamLimit(1, 1)).toThrowError(
      expect.objectContaining({ code: 'TEAM_LIMIT_REACHED' }),
    );
    expect(() => assertTeamLimit(0, 2)).toThrowError(
      expect.objectContaining({ code: 'TEAM_LIMIT_REACHED' }),
    );
  });

  it('владелец не удаляется и не меняет роль', () => {
    expect(() => assertNotOwner()).toThrowError(DomainError);
    try {
      assertNotOwner();
    } catch (error) {
      expect((error as DomainError).code).toBe('CANNOT_REMOVE_OWNER');
      expect((error as DomainError).httpStatus).toBe(409);
    }
  });
});

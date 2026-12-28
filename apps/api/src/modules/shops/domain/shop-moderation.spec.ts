import { describe, expect, it } from 'vitest';
import type { ShopStatus } from './shop.entity.js';
import { assertModerationNotes, nextShopStatus } from './shop-moderation.js';

const ALL_STATUSES: readonly ShopStatus[] = [
  'DRAFT',
  'PENDING_REVIEW',
  'CHANGES_REQUESTED',
  'REJECTED',
  'WAITLISTED',
  'ACTIVE',
  'SUSPENDED',
  'CLOSED',
  'ON_VACATION',
  'RESTRICTED',
];

describe('nextShopStatus', () => {
  const allowed: readonly [ShopStatus, Parameters<typeof nextShopStatus>[1], ShopStatus][] = [
    ['DRAFT', 'SUBMIT', 'PENDING_REVIEW'],
    ['CHANGES_REQUESTED', 'SUBMIT', 'PENDING_REVIEW'],
    ['REJECTED', 'SUBMIT', 'PENDING_REVIEW'],
    ['PENDING_REVIEW', 'WITHDRAW', 'DRAFT'],
    ['CHANGES_REQUESTED', 'WITHDRAW', 'DRAFT'],
    ['PENDING_REVIEW', 'APPROVE', 'ACTIVE'],
    ['PENDING_REVIEW', 'REQUEST_CHANGES', 'CHANGES_REQUESTED'],
    ['PENDING_REVIEW', 'REJECT', 'REJECTED'],
    ['PENDING_REVIEW', 'WAITLIST', 'WAITLISTED'],
    ['ACTIVE', 'SUSPEND', 'SUSPENDED'],
    ['ON_VACATION', 'SUSPEND', 'SUSPENDED'],
    ['RESTRICTED', 'SUSPEND', 'SUSPENDED'],
    ['SUSPENDED', 'REINSTATE', 'ACTIVE'],
    ['ACTIVE', 'RECHECK', 'PENDING_REVIEW'],
    ['SUSPENDED', 'RECHECK', 'PENDING_REVIEW'],
    ['ON_VACATION', 'RECHECK', 'PENDING_REVIEW'],
    ['RESTRICTED', 'RECHECK', 'PENDING_REVIEW'],
  ];

  it.each(allowed)('%s + %s → %s', (from, action, to) => {
    expect(nextShopStatus(from, action)).toBe(to);
  });

  const allowedSet = new Set(allowed.map(([from, action]) => `${from}:${action}`));
  const actions = [
    'SUBMIT',
    'WITHDRAW',
    'APPROVE',
    'REQUEST_CHANGES',
    'REJECT',
    'WAITLIST',
    'SUSPEND',
    'REINSTATE',
    'RECHECK',
  ] as const;

  it('все остальные пары дают 412 INVALID_STATUS_TRANSITION', () => {
    for (const from of ALL_STATUSES) {
      for (const action of actions) {
        if (allowedSet.has(`${from}:${action}`)) {
          continue;
        }
        expect(() => nextShopStatus(from, action)).toThrowError(
          expect.objectContaining({ code: 'INVALID_STATUS_TRANSITION', httpStatus: 412 }),
        );
      }
    }
  });
});

describe('assertModerationNotes', () => {
  it('APPROVE не требует пояснений', () => {
    expect(() => assertModerationNotes('APPROVE', {})).not.toThrow();
  });

  it('без внутренней причины — 422 MODERATION_REASON_REQUIRED', () => {
    expect(() => assertModerationNotes('REINSTATE', { internalReason: '  ' })).toThrowError(
      expect.objectContaining({ code: 'MODERATION_REASON_REQUIRED', httpStatus: 422 }),
    );
  });

  it('REQUEST_CHANGES/REJECT/WAITLIST/SUSPEND/RECHECK требуют публичное сообщение', () => {
    for (const action of ['REQUEST_CHANGES', 'REJECT', 'WAITLIST', 'SUSPEND', 'RECHECK'] as const) {
      expect(() =>
        assertModerationNotes(action, { internalReason: 'причина' }),
      ).toThrowError(
        expect.objectContaining({ code: 'MODERATION_MESSAGE_REQUIRED', httpStatus: 422 }),
      );
    }
  });

  it('REINSTATE и APPROVE обходятся без публичного сообщения', () => {
    expect(() =>
      assertModerationNotes('REINSTATE', { internalReason: 'проверено' }),
    ).not.toThrow();
  });

  it('с причиной и сообщением проходит', () => {
    expect(() =>
      assertModerationNotes('SUSPEND', {
        internalReason: 'жалоба',
        publicMessage: 'Бренд приостановлен до выяснения',
      }),
    ).not.toThrow();
  });
});

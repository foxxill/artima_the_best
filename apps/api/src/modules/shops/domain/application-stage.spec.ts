import { describe, expect, it } from 'vitest';
import type { ApplicationStage } from './application.entity.js';
import { APPLICATION_STAGES } from './application.entity.js';
import {
  ACTIVE_APPLICATION_STAGES,
  assertCanReapply,
  computeReapplyAfter,
  DEFAULT_REAPPLY_DAYS,
  isActiveStage,
  nextApplicationStage,
  shopStatusForStage,
  type ApplicationAction,
} from './application-stage.js';

const ACTIONS: readonly ApplicationAction[] = [
  'SUBMIT',
  'RESUBMIT',
  'WITHDRAW',
  'TAKE',
  'REQUEST_CHANGES',
  'APPROVE',
  'REJECT',
  'WAITLIST',
];

describe('nextApplicationStage', () => {
  const allowed: readonly [ApplicationStage, ApplicationAction, ApplicationStage][] = [
    ['DRAFT', 'SUBMIT', 'SUBMITTED'],
    ['CHANGES_REQUESTED', 'RESUBMIT', 'IN_REVIEW'],
    ['SUBMITTED', 'WITHDRAW', 'WITHDRAWN'],
    ['IN_REVIEW', 'WITHDRAW', 'WITHDRAWN'],
    ['CHANGES_REQUESTED', 'WITHDRAW', 'WITHDRAWN'],
    ['SUBMITTED', 'TAKE', 'IN_REVIEW'],
    ['SUBMITTED', 'REQUEST_CHANGES', 'CHANGES_REQUESTED'],
    ['IN_REVIEW', 'REQUEST_CHANGES', 'CHANGES_REQUESTED'],
    ['SUBMITTED', 'APPROVE', 'APPROVED'],
    ['IN_REVIEW', 'APPROVE', 'APPROVED'],
    ['SUBMITTED', 'REJECT', 'REJECTED'],
    ['IN_REVIEW', 'REJECT', 'REJECTED'],
    ['SUBMITTED', 'WAITLIST', 'WAITLISTED'],
    ['IN_REVIEW', 'WAITLIST', 'WAITLISTED'],
  ];

  it.each(allowed)('%s + %s → %s', (from, action, to) => {
    expect(nextApplicationStage(from, action)).toBe(to);
  });

  it('все остальные пары дают 412 INVALID_STATUS_TRANSITION', () => {
    const allowedSet = new Set(allowed.map(([from, action]) => `${from}:${action}`));
    for (const from of APPLICATION_STAGES) {
      for (const action of ACTIONS) {
        if (allowedSet.has(`${from}:${action}`)) {
          continue;
        }
        expect(() => nextApplicationStage(from, action)).toThrowError(
          expect.objectContaining({ code: 'INVALID_STATUS_TRANSITION', httpStatus: 412 }),
        );
      }
    }
  });

  it('терминальные стадии не двигаются ни одним действием', () => {
    for (const stage of ['APPROVED', 'REJECTED', 'WAITLISTED', 'WITHDRAWN'] as const) {
      for (const action of ACTIONS) {
        expect(() => nextApplicationStage(stage, action)).toThrowError(
          expect.objectContaining({ code: 'INVALID_STATUS_TRANSITION' }),
        );
      }
    }
  });
});

describe('computeReapplyAfter', () => {
  const decisionAt = new Date('2026-03-01T12:00:00.000Z');

  it('по умолчанию прибавляет 90 дней', () => {
    expect(DEFAULT_REAPPLY_DAYS).toBe(90);
    expect(computeReapplyAfter(decisionAt).toISOString()).toBe('2026-05-30T12:00:00.000Z');
  });

  it('учитывает срок куратора', () => {
    expect(computeReapplyAfter(decisionAt, 30).toISOString()).toBe('2026-03-31T12:00:00.000Z');
  });
});

describe('assertCanReapply', () => {
  const reapplyAfter = new Date('2026-05-30T12:00:00.000Z');

  it('ранняя повторная подача — 409 REAPPLY_TOO_EARLY со сроком', () => {
    expect(() => assertCanReapply(reapplyAfter, new Date('2026-05-01T00:00:00.000Z'))).toThrowError(
      expect.objectContaining({
        code: 'REAPPLY_TOO_EARLY',
        httpStatus: 409,
        meta: { reapplyAfter: reapplyAfter.toISOString() },
      }),
    );
  });

  it('в день срока и позже подача разрешена', () => {
    expect(() => assertCanReapply(reapplyAfter, reapplyAfter)).not.toThrow();
    expect(() => assertCanReapply(reapplyAfter, new Date('2026-06-01T00:00:00.000Z'))).not.toThrow();
  });

  it('без срока (старые заявки) подача разрешена', () => {
    expect(() => assertCanReapply(null, new Date('2026-01-01T00:00:00.000Z'))).not.toThrow();
  });
});

describe('shopStatusForStage', () => {
  it('зеркалит жизненный цикл бренда', () => {
    expect(shopStatusForStage('DRAFT')).toBe('DRAFT');
    expect(shopStatusForStage('SUBMITTED')).toBe('PENDING_REVIEW');
    expect(shopStatusForStage('IN_REVIEW')).toBe('PENDING_REVIEW');
    expect(shopStatusForStage('CHANGES_REQUESTED')).toBe('CHANGES_REQUESTED');
    expect(shopStatusForStage('APPROVED')).toBe('ACTIVE');
    expect(shopStatusForStage('REJECTED')).toBe('REJECTED');
    expect(shopStatusForStage('WAITLISTED')).toBe('WAITLISTED');
    expect(shopStatusForStage('WITHDRAWN')).toBe('DRAFT');
  });
});

describe('isActiveStage', () => {
  it('активны только незавершённые стадии', () => {
    expect(ACTIVE_APPLICATION_STAGES).toEqual([
      'DRAFT',
      'SUBMITTED',
      'IN_REVIEW',
      'CHANGES_REQUESTED',
    ]);
    expect(isActiveStage('DRAFT')).toBe(true);
    expect(isActiveStage('CHANGES_REQUESTED')).toBe(true);
    expect(isActiveStage('APPROVED')).toBe(false);
    expect(isActiveStage('WITHDRAWN')).toBe(false);
  });
});

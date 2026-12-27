import { describe, expect, it } from 'vitest';
import { isDomainError } from '../../../shared/kernel/errors/domain-error.js';
import {
  assertDecisionReasons,
  assertPublishAllowed,
  MODERATION_RISK_WEIGHT,
  moderationRisk,
  nextReviewState,
  requiresManualReview,
  reviewDeadline,
  type ManualReviewInput,
} from './moderation-queue.js';

const BASE: ManualReviewInput = {
  reviewedCount: 25,
  categoryPath: '/dom-i-interer/dekor/',
  riskSlugs: ['ukrasheniya', 'svechi', 'kollektsionnoe'],
  newShopLimit: 10,
};

function codeOf(fn: () => void): string | null {
  try {
    fn();
    return null;
  } catch (error) {
    return isDomainError(error) ? error.code : 'UNKNOWN';
  }
}

describe('правило очереди (TS-03, AI-A02)', () => {
  it('риск-категория — HIGH даже у бренда с историей', () => {
    expect(
      moderationRisk({ ...BASE, categoryPath: '/aksessuary/ukrasheniya/sergi/' }),
    ).toBe('HIGH');
    expect(moderationRisk({ ...BASE, categoryPath: '/dom-i-interer/svechi/' })).toBe('HIGH');
  });

  it('первые товары бренда — NEW_SHOP, дальше LOW', () => {
    expect(moderationRisk({ ...BASE, reviewedCount: 9 })).toBe('NEW_SHOP');
    expect(moderationRisk({ ...BASE, reviewedCount: 10 })).toBe('LOW');
    expect(requiresManualReview({ ...BASE, reviewedCount: 0 })).toBe(true);
    expect(requiresManualReview({ ...BASE, reviewedCount: 10 })).toBe(false);
  });

  it('риск-категория важнее в сортировке очереди', () => {
    expect(MODERATION_RISK_WEIGHT.HIGH).toBeGreaterThan(MODERATION_RISK_WEIGHT.NEW_SHOP);
    expect(MODERATION_RISK_WEIGHT.NEW_SHOP).toBeGreaterThan(MODERATION_RISK_WEIGHT.LOW);
  });
});

describe('машина состояний проверки', () => {
  it('take: PENDING → IN_REVIEW, остальные состояния — 412', () => {
    expect(nextReviewState('PENDING', 'TAKE')).toBe('IN_REVIEW');
    expect(codeOf(() => nextReviewState('AUTO_REVIEW', 'TAKE'))).toBe('INVALID_STATUS_TRANSITION');
    expect(codeOf(() => nextReviewState('IN_REVIEW', 'TAKE'))).toBe('INVALID_STATUS_TRANSITION');
  });

  it('approve и request-changes работают только в очереди', () => {
    expect(nextReviewState('PENDING', 'APPROVE')).toBe('AUTO_REVIEW');
    expect(nextReviewState('IN_REVIEW', 'APPROVE')).toBe('AUTO_REVIEW');
    expect(nextReviewState('IN_REVIEW', 'REQUEST_CHANGES')).toBe('CHANGES_REQUESTED');
    expect(codeOf(() => nextReviewState('NONE', 'APPROVE'))).toBe('INVALID_STATUS_TRANSITION');
    expect(codeOf(() => nextReviewState('AUTO_REVIEW', 'REQUEST_CHANGES'))).toBe(
      'INVALID_STATUS_TRANSITION',
    );
  });

  it('hide из очереди возвращает на исправление, а опубликованный не трогает состояние', () => {
    expect(nextReviewState('PENDING', 'HIDE')).toBe('CHANGES_REQUESTED');
    expect(nextReviewState('IN_REVIEW', 'HIDE')).toBe('CHANGES_REQUESTED');
    expect(nextReviewState('AUTO_REVIEW', 'HIDE')).toBeNull();
  });

  it('escalate только фиксирует событие и требует товар в очереди', () => {
    expect(nextReviewState('IN_REVIEW', 'ESCALATE')).toBeNull();
    expect(codeOf(() => nextReviewState('NONE', 'ESCALATE'))).toBe('INVALID_STATUS_TRANSITION');
  });
});

describe('причины решения из словаря', () => {
  const dictionary = ['MISLEADING', 'COUNTERFEIT', 'OTHER'];

  it('request-changes и hide без причины — 422 MODERATION_REASON_REQUIRED', () => {
    expect(
      codeOf(() =>
        assertDecisionReasons('REQUEST_CHANGES', { decisionCode: null, fieldReasons: {} }, dictionary),
      ),
    ).toBe('MODERATION_REASON_REQUIRED');
    expect(
      codeOf(() => assertDecisionReasons('HIDE', { decisionCode: '', fieldReasons: {} }, dictionary)),
    ).toBe('MODERATION_REASON_REQUIRED');
  });

  it('причина по полю тоже считается причиной', () => {
    expect(
      codeOf(() =>
        assertDecisionReasons(
          'REQUEST_CHANGES',
          { decisionCode: null, fieldReasons: { description: ['MISLEADING'] } },
          dictionary,
        ),
      ),
    ).toBeNull();
  });

  it('код вне словаря — 422 MODERATION_REASON_UNKNOWN', () => {
    expect(
      codeOf(() =>
        assertDecisionReasons('REQUEST_CHANGES', { decisionCode: 'NOPE', fieldReasons: {} }, dictionary),
      ),
    ).toBe('MODERATION_REASON_UNKNOWN');
    expect(
      codeOf(() =>
        assertDecisionReasons(
          'REQUEST_CHANGES',
          { decisionCode: null, fieldReasons: { images: ['NOPE'] } },
          dictionary,
        ),
      ),
    ).toBe('MODERATION_REASON_UNKNOWN');
  });

  it('approve и take без причины допустимы, но код проверяется', () => {
    expect(
      codeOf(() => assertDecisionReasons('APPROVE', { decisionCode: null, fieldReasons: {} }, dictionary)),
    ).toBeNull();
    expect(
      codeOf(() => assertDecisionReasons('APPROVE', { decisionCode: 'NOPE', fieldReasons: {} }, dictionary)),
    ).toBe('MODERATION_REASON_UNKNOWN');
  });
});

describe('мягкий гейт публикации', () => {
  it('товар в очереди ждёт решения — 412, на исправлении — 422 с замечаниями', () => {
    expect(codeOf(() => assertPublishAllowed('PENDING', []))).toBe('MODERATION_REQUIRED');
    expect(codeOf(() => assertPublishAllowed('IN_REVIEW', []))).toBe('MODERATION_REQUIRED');
    expect(codeOf(() => assertPublishAllowed('CHANGES_REQUESTED', []))).toBe(
      'QUALITY_CHANGES_REQUIRED',
    );
    expect(codeOf(() => assertPublishAllowed('NONE', []))).toBeNull();
    expect(codeOf(() => assertPublishAllowed('AUTO_REVIEW', []))).toBeNull();
  });
});

describe('срок решения', () => {
  it('считается от текущего момента в часах конфига', () => {
    const now = new Date('2026-01-01T00:00:00.000Z');
    expect(reviewDeadline(now, 24).toISOString()).toBe('2026-01-02T00:00:00.000Z');
  });
});

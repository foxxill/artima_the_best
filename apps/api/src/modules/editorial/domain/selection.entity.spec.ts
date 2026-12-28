import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SELECTION_TTL_DAYS,
  assertSelectionRevocable,
  isSelectionActive,
  isSelectionDue,
  resolveSelectionExpiry,
  type EditorialSelection,
} from './selection.entity.js';

const NOW = new Date('2026-01-01T00:00:00.000Z');
const DAY = 24 * 60 * 60 * 1000;

function selection(overrides: Partial<EditorialSelection> = {}): EditorialSelection {
  return {
    id: 'sel-1',
    targetType: 'PRODUCT',
    targetId: 'p1',
    collectionId: null,
    status: 'ACTIVE',
    expiresAt: new Date(NOW.getTime() + 10 * DAY),
    createdByUserId: 'editor-1',
    revokedAt: null,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

describe('selection.entity', () => {
  it('без срока метка живёт 60 дней (D-17)', () => {
    expect(DEFAULT_SELECTION_TTL_DAYS).toBe(60);
    expect(resolveSelectionExpiry(undefined, NOW, DEFAULT_SELECTION_TTL_DAYS)).toEqual(
      new Date(NOW.getTime() + 60 * DAY),
    );
  });

  it('явный срок сохраняется как есть', () => {
    const expiresAt = new Date(NOW.getTime() + 5 * DAY);
    expect(resolveSelectionExpiry(expiresAt, NOW, DEFAULT_SELECTION_TTL_DAYS)).toBe(expiresAt);
  });

  it('активная метка со сроком в будущем активна, истёкшая — нет', () => {
    expect(isSelectionActive(selection(), NOW)).toBe(true);
    expect(isSelectionActive(selection({ expiresAt: NOW }), NOW)).toBe(false);
    expect(isSelectionActive(selection({ status: 'EXPIRED' }), NOW)).toBe(false);
    expect(isSelectionActive(selection({ status: 'REVOKED' }), NOW)).toBe(false);
  });

  it('просроченная активная метка попадает под автоснятие воркером', () => {
    expect(isSelectionDue(selection({ expiresAt: new Date(NOW.getTime() - DAY) }), NOW)).toBe(true);
    expect(isSelectionDue(selection(), NOW)).toBe(false);
    expect(isSelectionDue(selection({ status: 'REVOKED' }), NOW)).toBe(false);
  });

  it('отзыв возможен только у активной метки', () => {
    expect(() => assertSelectionRevocable(selection())).not.toThrow();
    expect(() => assertSelectionRevocable(selection({ status: 'EXPIRED' }))).toThrowError(
      expect.objectContaining({ code: 'INVALID_STATUS_TRANSITION', httpStatus: 412 }),
    );
    expect(() => assertSelectionRevocable(selection({ status: 'REVOKED' }))).toThrowError(
      expect.objectContaining({ code: 'INVALID_STATUS_TRANSITION' }),
    );
  });
});

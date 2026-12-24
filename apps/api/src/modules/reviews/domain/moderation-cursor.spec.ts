import { describe, expect, it } from 'vitest';
import { decodeModerationCursor, encodeModerationCursor } from './moderation-cursor.js';

const cursor = { updatedAt: new Date('2026-01-02T03:04:05.000Z'), id: 'review-12345678' };

describe('moderation-cursor', () => {
  it('кодирует и декодирует пару updatedAt + id', () => {
    const raw = encodeModerationCursor(cursor);

    expect(decodeModerationCursor(raw)).toEqual(cursor);
  });

  it('отклоняет мусор, чужую версию, битую дату и недопустимый id', () => {
    expect(decodeModerationCursor('not-a-cursor')).toBeNull();
    expect(
      decodeModerationCursor(
        Buffer.from('v2|2026-01-02T03:04:05.000Z|review-12345678').toString('base64url'),
      ),
    ).toBeNull();
    expect(
      decodeModerationCursor(
        Buffer.from('v1|not-a-date|review-12345678').toString('base64url'),
      ),
    ).toBeNull();
    expect(
      decodeModerationCursor(Buffer.from('v1|2026-01-02T03:04:05.000Z|!').toString('base64url')),
    ).toBeNull();
  });
});
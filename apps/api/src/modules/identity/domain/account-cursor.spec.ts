import { describe, expect, it } from 'vitest';
import { decodeAccountCursor, encodeAccountCursor } from './account-cursor.js';

const createdAt = new Date('2026-12-24T10:15:30.123Z');

describe('account-cursor', () => {
  it('кодирует и декодирует пару createdAt + id', () => {
    const encoded = encodeAccountCursor({ createdAt, id: 'acc-12345678' });

    expect(decodeAccountCursor(encoded)).toEqual({ createdAt, id: 'acc-12345678' });
  });

  it('мусор, неверная версия, дата и id дают null', () => {
    expect(decodeAccountCursor('not-base64-@@')).toBeNull();
    expect(decodeAccountCursor(Buffer.from('v2|2026-12-24T10:15:30.123Z|acc-12345678').toString('base64url'))).toBeNull();
    expect(decodeAccountCursor(Buffer.from('v1|not-a-date|acc-12345678').toString('base64url'))).toBeNull();
    expect(decodeAccountCursor(Buffer.from('v1|2026-12-24T10:15:30.123Z|bad id!').toString('base64url'))).toBeNull();
  });
});
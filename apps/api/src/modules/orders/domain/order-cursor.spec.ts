import { describe, expect, it } from 'vitest';
import { decodeOrderCursor, encodeOrderCursor } from './order-cursor.js';

const createdAt = new Date('2026-12-24T12:00:00.500Z');

describe('order-cursor', () => {
  it('кодирует и декодирует пару createdAt + id', () => {
    const encoded = encodeOrderCursor({ createdAt, id: 'ord-12345678' });

    expect(decodeOrderCursor(encoded)).toEqual({ createdAt, id: 'ord-12345678' });
  });

  it('мусор, неверная версия, дата и id дают null', () => {
    expect(decodeOrderCursor('not-base64-@@')).toBeNull();
    expect(
      decodeOrderCursor(
        Buffer.from('v2|2026-12-24T12:00:00.500Z|ord-12345678').toString('base64url'),
      ),
    ).toBeNull();
    expect(
      decodeOrderCursor(
        Buffer.from('v1|not-a-date|ord-12345678').toString('base64url'),
      ),
    ).toBeNull();
    expect(
      decodeOrderCursor(
        Buffer.from('v1|2026-12-24T12:00:00.500Z|bad id!').toString('base64url'),
      ),
    ).toBeNull();
  });
});
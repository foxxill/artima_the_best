import { describe, expect, it } from 'vitest';
import { assertProductModerationNotes } from './product-moderation.js';

describe('assertProductModerationNotes', () => {
  it('без внутренней причины — 422 MODERATION_REASON_REQUIRED', () => {
    expect(() => assertProductModerationNotes('HIDE', { publicMessage: 'Скрыто до проверки' })).toThrowError(
      expect.objectContaining({ code: 'MODERATION_REASON_REQUIRED', httpStatus: 422 }),
    );
    expect(() => assertProductModerationNotes('RESTORE', { internalReason: '  ' })).toThrowError(
      expect.objectContaining({ code: 'MODERATION_REASON_REQUIRED', httpStatus: 422 }),
    );
  });

  it('скрытие требует публичное сообщение для бренда', () => {
    expect(() =>
      assertProductModerationNotes('HIDE', { internalReason: 'фото не соответствуют' }),
    ).toThrowError(
      expect.objectContaining({ code: 'MODERATION_MESSAGE_REQUIRED', httpStatus: 422 }),
    );
  });

  it('возврат обходится без публичного сообщения', () => {
    expect(() =>
      assertProductModerationNotes('RESTORE', { internalReason: 'проверено вручную' }),
    ).not.toThrow();
  });

  it('скрытие с причиной и сообщением проходит', () => {
    expect(() =>
      assertProductModerationNotes('HIDE', {
        internalReason: 'фото не соответствуют',
        publicMessage: 'Скрыто до проверки фотографий',
      }),
    ).not.toThrow();
  });
});

import { describe, expect, it } from 'vitest';
import { DomainError, isDomainError } from './domain-error.js';

describe('DomainError', () => {
  it('фабрики задают HTTP-статус по семейству', () => {
    expect(DomainError.validation('X', 'сообщение').httpStatus).toBe(422);
    expect(DomainError.conflict('X', 'сообщение').httpStatus).toBe(409);
    expect(DomainError.notFound('X', 'сообщение').httpStatus).toBe(404);
    expect(DomainError.forbidden('X', 'сообщение').httpStatus).toBe(403);
    expect(DomainError.unauthorized('X', 'сообщение').httpStatus).toBe(401);
    expect(DomainError.precondition('X', 'сообщение').httpStatus).toBe(412);
    expect(DomainError.gone('X', 'сообщение').httpStatus).toBe(410);
  });

  it('сохраняет код, текст и детали', () => {
    const error = DomainError.conflict('SHOP_ALREADY_EXISTS', 'Мастерская уже создана', {
      shopId: 's1',
    });

    expect(error).toBeInstanceOf(Error);
    expect(isDomainError(error)).toBe(true);
    expect(error.code).toBe('SHOP_ALREADY_EXISTS');
    expect(error.message).toBe('Мастерская уже создана');
    expect(error.meta).toEqual({ shopId: 's1' });
  });

  it('не считает доменной ошибкой обычный Error', () => {
    expect(isDomainError(new Error('boom'))).toBe(false);
  });
});

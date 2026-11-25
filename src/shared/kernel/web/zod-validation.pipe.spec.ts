import { z } from 'zod';
import { describe, expect, it } from 'vitest';
import { isDomainError } from '../errors/domain-error.js';
import { ZodValidationPipe } from './zod-validation.pipe.js';

describe('ZodValidationPipe', () => {
  const pipe = new ZodValidationPipe(z.object({ email: z.string().min(3) }));

  it('возвращает разобранное значение', () => {
    expect(pipe.transform({ email: 'a@b.co' })).toEqual({ email: 'a@b.co' });
  });

  it('на невалидном теле бросает доменную ошибку 422 с деталями', () => {
    try {
      pipe.transform({ email: 'a' });
      expect.unreachable('ожидалась ошибка');
    } catch (error) {
      expect(isDomainError(error)).toBe(true);
      if (isDomainError(error)) {
        expect(error.code).toBe('VALIDATION_ERROR');
        expect(error.httpStatus).toBe(422);
        expect(error.meta?.issues).toEqual([{ path: 'email', message: expect.any(String) }]);
      }
    }
  });
});

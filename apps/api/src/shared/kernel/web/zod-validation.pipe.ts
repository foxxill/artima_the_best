import { Injectable, type PipeTransform } from '@nestjs/common';
import type { ZodType } from 'zod';
import { DomainError } from '../errors/domain-error.js';

/**
 * Валидация тела/квери zod-схемой. Ошибка — `DomainError` семейства VALIDATION (422),
 * чтобы клиент видел то же тело, что и на доменных ошибках.
 */
@Injectable()
export class ZodValidationPipe<TOutput> implements PipeTransform<unknown, TOutput> {
  constructor(private readonly schema: ZodType<TOutput>) {}

  transform(value: unknown): TOutput {
    const parsed = this.schema.safeParse(value);
    if (!parsed.success) {
      throw DomainError.validation('VALIDATION_ERROR', 'Некорректные данные запроса', {
        issues: parsed.error.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message,
        })),
      });
    }
    return parsed.data;
  }
}
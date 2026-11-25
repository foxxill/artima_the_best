import type { DomainError } from './domain-error.js';

/**
 * Тело ответа на доменную ошибку (baseline §10.2): `{ code, message, details?, requestId }`.
 * Живёт отдельно, чтобы оба фильтра отдавали одинаковый JSON независимо от порядка регистрации.
 */
export function domainErrorResponse(
  error: DomainError,
  requestId?: string,
): { status: number; body: Record<string, unknown> } {
  return {
    status: error.httpStatus,
    body: {
      code: error.code,
      message: error.message,
      ...(error.meta ? { details: error.meta } : {}),
      ...(requestId ? { requestId } : {}),
    },
  };
}

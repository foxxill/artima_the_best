/**
 * HTTP-статусы по семействам кодов (baseline §10.2). Фабрики нужны, чтобы статус
 * не разъезжался с кодом по разным use-case-ам.
 */
export const HTTP_STATUS = {
  validation: 422,
  unauthorized: 401,
  forbidden: 403,
  notFound: 404,
  conflict: 409,
  /** Ресурс существует, но больше не доступен: `SYS-02`, `410 PRODUCT_GONE` (этап 2.5). */
  gone: 410,
  precondition: 412,
} as const;

/**
 * Доменная ошибка: код машиночитаемый, текст — для лога и отладки.
 * Контроллер не знает доменной логики, поэтому HTTP-статус тоже живёт здесь.
 */
export class DomainError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly meta?: Record<string, unknown>,
    readonly httpStatus: number = 400,
    /** Доп. заголовки ответа (например, `Retry-After` у `429 RATE_LIMITED`). */
    readonly headers?: Record<string, string>,
  ) {
    super(message);
    this.name = 'DomainError';
  }

  static validation(code: string, message: string, meta?: Record<string, unknown>): DomainError {
    return new DomainError(code, message, meta, HTTP_STATUS.validation);
  }

  static unauthorized(code: string, message: string, meta?: Record<string, unknown>): DomainError {
    return new DomainError(code, message, meta, HTTP_STATUS.unauthorized);
  }

  static forbidden(code: string, message: string, meta?: Record<string, unknown>): DomainError {
    return new DomainError(code, message, meta, HTTP_STATUS.forbidden);
  }

  static notFound(code: string, message: string, meta?: Record<string, unknown>): DomainError {
    return new DomainError(code, message, meta, HTTP_STATUS.notFound);
  }

  static conflict(code: string, message: string, meta?: Record<string, unknown>): DomainError {
    return new DomainError(code, message, meta, HTTP_STATUS.conflict);
  }

  /** Ресурс есть, но недоступен (`410 PRODUCT_GONE`, этап 2.5). */
  static gone(code: string, message: string, meta?: Record<string, unknown>): DomainError {
    return new DomainError(code, message, meta, HTTP_STATUS.gone);
  }

  static precondition(code: string, message: string, meta?: Record<string, unknown>): DomainError {
    return new DomainError(code, message, meta, HTTP_STATUS.precondition);
  }
}

export function isDomainError(error: unknown): error is DomainError {
  return error instanceof DomainError;
}

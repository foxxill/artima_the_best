import { Catch, HttpException, Logger, type ArgumentsHost, type ExceptionFilter } from '@nestjs/common';
import { domainErrorResponse } from './domain-error-body.js';
import { isDomainError } from './domain-error.js';

interface HttpRequestLike {
  requestId?: string;
}

interface HttpResponseLike {
  status(code: number): { json(body: unknown): void };
}

/**
 * Последний фильтр в цепочке: всё, что не `DomainError`, приводится к тому же телу ответа.
 * `HttpException` сохраняет свой статус (например, 503 из health), неизвестное — 500 без деталей.
 * Доменную ошибку тоже обрабатывает: Nest разворачивает список фильтров, и полагаться
 * на порядок регистрации нельзя.
 */
@Catch()
export class UnknownExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(UnknownExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const context = host.switchToHttp();
    const request = context.getRequest<HttpRequestLike>();
    const response = context.getResponse<HttpResponseLike>();
    const requestId = request.requestId;

    if (isDomainError(exception)) {
      const { status, body } = domainErrorResponse(exception, requestId);
      response.status(status).json(body);
      return;
    }

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const payload = exception.getResponse();
      const body = typeof payload === 'string' ? { message: payload } : (payload as Record<string, unknown>);
      const { code, message, ...details } = body;

      response.status(status).json({
        code: typeof code === 'string' ? code : `HTTP_${status}`,
        message: toMessage(message) ?? exception.message,
        ...(Object.keys(details).length > 0 ? { details } : {}),
        ...(requestId ? { requestId } : {}),
      });
      return;
    }

    this.logger.error(
      `unhandled exception${requestId ? ` requestId=${requestId}` : ''}`,
      exception instanceof Error ? exception.stack : String(exception),
    );
    response.status(500).json({
      code: 'INTERNAL_ERROR',
      message: 'Внутренняя ошибка сервера',
      ...(requestId ? { requestId } : {}),
    });
  }
}

function toMessage(value: unknown): string | undefined {
  if (typeof value === 'string' && value.length > 0) {
    return value;
  }
  if (Array.isArray(value)) {
    const joined = value.filter((item): item is string => typeof item === 'string').join('; ');
    return joined.length > 0 ? joined : undefined;
  }
  return undefined;
}
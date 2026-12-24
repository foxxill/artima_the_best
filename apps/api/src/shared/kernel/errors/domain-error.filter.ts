import { Catch, type ArgumentsHost, type ExceptionFilter } from '@nestjs/common';
import { domainErrorResponse } from './domain-error-body.js';
import { DomainError } from './domain-error.js';

interface HttpRequestLike {
  requestId?: string;
}

interface HttpResponseLike {
  status(code: number): { json(body: unknown): void };
  setHeader?(name: string, value: string): unknown;
}

/** Основной фильтр доменных ошибок: код и статус задаёт сам `DomainError`. */
@Catch(DomainError)
export class DomainErrorFilter implements ExceptionFilter<DomainError> {
  catch(error: DomainError, host: ArgumentsHost): void {
    const context = host.switchToHttp();
    const request = context.getRequest<HttpRequestLike>();
    const response = context.getResponse<HttpResponseLike>();
    const { status, body } = domainErrorResponse(error, request.requestId);

    for (const [name, value] of Object.entries(error.headers ?? {})) {
      response.setHeader?.(name, value);
    }
    response.status(status).json(body);
  }
}

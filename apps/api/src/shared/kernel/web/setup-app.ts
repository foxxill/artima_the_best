import type { INestApplication } from '@nestjs/common';
import cookieParser from 'cookie-parser';
import type { AppConfig } from '../config/index.js';
import { DomainErrorFilter } from '../errors/domain-error.filter.js';
import { UnknownExceptionFilter } from '../errors/unknown-exception.filter.js';
import { csrfCookieMiddleware } from './csrf-cookie.middleware.js';
import { CsrfGuard } from './csrf.guard.js';
import { RateLimitGuard } from './rate-limit.guard.js';
import { requestIdMiddleware } from './request-id.middleware.js';
import { securityHeadersMiddleware } from './security-headers.middleware.js';

export function setupApp(app: INestApplication, config: AppConfig): void {
  app.setGlobalPrefix(config.API_PREFIX);

  // Express по умолчанию раскрывает стек (`X-Powered-By: Express`) — убираем.
  const instance = app.getHttpAdapter().getInstance() as {
    disable?: (setting: string) => void;
  };
  instance.disable?.('x-powered-by');

  // Порядок важен: security headers нужны и на ошибках; `requestId` нужен фильтрам,
  // cookie-parser — гардам и CSRF-cookie.
  app.use(securityHeadersMiddleware);
  app.use(requestIdMiddleware);
  app.use(cookieParser());
  app.use(csrfCookieMiddleware(config));

  // `credentials: true` и явный список origin: иначе браузер молча не отправит cookie.
  app.enableCors({ origin: config.CORS_ORIGINS, credentials: true });

  // Глобальные гарды: сначала лимит запросов (защита от флуда), потом CSRF.
  app.useGlobalGuards(new RateLimitGuard(config), new CsrfGuard());

  // Nest разворачивает список фильтров (`filters.reverse()`), поэтому catch-all
  // регистрируется первым: в итоговой цепочке `DomainErrorFilter` окажется раньше.
  // `UnknownExceptionFilter` тоже понимает доменные ошибки, так что порядок больше не критичен.
  app.useGlobalFilters(new UnknownExceptionFilter(), new DomainErrorFilter());

  app.enableShutdownHooks();
}

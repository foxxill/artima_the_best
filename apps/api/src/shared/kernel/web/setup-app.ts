import type { INestApplication } from '@nestjs/common';
import cookieParser from 'cookie-parser';
import type { AppConfig } from '../config/index.js';
import { DomainErrorFilter } from '../errors/domain-error.filter.js';
import { UnknownExceptionFilter } from '../errors/unknown-exception.filter.js';
import { requestIdMiddleware } from './request-id.middleware.js';

export function setupApp(app: INestApplication, config: AppConfig): void {
  app.setGlobalPrefix(config.API_PREFIX);

  // Порядок важен: `requestId` нужен фильтрам, cookie-parser — гардам.
  app.use(requestIdMiddleware);
  app.use(cookieParser());

  // `credentials: true` и явный список origin: иначе браузер молча не отправит cookie.
  app.enableCors({ origin: config.CORS_ORIGINS, credentials: true });

  // Nest разворачивает список фильтров (`filters.reverse()`), поэтому catch-all
  // регистрируется первым: в итоговой цепочке `DomainErrorFilter` окажется раньше.
  // `UnknownExceptionFilter` тоже понимает доменные ошибки, так что порядок больше не критичен.
  app.useGlobalFilters(new UnknownExceptionFilter(), new DomainErrorFilter());

  app.enableShutdownHooks();
}

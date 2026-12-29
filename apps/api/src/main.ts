/**
 * Точка входа API: конфиг из env и общие пресеты HTTP (префикс `/api`, cookie, CORS,
 * валидация) из `setupApp`. В dev — `npm run api:dev` (`nest --watch`), в проде — `api:start`.
 */
import 'dotenv/config';
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { loadConfig } from './shared/kernel/config/index.js';
import { setupApp } from './shared/kernel/web/setup-app.js';

const config = loadConfig();
// `rawBody` нужен вебхуку платёжного провайдера (этап 6.4): подпись считается по сырому телу.
const app = await NestFactory.create(AppModule, { bufferLogs: true, rawBody: true });

setupApp(app, config);
await app.listen(config.PORT, '0.0.0.0');

import 'dotenv/config';
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { loadConfig } from './shared/kernel/config/index.js';
import { setupApp } from './shared/kernel/web/setup-app.js';

const config = loadConfig();
const app = await NestFactory.create(AppModule, { bufferLogs: true });

setupApp(app, config);
await app.listen(config.PORT, '0.0.0.0');

import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Server } from 'node:http';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { loadConfig } from '../../src/shared/kernel/config/index.js';
import { setupApp } from '../../src/shared/kernel/web/setup-app.js';

const EXPECTED_HEADERS: Readonly<Record<string, string>> = {
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'permissions-policy': 'camera=(), microphone=(), geolocation=()',
};

let app: INestApplication;
let server: Server;

describe('Этап 7 «Демо v2»: security headers', () => {
  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    setupApp(app, loadConfig());
    await app.init();
    server = app.getHttpServer() as Server;
  });

  afterAll(async () => {
    await app?.close();
  });

  it('выставляет заголовки на успешном ответе /api/health', async () => {
    const response = await request(server).get('/api/health').expect(200);

    for (const [name, value] of Object.entries(EXPECTED_HEADERS)) {
      expect(response.headers[name]).toBe(value);
    }
    expect(response.headers['x-powered-by']).toBeUndefined();
  });

  it('выставляет заголовки и на ошибочном ответе 404', async () => {
    const response = await request(server).get('/api/__no_such_route__').expect(404);

    for (const [name, value] of Object.entries(EXPECTED_HEADERS)) {
      expect(response.headers[name]).toBe(value);
    }
    expect(response.headers['x-powered-by']).toBeUndefined();
  });
});
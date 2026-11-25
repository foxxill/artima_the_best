import { Test } from '@nestjs/testing';
import { describe, expect, it } from 'vitest';
import { PrismaService } from '../../shared/database/prisma.service.js';
import { HealthService } from './health.service.js';

/**
 * Спайк S8: проверяет, что emitDecoratorMetadata и DI работают под Vitest + SWC.
 * Если метаданные потеряны, конструктор получит undefined и тест упадёт.
 */
describe('HealthService (DI)', () => {
  it('резолвит сервис с зависимостью через конструктор', async () => {
    const prismaStub = { $queryRaw: async () => [{ '?column?': 1 }] } as unknown as PrismaService;

    const moduleRef = await Test.createTestingModule({
      providers: [HealthService, { provide: PrismaService, useValue: prismaStub }],
    }).compile();

    const service = moduleRef.get(HealthService);

    expect(service).toBeInstanceOf(HealthService);
    await expect(service.readiness()).resolves.toEqual({ status: 'ok', db: 'ok' });
  });

  it('сообщает о недоступной БД через ServiceUnavailableException', async () => {
    const prismaStub = {
      $queryRaw: async () => {
        throw new Error('connection refused');
      },
    } as unknown as PrismaService;

    const moduleRef = await Test.createTestingModule({
      providers: [HealthService, { provide: PrismaService, useValue: prismaStub }],
    }).compile();

    await expect(moduleRef.get(HealthService).readiness()).rejects.toMatchObject({
      status: 503,
    });
  });
});

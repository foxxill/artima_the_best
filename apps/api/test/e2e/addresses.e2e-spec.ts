import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Server } from 'node:http';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { PrismaService } from '../../src/shared/database/prisma.service.js';
import { loadConfig } from '../../src/shared/kernel/config/index.js';
import { setupApp } from '../../src/shared/kernel/web/setup-app.js';
import { registerUser } from '../support/auth.js';

const runId = Date.now().toString(36);
const suffix = `-${runId}`;
const buyerEmail = `e2e-addresses-buyer${suffix}@example.com`;
const otherEmail = `e2e-addresses-other${suffix}@example.com`;

type Agent = ReturnType<typeof request.agent>;

interface AddressBody {
  readonly id: string;
  readonly isDefault: boolean;
  readonly city: string;
}

let app: INestApplication;
let prisma: PrismaService;
let server: Server;
let buyer: Agent;
let otherBuyer: Agent;
const accountIds: string[] = [];

const baseAddress = {
  recipientName: 'Анна Петрова',
  phone: '+7 900 000-00-00',
  city: 'Москва',
  street: 'Тверская, 1',
  building: '3',
  apartment: '12',
  postalCode: '125009',
};

describe('Этап 2 «Кабинеты v1»: адреса доставки', () => {
  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    setupApp(app, loadConfig());
    await app.init();

    prisma = app.get(PrismaService);
    server = app.getHttpServer() as Server;

    buyer = request.agent(server);
    otherBuyer = request.agent(server);
    const buyerSession = await registerUser(buyer, buyerEmail);
    const otherSession = await registerUser(otherBuyer, otherEmail);
    accountIds.push(buyerSession.userId, otherSession.userId);
  });

  afterAll(async () => {
    await prisma.address.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.session.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.profile.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.account.deleteMany({ where: { id: { in: accountIds } } });
    await app?.close();
  });

  it('адресная книга требует входа', async () => {
    await request(server).get('/api/me/addresses').expect(401);
    await request(server).post('/api/me/addresses').send(baseAddress).expect(401);
    await request(server)
      .patch('/api/me/addresses/00000000-0000-7000-8000-000000000000')
      .send({ city: 'Тверь' })
      .expect(401);
    await request(server)
      .delete('/api/me/addresses/00000000-0000-7000-8000-000000000000')
      .expect(401);
  });

  it('первый адрес основной, пустая строка в необязательных полях — «не заполнено»', async () => {
    const created = await buyer
      .post('/api/me/addresses')
      .send({ ...baseAddress, building: '', comment: '' })
      .expect(201);

    expect(created.body).toMatchObject({
      ...baseAddress,
      building: null,
      comment: null,
      isDefault: true,
    });
    expect(created.body.accountId).toEqual(expect.any(String));

    const list = await buyer.get('/api/me/addresses').expect(200);
    expect((list.body as AddressBody[]).map((item) => item.id)).toEqual([created.body.id]);
  });

  it('второй адрес не основной, `isDefault: true` переводит флаг', async () => {
    const second = await buyer
      .post('/api/me/addresses')
      .send({ ...baseAddress, city: 'Тверь', street: 'Советская, 5' })
      .expect(201);
    expect(second.body.isDefault).toBe(false);

    const listBefore = await buyer.get('/api/me/addresses').expect(200);
    const first = (listBefore.body as AddressBody[]).find((item) => item.isDefault);
    expect(first).toBeDefined();

    const promoted = await buyer
      .patch(`/api/me/addresses/${second.body.id}`)
      .send({ isDefault: true })
      .expect(200);
    expect(promoted.body.isDefault).toBe(true);

    const listAfter = await buyer.get('/api/me/addresses').expect(200);
    const defaults = (listAfter.body as AddressBody[]).filter((item) => item.isDefault);
    expect(defaults.map((item) => item.id)).toEqual([second.body.id]);
    // Основной адрес идёт первым.
    expect((listAfter.body as AddressBody[])[0]?.id).toEqual(second.body.id);
  });

  it('правка полей адреса сохраняется', async () => {
    const list = await buyer.get('/api/me/addresses').expect(200);
    const target = (list.body as AddressBody[])[0] as AddressBody;

    const updated = await buyer
      .patch(`/api/me/addresses/${target.id}`)
      .send({ apartment: '15', comment: 'Позвонить за час' })
      .expect(200);

    expect(updated.body).toMatchObject({
      id: target.id,
      apartment: '15',
      comment: 'Позвонить за час',
    });
  });

  it('валидация зеркалит DTO профиля и адреса', async () => {
    const badPhone = await buyer
      .post('/api/me/addresses')
      .send({ ...baseAddress, phone: 'abc' })
      .expect(422);
    expect(badPhone.body.code).toBe('VALIDATION_ERROR');

    const shortStreet = await buyer
      .post('/api/me/addresses')
      .send({ ...baseAddress, street: 'ул' })
      .expect(422);
    expect(shortStreet.body.code).toBe('VALIDATION_ERROR');

    const list = await buyer.get('/api/me/addresses').expect(200);
    const target = (list.body as AddressBody[])[0] as AddressBody;
    const emptyPatch = await buyer.patch(`/api/me/addresses/${target.id}`).send({}).expect(422);
    expect(emptyPatch.body.code).toBe('VALIDATION_ERROR');
  });

  it('чужой адрес неотличим от несуществующего — 404 ADDRESS_NOT_FOUND', async () => {
    const list = await buyer.get('/api/me/addresses').expect(200);
    const alienId = (list.body as AddressBody[])[0]?.id ?? '';

    const patch = await otherBuyer
      .patch(`/api/me/addresses/${alienId}`)
      .send({ city: 'Казань' })
      .expect(404);
    expect(patch.body.code).toBe('ADDRESS_NOT_FOUND');

    const remove = await otherBuyer.delete(`/api/me/addresses/${alienId}`).expect(404);
    expect(remove.body.code).toBe('ADDRESS_NOT_FOUND');

    // Чужой список пуст: адрес не «переносится» между аккаунтами.
    expect((await otherBuyer.get('/api/me/addresses').expect(200)).body).toEqual([]);
  });

  it('удаление основного адреса передаёт флаг самому новому из оставшихся', async () => {
    const created = await buyer
      .post('/api/me/addresses')
      .send({ ...baseAddress, city: 'Казань', street: 'Баумана, 7' })
      .expect(201);

    const listBefore = await buyer.get('/api/me/addresses').expect(200);
    const defaultBefore = (listBefore.body as AddressBody[]).find((item) => item.isDefault);
    expect(defaultBefore?.id).toBeDefined();

    await buyer.delete(`/api/me/addresses/${defaultBefore?.id}`).expect(204);

    const listAfter = await buyer.get('/api/me/addresses').expect(200);
    const defaults = (listAfter.body as AddressBody[]).filter((item) => item.isDefault);
    expect(defaults).toHaveLength(1);
    expect(defaults[0]?.id).toBe(created.body.id);

    // Повторное удаление того же адреса — уже 404.
    await buyer.delete(`/api/me/addresses/${defaultBefore?.id}`).expect(404);
  });

  it('удаление неосновного адреса не трогает флаг', async () => {
    const list = await buyer.get('/api/me/addresses').expect(200);
    const primary = (list.body as AddressBody[]).find((item) => item.isDefault);
    const secondary = (list.body as AddressBody[]).find((item) => !item.isDefault);
    expect(secondary).toBeDefined();

    await buyer.delete(`/api/me/addresses/${secondary?.id}`).expect(204);
    await buyer.delete(`/api/me/addresses/${secondary?.id}`).expect(404);

    const after = await buyer.get('/api/me/addresses').expect(200);
    const defaults = (after.body as AddressBody[]).filter((item) => item.isDefault);
    expect(defaults.map((item) => item.id)).toEqual([primary?.id]);
  });

  it('лимит 10 адресов — 409 ADDRESS_LIMIT', async () => {
    const current = await buyer.get('/api/me/addresses').expect(200);
    const total = (current.body as AddressBody[]).length;

    for (let index = total; index < 10; index += 1) {
      await buyer
        .post('/api/me/addresses')
        .send({ ...baseAddress, street: `Улица ${index + 1}, 1` })
        .expect(201);
    }

    const over = await buyer
      .post('/api/me/addresses')
      .send({ ...baseAddress, street: 'Лишняя, 1' })
      .expect(409);
    expect(over.body.code).toBe('ADDRESS_LIMIT');
    expect(over.body.details).toMatchObject({ limit: 10 });
  });
});



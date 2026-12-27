import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Server } from 'node:http';
import { readdir, readFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import {
  NotificationOutboxWorker,
  type NotificationOutboxRunResult,
} from '../../src/modules/notifications/index.js';
import { PrismaService } from '../../src/shared/database/prisma.service.js';
import { loadConfig } from '../../src/shared/kernel/config/index.js';
import { NotificationQueue } from '../../src/shared/kernel/notifications/notification-queue.port.js';
import { setupApp } from '../../src/shared/kernel/web/setup-app.js';
import { registerUser } from '../support/auth.js';

const runId = Date.now().toString(36);
const buyerEmail = `e2e-notify-buyer-${runId}@example.com`;
const accountIds: string[] = [];
const outboxIds: string[] = [];
const mailDir = resolve(process.env.MAIL_OUTBOX_DIR ?? '.mail-test');

type Agent = ReturnType<typeof request.agent>;

interface PreferencesBody {
  readonly newProduct: boolean;
  readonly orderStatus: boolean;
  readonly backInStock: boolean;
  readonly newOrder: boolean;
  readonly lastSeenAt: string | null;
  readonly email: Record<string, boolean>;
  readonly transactional: readonly string[];
}

let app: INestApplication;
let prisma: PrismaService;
let server: Server;
let buyer: Agent;
let userId: string;

describe('Этап 0.4 программы: письма через outbox и настройки каналов', () => {
  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    setupApp(app, loadConfig());
    await app.init();

    prisma = app.get(PrismaService);
    server = app.getHttpServer() as Server;

    buyer = request.agent(server);
    const session = await registerUser(buyer, buyerEmail);
    userId = session.userId;
    accountIds.push(userId);

    // Другие спеки тоже регистрируют аккаунты и оставляют свои welcome-письма.
    // Воркер берёт пачку по `runAfter`, поэтому чужие строки убираем: иначе результат
    // зависит от порядка файлов и письмо теста может не попасть в первые `NOTIFICATION_BATCH_SIZE`.
    await prisma.notificationOutbox.deleteMany({
      where: { OR: [{ recipientUserId: { not: userId } }, { recipientUserId: null }] },
    });
  });

  afterAll(async () => {
    if (outboxIds.length > 0) {
      await prisma.notificationLog.deleteMany({ where: { outboxId: { in: outboxIds } } });
      await prisma.notificationOutbox.deleteMany({ where: { id: { in: outboxIds } } });
    }
    await prisma.notificationPreference.deleteMany({ where: { userId: { in: accountIds } } });
    await prisma.notificationSetting.deleteMany({ where: { userId: { in: accountIds } } });
    await prisma.accountRole.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.session.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.profile.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.account.deleteMany({ where: { id: { in: accountIds } } });
    await rm(mailDir, { recursive: true, force: true });
    await app?.close();
  });

  it('регистрация ставит приветственное письмо в outbox в той же транзакции', async () => {
    const rows = await prisma.notificationOutbox.findMany({
      where: { recipientUserId: userId },
    });

    expect(rows).toHaveLength(1);
    const row = rows[0];
    outboxIds.push(row.id);

    expect(row.templateCode).toBe('auth.welcome');
    expect(row.channel).toBe('EMAIL');
    expect(row.status).toBe('PENDING');
    expect(row.recipientEmail).toBe(buyerEmail);
    expect(row.idempotencyKey).toBe(`auth.welcome:${userId}`);
    expect(row.data).toMatchObject({ displayName: expect.any(String), link: '/account' });
    expect(row.attempts).toBe(0);
  });

  it('повторная постановка того же события не создаёт второе письмо', async () => {
    const queue = app.get(NotificationQueue);

    const result = await queue.enqueue({
      eventType: 'auth.welcome',
      recipientUserId: userId,
      recipientEmail: buyerEmail,
      idempotencyKey: `auth.welcome:${userId}`,
      data: { displayName: 'дубль', link: '/account' },
    });

    expect(result.queued).toBe(false);
    await expect(
      prisma.notificationOutbox.count({ where: { recipientUserId: userId } }),
    ).resolves.toBe(1);
  });

  it('воркер отправляет письмо в .mail и логирует факт', async () => {
    const worker = app.get(NotificationOutboxWorker);

    const result: NotificationOutboxRunResult = await worker.runOnce();
    expect(result.sent).toBeGreaterThanOrEqual(1);

    const row = await prisma.notificationOutbox.findUnique({ where: { id: outboxIds[0] } });
    expect(row?.status).toBe('SENT');
    expect(row?.sentAt).toBeInstanceOf(Date);

    const logs = await prisma.notificationLog.findMany({ where: { outboxId: outboxIds[0] } });
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({ status: 'SENT', provider: 'file', error: null });

    const files = await readdir(mailDir);
    expect(files.length).toBeGreaterThanOrEqual(1);

    const eml = await readFile(join(mailDir, logs[0]?.messageId ?? files[0] ?? ''), 'utf8');
    expect(eml).toContain(`To: ${buyerEmail}`);
    expect(eml).toContain('MIME-Version: 1.0');
    // Deep-link: шаблон хранит относительный путь, воркер подставляет WEB_PUBLIC_URL.
    expect(eml).toContain('http://localhost:5173/account');
  });

  it('повторный проход воркера не отправляет письмо дважды', async () => {
    const worker = app.get(NotificationOutboxWorker);

    await worker.runOnce();

    await expect(
      prisma.notificationLog.count({ where: { outboxId: outboxIds[0] } }),
    ).resolves.toBe(1);
  });

  it('GET настроек отдаёт переключатели ленты и канальные дефолты', async () => {
    const response = await buyer.get('/api/me/notifications/preferences').expect(200);
    const body = response.body as PreferencesBody;

    expect(body).toMatchObject({
      newProduct: true,
      orderStatus: true,
      backInStock: true,
      newOrder: true,
      lastSeenAt: null,
    });
    expect(body.email).toEqual({ 'auth.welcome': true, 'marketing.digest': false });
    expect(body.transactional).toContain('auth.welcome');
  });

  it('транзакционный тип нельзя отключить', async () => {
    const response = await buyer
      .patch('/api/me/notifications/preferences')
      .send({ email: { 'auth.welcome': false } })
      .expect(409);

    expect(response.body.code).toBe('TRANSACTIONAL_TYPE_LOCKED');
  });

  it('маркетинг без согласия не включается', async () => {
    const response = await buyer
      .patch('/api/me/notifications/preferences')
      .send({ email: { 'marketing.digest': true } })
      .expect(409);

    expect(response.body.code).toBe('MARKETING_CONSENT_REQUIRED');
  });

  it('отказ от маркетинга сохраняется в настройках', async () => {
    const response = await buyer
      .patch('/api/me/notifications/preferences')
      .send({ email: { 'marketing.digest': false }, backInStock: false })
      .expect(200);
    const body = response.body as PreferencesBody;

    expect(body.backInStock).toBe(false);
    expect(body.email['marketing.digest']).toBe(false);

    const again = await buyer.get('/api/me/notifications/preferences').expect(200);
    expect((again.body as PreferencesBody).email['marketing.digest']).toBe(false);
  });

  it('неизвестный код события отклоняется валидацией', async () => {
    const response = await buyer
      .patch('/api/me/notifications/preferences')
      .send({ email: { 'order.paid': false } })
      .expect(422);

    expect(response.body.code).toBe('VALIDATION_ERROR');
  });

  it('маркетинговое письмо не ставится в outbox без согласия', async () => {
    const queue = app.get(NotificationQueue);

    await expect(
      queue.enqueue({
        eventType: 'marketing.digest',
        recipientUserId: userId,
        recipientEmail: buyerEmail,
        idempotencyKey: `marketing.digest:${userId}`,
        data: { link: '/account' },
      }),
    ).rejects.toMatchObject({ code: 'MARKETING_CONSENT_REQUIRED' });
  });
});

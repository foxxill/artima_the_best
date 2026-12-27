import { describe, expect, it, vi } from 'vitest';
import type { AppConfig } from '../../../shared/kernel/config/index.js';
import type { ClaimedNotification } from '../domain/notification-outbox.entity.js';
import type { NotificationOutboxRepository } from '../domain/notification-outbox.repository.js';
import type { NotificationTemplateRecord } from '../domain/notification-template.entity.js';
import type { MailSender } from '../domain/ports/mail-sender.port.js';
import { NotificationOutboxWorker } from './notification-outbox.worker.js';

const config = {
  NOTIFICATION_WORKER_ENABLED: true,
  NOTIFICATION_BATCH_SIZE: 10,
  NOTIFICATION_MAX_ATTEMPTS: 3,
  NOTIFICATION_RETRY_BASE_SECONDS: 60,
  MAIL_TRANSPORT: 'file',
  WEB_PUBLIC_URL: 'https://artima.example',
} as unknown as AppConfig;

const template: NotificationTemplateRecord = {
  id: 'tpl-1',
  code: 'auth.welcome',
  channel: 'EMAIL',
  version: 1,
  subject: 'Добро пожаловать, {{displayName}}',
  body: 'Кабинет: {{webUrl}}{{link}}',
  variables: ['displayName', 'webUrl', 'link'],
  isActive: true,
};

const job: ClaimedNotification = {
  id: 'out-1',
  templateCode: 'auth.welcome',
  recipientEmail: 'anna@example.com',
  data: { displayName: 'Анна', link: '/account' },
  attempts: 1,
};

function build() {
  const outbox = {
    claimPending: vi.fn(async () => [job]),
    findActiveTemplate: vi.fn(async () => template),
    markSent: vi.fn(async () => undefined),
    scheduleRetry: vi.fn(async () => undefined),
    markFailed: vi.fn(async () => undefined),
    logDelivery: vi.fn(async () => undefined),
  } as unknown as NotificationOutboxRepository;
  const mail = {
    send: vi.fn(async () => ({ provider: 'file', messageId: 'm-1.eml' })),
  } as unknown as MailSender;

  return { worker: new NotificationOutboxWorker(outbox, mail, config), outbox, mail };
}

describe('NotificationOutboxWorker', () => {
  it('отправляет письмо и пишет факт в журнал', async () => {
    const { worker, outbox, mail } = build();

    await expect(worker.runOnce()).resolves.toEqual({
      claimed: 1,
      sent: 1,
      retried: 0,
      failed: 0,
    });

    expect(outbox.claimPending).toHaveBeenCalledWith(10, expect.any(Number));
    expect(mail.send).toHaveBeenCalledWith({
      to: 'anna@example.com',
      subject: 'Добро пожаловать, Анна',
      text: 'Кабинет: https://artima.example/account',
    });
    expect(outbox.markSent).toHaveBeenCalledWith('out-1', expect.any(Date));
    expect(outbox.logDelivery).toHaveBeenCalledWith(
      expect.objectContaining({ outboxId: 'out-1', status: 'SENT', provider: 'file' }),
    );
  });

  it('ничего не делает на пустой пачке', async () => {
    const { worker, outbox } = build();
    vi.mocked(outbox.claimPending).mockResolvedValueOnce([]);

    await expect(worker.runOnce()).resolves.toEqual({
      claimed: 0,
      sent: 0,
      retried: 0,
      failed: 0,
    });
  });

  it('при ошибке транспорта откладывает повтор', async () => {
    const { worker, outbox, mail } = build();
    vi.mocked(mail.send).mockRejectedValueOnce(new Error('smtp down'));

    await expect(worker.runOnce()).resolves.toMatchObject({ retried: 1, failed: 0 });
    expect(outbox.scheduleRetry).toHaveBeenCalledWith(
      'out-1',
      expect.any(Date),
      'smtp down',
    );
    expect(outbox.markFailed).not.toHaveBeenCalled();
  });

  it('помечает FAILED после лимита попыток', async () => {
    const { worker, outbox, mail } = build();
    vi.mocked(outbox.claimPending).mockResolvedValueOnce([{ ...job, attempts: 3 }]);
    vi.mocked(mail.send).mockRejectedValueOnce(new Error('smtp down'));

    await expect(worker.runOnce()).resolves.toMatchObject({ failed: 1 });
    expect(outbox.markFailed).toHaveBeenCalledWith('out-1', 'smtp down');
    expect(outbox.logDelivery).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'FAILED', error: 'smtp down' }),
    );
  });

  it('не ретраит письмо без шаблона', async () => {
    const { worker, outbox } = build();
    vi.mocked(outbox.findActiveTemplate).mockResolvedValueOnce(null);

    await expect(worker.runOnce()).resolves.toMatchObject({ failed: 1 });
    expect(outbox.markFailed).toHaveBeenCalledWith('out-1', 'TEMPLATE_NOT_FOUND: auth.welcome');
    expect(outbox.scheduleRetry).not.toHaveBeenCalled();
  });

  it('не ретраит ошибку рендера: данные не станут верными сами', async () => {
    const { worker, outbox } = build();
    vi.mocked(outbox.claimPending).mockResolvedValueOnce([
      { ...job, data: { displayName: 'Анна' } },
    ]);

    await expect(worker.runOnce()).resolves.toMatchObject({ failed: 1 });
    expect(outbox.markFailed).toHaveBeenCalledWith(
      'out-1',
      expect.stringContaining('TEMPLATE_VARIABLE_MISSING'),
    );
  });

  it('продолжает пачку после ошибки одной строки', async () => {
    const { worker, outbox, mail } = build();
    vi.mocked(outbox.claimPending).mockResolvedValueOnce([job, { ...job, id: 'out-2' }]);
    vi.mocked(mail.send)
      .mockRejectedValueOnce(new Error('smtp down'))
      .mockResolvedValueOnce({ provider: 'file', messageId: 'm-2.eml' });

    await expect(worker.runOnce()).resolves.toEqual({
      claimed: 2,
      sent: 1,
      retried: 1,
      failed: 0,
    });
    expect(outbox.markSent).toHaveBeenCalledWith('out-2', expect.any(Date));
    expect(outbox.scheduleRetry).toHaveBeenCalledTimes(1);
  });
});

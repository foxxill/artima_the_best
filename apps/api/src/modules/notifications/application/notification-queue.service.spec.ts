import { describe, expect, it, vi } from 'vitest';
import type { DbTransaction } from '../../../shared/kernel/persistence/transaction.js';
import type { NotificationOutboxRepository } from '../domain/notification-outbox.repository.js';
import { NotificationQueueService } from './notification-queue.service.js';

const tx = {} as DbTransaction;

function build() {
  const outbox = { enqueue: vi.fn(async () => true) } as unknown as NotificationOutboxRepository;
  return { queue: new NotificationQueueService(outbox), outbox };
}

const welcome = {
  eventType: 'auth.welcome',
  recipientUserId: 'a1',
  recipientEmail: 'anna@example.com',
  idempotencyKey: 'auth.welcome:a1',
  data: { displayName: 'anna', link: '/account' },
};

describe('NotificationQueueService', () => {
  it('ставит транзакционное письмо в outbox в переданной транзакции', async () => {
    const { queue, outbox } = build();

    await expect(queue.enqueue(welcome, tx)).resolves.toEqual({ queued: true });
    expect(outbox.enqueue).toHaveBeenCalledWith(
      {
        idempotencyKey: 'auth.welcome:a1',
        templateCode: 'auth.welcome',
        channel: 'EMAIL',
        recipientUserId: 'a1',
        recipientEmail: 'anna@example.com',
        data: { displayName: 'anna', link: '/account' },
      },
      tx,
    );
  });

  it('возвращает queued=false, если письмо уже стоит в очереди', async () => {
    const { queue, outbox } = build();
    vi.mocked(outbox.enqueue).mockResolvedValueOnce(false);

    await expect(queue.enqueue(welcome)).resolves.toEqual({ queued: false });
  });

  it('не ставит маркетинговое письмо без согласия', async () => {
    const { queue, outbox } = build();

    await expect(
      queue.enqueue({ ...welcome, eventType: 'marketing.digest' }),
    ).rejects.toMatchObject({ code: 'MARKETING_CONSENT_REQUIRED' });
    expect(outbox.enqueue).not.toHaveBeenCalled();
  });

  it('отклоняет неизвестный тип события', async () => {
    const { queue, outbox } = build();

    await expect(queue.enqueue({ ...welcome, eventType: 'order.paid' })).rejects.toMatchObject({
      code: 'VALIDATION_ERROR',
    });
    expect(outbox.enqueue).not.toHaveBeenCalled();
  });

  it('требует идемпотентный ключ и корректный адрес', async () => {
    const { queue, outbox } = build();

    await expect(queue.enqueue({ ...welcome, idempotencyKey: '  ' })).rejects.toMatchObject({
      code: 'VALIDATION_ERROR',
    });
    await expect(queue.enqueue({ ...welcome, recipientEmail: 'anna' })).rejects.toMatchObject({
      code: 'INVALID_EMAIL',
    });
    expect(outbox.enqueue).not.toHaveBeenCalled();
  });
});

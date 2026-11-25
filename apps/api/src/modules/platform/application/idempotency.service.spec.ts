import { describe, expect, it } from 'vitest';
import {
  IdempotencyRepository,
  type IdempotencyRecordView,
} from '../domain/idempotency.repository.js';
import { IdempotencyService } from './idempotency.service.js';

interface StoredRecord extends IdempotencyRecordView {
  readonly scope: string;
  readonly key: string;
}

/** Минимальный in-memory репозиторий: проверяем именно жизненный цикл ключа. */
class FakeIdempotencyRepository extends IdempotencyRepository {
  private readonly records = new Map<string, StoredRecord>();
  private nextId = 1;

  private id(scope: string, key: string): string {
    return `${scope}:${key}`;
  }

  async create(
    input: {
      readonly scope: string;
      readonly key: string;
      readonly requestHash: string;
      readonly response: unknown;
      readonly statusCode: number;
      readonly expiresAt: Date;
    },
  ): Promise<boolean> {
    const id = this.id(input.scope, input.key);
    if (this.records.has(id)) {
      return false;
    }
    this.records.set(id, {
      id: `record-${this.nextId++}`,
      scope: input.scope,
      key: input.key,
      requestHash: input.requestHash,
      response: input.response,
      statusCode: input.statusCode,
      createdAt: new Date(),
      expiresAt: input.expiresAt,
    });
    return true;
  }

  async find(scope: string, key: string): Promise<IdempotencyRecordView | null> {
    return this.records.get(this.id(scope, key)) ?? null;
  }

  async complete(id: string, response: unknown, statusCode: number): Promise<void> {
    const record = this.byId(id);
    if (record) {
      this.records.set(this.id(record.scope, record.key), {
        ...record,
        response,
        statusCode,
      });
    }
  }

  async abort(id: string): Promise<void> {
    const record = this.byId(id);
    if (record?.statusCode === 0) {
      this.records.delete(this.id(record.scope, record.key));
    }
  }

  async delete(id: string): Promise<void> {
    const record = this.byId(id);
    if (record) {
      this.records.delete(this.id(record.scope, record.key));
    }
  }

  async deleteExpired(before: Date): Promise<number> {
    let removed = 0;
    for (const [key, record] of this.records) {
      if (record.expiresAt < before) {
        this.records.delete(key);
        removed += 1;
      }
    }
    return removed;
  }

  put(record: StoredRecord): void {
    this.records.set(this.id(record.scope, record.key), record);
  }

  private byId(id: string): StoredRecord | undefined {
    return [...this.records.values()].find((record) => record.id === id);
  }
}

function create() {
  const repository = new FakeIdempotencyRepository();
  return { repository, service: new IdempotencyService(repository) };
}

describe('IdempotencyService', () => {
  it('новый ключ создаёт запись, повтор с тем же телом — replay', async () => {
    const { service } = create();
    const first = await service.begin('checkout', 'k1', 'hash');
    expect(first.state).toBe('new');
    if (first.state !== 'new') throw new Error('expected new');
    await service.complete(first.recordId, 201, { ok: true });
    const second = await service.begin('checkout', 'k1', 'hash');
    expect(second.state).toBe('replay');
    if (second.state === 'replay') {
      expect(second.record.response).toEqual({ ok: true });
    }
  });

  it('другое тело с тем же ключом — конфликт', async () => {
    const { service } = create();
    const first = await service.begin('checkout', 'k2', 'hash-a');
    if (first.state !== 'new') throw new Error('expected new');
    await service.complete(first.recordId, 201, {});

    await expect(service.begin('checkout', 'k2', 'hash-b')).rejects.toMatchObject({
      code: 'IDEMPOTENCY_KEY_REUSED',
    });
  });

  it('просроченный ключ переиспользуется, а не блокирует запрос', async () => {
    const { repository, service } = create();
    repository.put({
      id: 'old',
      scope: 'checkout',
      key: 'k3',
      requestHash: 'hash',
      response: { old: true },
      statusCode: 201,
      createdAt: new Date(Date.now() - 25 * 60 * 60 * 1000),
      expiresAt: new Date(Date.now() - 60_000),
    });

    const began = await service.begin('checkout', 'k3', 'hash-new');
    expect(began.state).toBe('new');
  });

  it('зависший IN_PROGRESS старше 10 минут сбрасывается', async () => {
    const { repository, service } = create();
    repository.put({
      id: 'stuck',
      scope: 'pay',
      key: 'k4',
      requestHash: 'hash',
      response: {},
      statusCode: 0,
      createdAt: new Date(Date.now() - 11 * 60 * 1000),
      expiresAt: new Date(Date.now() + 60 * 60 * 1000),
    });

    const began = await service.begin('pay', 'k4', 'hash');
    expect(began.state).toBe('new');
  });

  it('pruneExpired удаляет только истёкшие записи', async () => {
    const { repository, service } = create();
    repository.put({
      id: 'expired',
      scope: 'checkout',
      key: 'k5',
      requestHash: 'hash',
      response: {},
      statusCode: 201,
      createdAt: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000),
      expiresAt: new Date(Date.now() - 60_000),
    });
    repository.put({
      id: 'alive',
      scope: 'checkout',
      key: 'k6',
      requestHash: 'hash',
      response: {},
      statusCode: 201,
      createdAt: new Date(),
      expiresAt: new Date(Date.now() + 60_000),
    });

    expect(await service.pruneExpired()).toBe(1);
    await expect(repository.find('checkout', 'k6')).resolves.not.toBeNull();
  });
});

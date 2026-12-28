import { describe, expect, it, vi } from 'vitest';
import {
  BrandOrdersPort,
  type BrandOrderStats,
} from '../../../shared/kernel/orders/brand-orders.port.js';
import type {
  Shop,
  ShopLifecycleInput,
  ShopModerationEvent,
  ShopStatus,
  ShopWithApplication,
  UpdateShopPatch,
} from '../domain/shop.entity.js';
import { ShopRepository } from '../domain/shop.repository.js';
import { ShopsService } from './shops.service.js';
import { VacationService } from './vacation.service.js';

const DAY_MS = 24 * 60 * 60 * 1000;

function makeShop(overrides: Partial<Shop> = {}): Shop {
  const now = new Date('2026-06-01T00:00:00.000Z');
  return {
    id: 'shop-1',
    ownerUserId: 'u1',
    slug: 'anna-shop',
    name: 'Мастерская Анны',
    description: null,
    story: null,
    specialization: null,
    productionInfo: null,
    productionTerms: null,
    websiteUrl: null,
    coverUrl: null,
    logoMediaId: null,
    coverMediaId: null,
    socialLinks: [],
    city: null,
    logoUrl: null,
    contactPhone: null,
    pickupAddress: null,
    returnPolicy: null,
    status: 'ACTIVE',
    isHidden: false,
    approvedAt: null,
    vacationFrom: null,
    vacationTo: null,
    vacationMode: null,
    vacationMessage: null,
    closeRequestedAt: null,
    closedAt: null,
    shippingPriceMinor: 0,
    pickupAvailable: true,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

/** Минимальный репозиторий: хранит один бренд и пишет журнал жизненного цикла. */
class TestShopRepository extends ShopRepository {
  readonly events: { action: string; from: ShopStatus; to: ShopStatus }[] = [];

  constructor(public shop: Shop) {
    super();
  }

  override async findBySlug(): Promise<Shop | null> {
    return this.shop;
  }

  override async findByOwnerId(): Promise<Shop | null> {
    return this.shop;
  }

  override async findByIds(): Promise<Shop[]> {
    return [this.shop];
  }

  override async findActiveIds(): Promise<string[]> {
    return [];
  }

  override async findAllIds(): Promise<string[]> {
    return [this.shop.id];
  }

  override async findPublic(): Promise<Shop[]> {
    return [];
  }

  override async findPublicApprovedSince(): Promise<Shop[]> {
    return [];
  }

  override async create(): Promise<Shop> {
    throw new Error('create не используется');
  }

  override async update(_id: string, patch: UpdateShopPatch): Promise<Shop | null> {
    this.shop = { ...this.shop, ...patch };
    return this.shop;
  }

  override async listByStatus(): Promise<ShopWithApplication[]> {
    return [];
  }

  override async transition(): Promise<void> {
    throw new Error('transition не используется');
  }

  override async listModerationEvents(): Promise<ShopModerationEvent[]> {
    return [];
  }

  override async applyLifecycle(input: ShopLifecycleInput): Promise<Shop> {
    if (this.shop.status !== input.from) {
      throw new Error('INVALID_STATUS_TRANSITION');
    }
    this.events.push({ action: input.action, from: input.from, to: input.to });
    this.shop = { ...this.shop, ...input.patch, status: input.to };
    return this.shop;
  }

  override async finishVacation(): Promise<Shop | null> {
    return null;
  }
}

class OrdersStub extends BrandOrdersPort {
  constructor(public openOrders: number) {
    super();
  }

  override async orderStats(): Promise<BrandOrderStats> {
    return { total: 0, paid: 0, gmvMinor: 0, lastOrderAt: null };
  }

  override async openOrdersCount(): Promise<number> {
    return this.openOrders;
  }
}

function makeService(shop: Shop, openOrders = 0) {
  const repository = new TestShopRepository(shop);
  const shopsService = {
    getMyShop: vi.fn(async () => repository.shop),
  } as unknown as ShopsService;
  const orders = new OrdersStub(openOrders);
  const service = new VacationService(shopsService, repository, orders);
  return { service, repository, orders };
}
describe('VacationService: отпуск', () => {
  it('отпуск с текущего момента включает ON_VACATION и пишет окно', async () => {
    const { service, repository } = makeService(makeShop());
    const from = new Date(Date.now() - 60_000);
    const to = new Date(Date.now() + 5 * DAY_MS);

    const result = await service.applyVacation('u1', {
      action: 'set',
      from,
      to,
      mode: 'HIDE_BUY',
      message: '  Уезжаем  ',
    });

    expect(result.status).toBe('ON_VACATION');
    expect(result.vacation).toMatchObject({
      state: 'ACTIVE',
      mode: 'HIDE_BUY',
      hidesBuy: true,
      message: 'Уезжаем',
    });
    expect(repository.events).toEqual([
      { action: 'VACATION_SET', from: 'ACTIVE', to: 'ON_VACATION' },
    ]);
    expect(repository.shop.vacationFrom).toEqual(from);
    expect(repository.shop.vacationTo).toEqual(to);
  });

  it('запланированный отпуск оставляет бренд активным', async () => {
    const { service } = makeService(makeShop());
    const from = new Date(Date.now() + 2 * DAY_MS);
    const to = new Date(Date.now() + 9 * DAY_MS);

    const result = await service.applyVacation('u1', {
      action: 'set',
      from,
      to,
      mode: 'EXTEND_LEAD_TIME',
    });

    expect(result.status).toBe('ACTIVE');
    expect(result.vacation).toMatchObject({ state: 'SCHEDULED', hidesBuy: false, message: null });
  });

  it('некорректное окно — 422 VACATION_INVALID и ничего не пишется', async () => {
    const { service, repository } = makeService(makeShop());

    await expect(
      service.applyVacation('u1', {
        action: 'set',
        from: new Date(Date.now() + 5 * DAY_MS),
        to: new Date(Date.now() + DAY_MS),
        mode: 'HIDE_BUY',
      }),
    ).rejects.toMatchObject({ code: 'VACATION_INVALID', httpStatus: 422 });
    expect(repository.events).toEqual([]);
  });

  it('отпуск при запрошенном закрытии — 409 SHOP_CLOSING', async () => {
    const { service } = makeService(makeShop({ closeRequestedAt: new Date() }));

    await expect(
      service.applyVacation('u1', {
        action: 'set',
        from: new Date(),
        to: new Date(Date.now() + 3 * DAY_MS),
        mode: 'HIDE_BUY',
      }),
    ).rejects.toMatchObject({ code: 'SHOP_CLOSING', httpStatus: 409 });
  });

  it('отпуск приостановленного бренда — 412 INVALID_STATUS_TRANSITION', async () => {
    const { service } = makeService(makeShop({ status: 'SUSPENDED' }));

    await expect(service.applyVacation('u1', { action: 'cancel' })).rejects.toMatchObject({
      code: 'INVALID_STATUS_TRANSITION',
      httpStatus: 412,
    });
  });

  it('выключение отпуска возвращает ACTIVE и очищает окно', async () => {
    const { service, repository } = makeService(
      makeShop({
        status: 'ON_VACATION',
        vacationFrom: new Date(Date.now() - DAY_MS),
        vacationTo: new Date(Date.now() + 4 * DAY_MS),
        vacationMode: 'EXTEND_LEAD_TIME',
        vacationMessage: 'В отпуске',
      }),
    );

    const result = await service.applyVacation('u1', { action: 'cancel' });

    expect(result).toEqual({ status: 'ACTIVE', vacation: null });
    expect(repository.events).toEqual([
      { action: 'VACATION_CANCEL', from: 'ON_VACATION', to: 'ACTIVE' },
    ]);
    expect(repository.shop.vacationFrom).toBeNull();
    expect(repository.shop.vacationTo).toBeNull();
    expect(repository.shop.vacationMode).toBeNull();
    expect(repository.shop.vacationMessage).toBeNull();
  });

  it('повторное выключение на активном бренде — идемпотентно, без события', async () => {
    const { service, repository } = makeService(makeShop());

    const result = await service.applyVacation('u1', { action: 'cancel' });

    expect(result).toEqual({ status: 'ACTIVE', vacation: null });
    expect(repository.events).toEqual([]);
  });
});
describe('VacationService: закрытие бренда', () => {
  it('с открытыми заказами: блокирует покупки, но не закрывает сразу', async () => {
    const { service, repository } = makeService(makeShop(), 2);

    const result = await service.requestClose('u1');

    expect(result.status).toBe('ACTIVE');
    expect(result.openOrders).toBe(2);
    expect(result.closeRequestedAt).toBeInstanceOf(Date);
    expect(result.closedAt).toBeNull();
    expect(repository.events).toEqual([
      { action: 'CLOSE_REQUEST', from: 'ACTIVE', to: 'ACTIVE' },
    ]);
    expect(repository.shop.closeRequestedAt).not.toBeNull();
  });

  it('без открытых заказов: бренд закрывается сразу, окно отпуска снимается', async () => {
    const { service, repository } = makeService(
      makeShop({
        status: 'ON_VACATION',
        vacationFrom: new Date(Date.now() - DAY_MS),
        vacationTo: new Date(Date.now() + 4 * DAY_MS),
        vacationMode: 'HIDE_BUY',
      }),
    );

    const result = await service.requestClose('u1');

    expect(result.status).toBe('CLOSED');
    expect(result.openOrders).toBe(0);
    expect(result.closedAt).toBeInstanceOf(Date);
    expect(repository.events).toEqual([
      { action: 'CLOSE_REQUEST', from: 'ON_VACATION', to: 'CLOSED' },
    ]);
    expect(repository.shop.vacationFrom).toBeNull();
    expect(repository.shop.vacationMode).toBeNull();
  });

  it('повторный запрос на закрытом бренде — идемпотентен', async () => {
    const closedAt = new Date('2026-05-01T00:00:00.000Z');
    const { service, repository } = makeService(
      makeShop({ status: 'CLOSED', closeRequestedAt: closedAt, closedAt }),
    );

    const result = await service.requestClose('u1');

    expect(result).toEqual({
      status: 'CLOSED',
      closeRequestedAt: closedAt,
      closedAt,
      openOrders: 0,
    });
    expect(repository.events).toEqual([]);
  });

  it('повторный запрос, когда заказы уже завершены, закрывает бренд', async () => {
    const requestedAt = new Date(Date.now() - DAY_MS);
    const { service, repository } = makeService(
      makeShop({ closeRequestedAt: requestedAt, status: 'ON_VACATION' }),
      0,
    );

    const result = await service.requestClose('u1');

    expect(result.status).toBe('CLOSED');
    expect(repository.shop.closeRequestedAt).toEqual(requestedAt);
  });

  it('закрытие приостановленного бренда — 412 INVALID_STATUS_TRANSITION', async () => {
    const { service } = makeService(makeShop({ status: 'SUSPENDED' }));

    await expect(service.requestClose('u1')).rejects.toMatchObject({
      code: 'INVALID_STATUS_TRANSITION',
      httpStatus: 412,
    });
  });
});
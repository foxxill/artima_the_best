import { describe, expect, it, vi } from 'vitest';
import type { AppConfig } from '../../../shared/kernel/config/index.js';
import type { NotificationQueue } from '../../../shared/kernel/notifications/notification-queue.port.js';
import type { CatalogService, ProductListItem } from '../../catalog/index.js';
import type { AuthService } from '../../identity/index.js';
import type { Shop, ShopsService } from '../../shops/index.js';
import type { CollectionWithItems } from '../domain/collection.entity.js';
import type { CollectionRepository } from '../domain/collection.repository.js';
import type { EditorialSelection } from '../domain/selection.entity.js';
import type { SelectionRepository } from '../domain/selection.repository.js';
import { SelectionService } from './selection.service.js';

const NOW = new Date('2026-01-01T00:00:00.000Z');
const DAY = 24 * 60 * 60 * 1000;

function selection(overrides: Partial<EditorialSelection> = {}): EditorialSelection {
  return {
    id: 'sel-1',
    targetType: 'PRODUCT',
    targetId: 'p1',
    collectionId: null,
    status: 'ACTIVE',
    expiresAt: new Date(NOW.getTime() + 30 * DAY),
    createdByUserId: 'editor-1',
    revokedAt: null,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

function collection(overrides: Partial<CollectionWithItems> = {}): CollectionWithItems {
  return {
    id: 'col-1',
    slug: 'limit',
    title: 'Лимит',
    description: '',
    status: 'PUBLISHED',
    isSponsored: false,
    position: 0,
    publishedAt: NOW,
    curatorName: null,
    createdByUserId: 'editor-1',
    createdAt: NOW,
    updatedAt: NOW,
    items: [
      { productId: 'p1', position: 0 },
      { productId: 'p2', position: 1 },
    ],
    ...overrides,
  };
}

function listItem(id: string): ProductListItem {
  return {
    id,
    shopId: 'shop-1',
    shopSlug: 'shop-1-slug',
    shopName: 'Бренд',
    slug: `product-${id}`,
    title: `Товар ${id}`,
    priceFromMinor: 100_000,
    imageUrls: [],
    imageThumbUrls: [],
    publishedAt: NOW,
    leadTimeDays: null,
    availabilityMode: 'IN_STOCK',
    productionDaysMin: null,
    productionDaysMax: null,
    tags: [],
    category: { slug: 'limit', name: 'Лимит' },
    editorialLabel: null,
  };
}

function shop(overrides: Partial<Shop> = {}): Shop {
  return {
    id: 'shop-1',
    ownerUserId: 'owner-1',
    slug: 'brand',
    name: 'Бренд',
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
    approvedAt: NOW,
    vacationFrom: null,
    vacationTo: null,
    vacationMode: null,
    vacationMessage: null,
    closeRequestedAt: null,
    closedAt: null,
    shippingPriceMinor: 0,
    pickupAvailable: true,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

interface Stubs {
  selections?: Partial<SelectionRepository>;
  collections?: Partial<CollectionRepository>;
  catalog?: Partial<CatalogService>;
  shops?: Partial<ShopsService>;
  notifications?: Partial<NotificationQueue>;
}

function build(stubs: Stubs = {}) {
  const selections = {
    listAll: vi.fn(async () => [selection()]),
    findById: vi.fn(async () => selection()),
    findActiveByTarget: vi.fn(async () => null),
    findActiveByTargets: vi.fn(async () => []),
    create: vi.fn(async (data: { expiresAt: Date }) => selection({ expiresAt: data.expiresAt })),
    update: vi.fn(async (_id: string, data: { expiresAt?: Date }) =>
      selection({ ...(data.expiresAt ? { expiresAt: data.expiresAt } : {}) }),
    ),
    revoke: vi.fn(async (_id: string, revokedAt: Date) =>
      selection({ status: 'REVOKED', revokedAt }),
    ),
    expireDue: vi.fn(async () => []),
    ...stubs.selections,
  };
  const collections = {
    listAll: vi.fn(async () => [collection()]),
    findById: vi.fn(async () => collection()),
    replaceItems: vi.fn(async (_id: string, productIds: readonly string[]) =>
      collection({ items: productIds.map((productId, position) => ({ productId, position })) }),
    ),
    ...stubs.collections,
  };
  const catalog = {
    getListItemsByIds: vi.fn(async (ids: readonly string[]) => ids.map(listItem)),
    ...stubs.catalog,
  };
  const shops = {
    getShopsByIds: vi.fn(async () => [shop()]),
    ...stubs.shops,
  };
  const identity = {
    getAccount: vi.fn(async () => ({ email: 'editor@example.com' })),
  };
  const notifications = {
    enqueue: vi.fn(async () => ({ queued: true })),
    ...stubs.notifications,
  };
  const config = { EDITORIAL_SELECTION_TTL_DAYS: 60 } as unknown as AppConfig;

  const service = new SelectionService(
    selections as unknown as SelectionRepository,
    collections as unknown as CollectionRepository,
    catalog as unknown as CatalogService,
    shops as unknown as ShopsService,
    identity as unknown as AuthService,
    notifications as unknown as NotificationQueue,
    config,
  );
  return { service, selections, collections, catalog, shops, identity, notifications };
}

describe('SelectionService.create', () => {
  it('ставит метку на видимый товар со сроком по умолчанию (D-17)', async () => {
    const { service, selections } = build();

    const view = await service.create('editor-1', { targetType: 'PRODUCT', targetId: 'p1' });

    expect(view.targetTitle).toBe('Товар p1');
    expect(view.status).toBe('ACTIVE');
    const call = (selections.create as unknown as { mock: { calls: unknown[][] } }).mock.calls[0];
    expect(call?.[0]).toMatchObject({
      targetType: 'PRODUCT',
      targetId: 'p1',
      collectionId: null,
      createdByUserId: 'editor-1',
    });
    const expiresAt = (call?.[0] as { expiresAt: Date }).expiresAt;
    expect(expiresAt.getTime()).toBeGreaterThan(Date.now() + 59 * DAY);
  });

  it('скрытый товар метку не получает — 422 SELECTION_TARGET_UNAVAILABLE', async () => {
    const { service, selections } = build({
      catalog: { getListItemsByIds: vi.fn(async () => []) },
    });

    await expect(
      service.create('editor-1', { targetType: 'PRODUCT', targetId: 'ghost' }),
    ).rejects.toMatchObject({ code: 'SELECTION_TARGET_UNAVAILABLE', httpStatus: 422 });
    expect(selections.create).not.toHaveBeenCalled();
  });

  it('скрытый бренд метку не получает — 422', async () => {
    const { service } = build({
      shops: { getShopsByIds: vi.fn(async () => [shop({ isHidden: true })]) },
    });

    await expect(
      service.create('editor-1', { targetType: 'BRAND', targetId: 'shop-1' }),
    ).rejects.toMatchObject({ code: 'SELECTION_TARGET_UNAVAILABLE', httpStatus: 422 });
  });

  it('вторая активная метка на тот же объект — 409 SELECTION_ALREADY_ACTIVE', async () => {
    const { service } = build({
      selections: { findActiveByTarget: vi.fn(async () => selection()) },
    });

    await expect(
      service.create('editor-1', { targetType: 'PRODUCT', targetId: 'p1' }),
    ).rejects.toMatchObject({ code: 'SELECTION_ALREADY_ACTIVE', httpStatus: 409 });
  });

  it('неизвестная подборка — 404 COLLECTION_NOT_FOUND', async () => {
    const { service } = build({ collections: { findById: vi.fn(async () => null) } });

    await expect(
      service.create('editor-1', {
        targetType: 'PRODUCT',
        targetId: 'p1',
        collectionId: 'nope',
      }),
    ).rejects.toMatchObject({ code: 'COLLECTION_NOT_FOUND', httpStatus: 404 });
  });
});

describe('SelectionService.update и revoke', () => {
  it('продлевает срок активной метки', async () => {
    const { service, selections } = build();
    const expiresAt = new Date(Date.now() + 90 * DAY);

    const view = await service.update('sel-1', { expiresAt });

    expect(view.expiresAt).toEqual(expiresAt);
    expect(selections.update).toHaveBeenCalledWith('sel-1', { expiresAt });
  });

  it('правка снятой метки — 412 INVALID_STATUS_TRANSITION', async () => {
    const { service } = build({
      selections: { findById: vi.fn(async () => selection({ status: 'EXPIRED' })) },
    });

    await expect(service.update('sel-1', { expiresAt: new Date() })).rejects.toMatchObject({
      code: 'INVALID_STATUS_TRANSITION',
      httpStatus: 412,
    });
  });

  it('снятие метки оставляет запись со статусом REVOKED', async () => {
    const { service, selections } = build();

    const view = await service.revoke('sel-1');

    expect(view.status).toBe('REVOKED');
    expect(view.revokedAt).toBeInstanceOf(Date);
    expect(selections.revoke).toHaveBeenCalledWith('sel-1', expect.any(Date));
  });

  it('неизвестная метка — 404 SELECTION_NOT_FOUND', async () => {
    const { service } = build({ selections: { findById: vi.fn(async () => null) } });

    await expect(service.revoke('nope')).rejects.toMatchObject({
      code: 'SELECTION_NOT_FOUND',
      httpStatus: 404,
    });
  });
});

describe('SelectionService.runMaintenance (D-17, CAT-16)', () => {
  it('снимает просроченные метки и пишет куратору', async () => {
    const expired = selection({ expiresAt: new Date(NOW.getTime() - DAY) });
    const { service, notifications } = build({
      selections: { expireDue: vi.fn(async () => [expired]) },
      collections: { listAll: vi.fn(async () => []) },
    });

    const result = await service.runMaintenance(NOW);

    expect(result).toEqual({ expiredSelections: 1, hiddenItems: 0 });
    expect(notifications.enqueue).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: 'editorial.selection_expired',
        recipientEmail: 'editor@example.com',
        idempotencyKey: 'editorial.selection_expired:sel-1',
      }),
    );
  });

  it('убирает недоступный товар из подборки и уведомляет куратора', async () => {
    const { service, collections, notifications } = build({
      catalog: { getListItemsByIds: vi.fn(async () => [listItem('p1')]) },
    });

    const result = await service.runMaintenance(NOW);

    expect(result).toEqual({ expiredSelections: 0, hiddenItems: 1 });
    expect(collections.replaceItems).toHaveBeenCalledWith('col-1', ['p1']);
    expect(notifications.enqueue).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: 'editorial.collection_item_hidden',
        idempotencyKey: 'editorial.collection_item_hidden:col-1:p2',
      }),
    );
  });

  it('доступная подборка не переписывается', async () => {
    const { service, collections, notifications } = build();

    const result = await service.runMaintenance(NOW);

    expect(result).toEqual({ expiredSelections: 0, hiddenItems: 0 });
    expect(collections.replaceItems).not.toHaveBeenCalled();
    expect(notifications.enqueue).not.toHaveBeenCalled();
  });

  it('сбой письма не ломает тик', async () => {
    const { service } = build({
      selections: { expireDue: vi.fn(async () => [selection()]) },
      collections: { listAll: vi.fn(async () => []) },
      notifications: {
        enqueue: vi.fn(async () => {
          throw new Error('outbox недоступен');
        }),
      },
    });

    await expect(service.runMaintenance(NOW)).resolves.toEqual({
      expiredSelections: 1,
      hiddenItems: 0,
    });
  });
});

import { describe, expect, it, vi } from 'vitest';
import type { CatalogService, ProductListItem } from '../../catalog/index.js';
import type { CommunityService } from '../../community/index.js';
import type { OrderService } from '../../orders/index.js';
import type { NotificationPreferenceRecord } from '../domain/notification-event.entity.js';
import type {
  NotificationSettingRecord,
} from '../domain/notification.entity.js';
import type { NotificationRepository } from '../domain/notification.repository.js';
import { NotificationService } from './notification.service.js';

const DAY = 24 * 60 * 60 * 1000;
const NOW = new Date();
const daysAgo = (days: number): Date => new Date(NOW.getTime() - days * DAY);

function product(overrides: Partial<ProductListItem> = {}): ProductListItem {
  return {
    id: 'p1',
    shopId: 'shop-1',
    shopSlug: 'brand',
    shopName: 'Бренд',
    slug: 'vase',
    title: 'Ваза',
    priceFromMinor: 100_000,
    imageUrls: [],
    imageThumbUrls: [],
    publishedAt: daysAgo(5),
    leadTimeDays: null,
    availabilityMode: 'IN_STOCK',
    productionDaysMin: null,
    productionDaysMax: null,
    tags: [],
    category: { slug: 'dom', name: 'Дом' },
    editorialLabel: null,
    ...overrides,
  };
}

interface Stubs {
  settings?: Partial<NotificationRepository>;
  catalog?: Partial<CatalogService>;
  community?: Partial<CommunityService>;
  orders?: Partial<OrderService>;
}

function build(stubs: Stubs = {}) {
  const settings = {
    findSetting: vi.fn(async (): Promise<NotificationSettingRecord | null> => null),
    markSeen: vi.fn(async () => undefined),
    updatePreferences: vi.fn(async (_userId: string, patch: Record<string, boolean>) => ({
      newProduct: true,
      orderStatus: true,
      backInStock: true,
      newOrder: true,
      lastSeenAt: null,
      ...patch,
    })),
    listChannelPreferences: vi.fn(async (): Promise<NotificationPreferenceRecord[]> => []),
    setChannelPreference: vi.fn(async () => undefined),
    ...stubs.settings,
  };
  const catalog = {
    listNewestByShops: vi.fn(async () => [] as ProductListItem[]),
    listRestockedProducts: vi.fn(async () => [] as { product: ProductListItem; restockedAt: Date }[]),
    ...stubs.catalog,
  };
  const community = {
    listFollowedShops: vi.fn(async () => [] as { shopId: string; followedAt: Date }[]),
    listFavorites: vi.fn(async () => [] as ProductListItem[]),
    ...stubs.community,
  };
  const orders = {
    listBuyerOrderEvents: vi.fn(async () => []),
    listShopOrderEvents: vi.fn(async () => []),
    ...stubs.orders,
  };

  const service = new NotificationService(
    settings as unknown as NotificationRepository,
    catalog as unknown as CatalogService,
    community as unknown as CommunityService,
    orders as unknown as OrderService,
  );
  return { service, settings, catalog, community, orders };
}

describe('NotificationService.getFeed', () => {
  it('без настроек отдаёт все типы включёнными и пустую ленту', async () => {
    const { service, catalog, community, orders } = build();

    const feed = await service.getFeed('user-1');

    expect(feed.items).toEqual([]);
    expect(feed.unseenCount).toBe(0);
    expect(feed.preferences).toEqual({
      newProduct: true,
      orderStatus: true,
      backInStock: true,
      newOrder: true,
    });
    expect(community.listFollowedShops).toHaveBeenCalledWith('user-1');
    expect(catalog.listNewestByShops).not.toHaveBeenCalled();
    expect(orders.listBuyerOrderEvents).toHaveBeenCalled();
  });

  it('новинка подписки попадает в ленту, опубликованное до подписки — нет', async () => {
    const { service } = build({
      community: {
        listFollowedShops: vi.fn(async () => [
          { shopId: 'shop-1', followedAt: daysAgo(10) },
          { shopId: 'shop-2', followedAt: daysAgo(1) },
        ]),
      },
      catalog: {
        listNewestByShops: vi.fn(async () => [
          product({ id: 'fresh', shopId: 'shop-1', publishedAt: daysAgo(5) }),
          product({ id: 'old', shopId: 'shop-2', publishedAt: daysAgo(5) }),
        ]),
      },
    });

    const feed = await service.getFeed('user-1');

    expect(feed.items.map((item) => item.id)).toEqual(['product:fresh']);
    expect(feed.items[0]).toMatchObject({
      type: 'newProduct',
      title: 'Новинка: Ваза',
      body: 'Бренд',
      link: '/shops/brand/products/vase',
    });
    expect(feed.unseenCount).toBe(1);
  });

  it('смена статуса заказа приходит с подписью статуса и ссылкой на заказ', async () => {
    const { service } = build({
      orders: {
        listBuyerOrderEvents: vi.fn(async () => [
          { orderId: 'o1', number: '2026-000001', toStatus: 'SHIPPED' as const, createdAt: daysAgo(2) },
        ]),
      },
    });

    const feed = await service.getFeed('user-1');

    expect(feed.items[0]).toMatchObject({
      id: `order:o1:${daysAgo(2).toISOString()}`,
      type: 'orderStatus',
      title: 'Заказ 2026-000001: отправлен',
      link: '/orders/o1',
    });
  });

  it('«снова в наличии» — только для товаров из избранного', async () => {
    const { service } = build({
      community: { listFavorites: vi.fn(async () => [product({ id: 'fav' })]) },
      catalog: {
        listRestockedProducts: vi.fn(async () => [
          { product: product({ id: 'fav', title: 'Ваза' }), restockedAt: daysAgo(1) },
          { product: product({ id: 'other', title: 'Кубок' }), restockedAt: daysAgo(1) },
        ]),
      },
    });

    const feed = await service.getFeed('user-1');

    expect(feed.items.map((item) => item.id)).toEqual([`restock:fav:${daysAgo(1).toISOString()}`]);
    expect(feed.items[0]?.title).toBe('«Ваза» снова в наличии');
  });

  it('оплата заказа бренда приходит с суммой и ссылкой в кабинет', async () => {
    const { service } = build({
      orders: {
        listShopOrderEvents: vi.fn(async () => [
          { orderId: 'o2', number: '2026-000002', paidAt: daysAgo(1), totalMinor: 250_000 },
        ]),
      },
    });

    const feed = await service.getFeed('owner-1');

    expect(feed.items[0]).toMatchObject({
      type: 'newOrder',
      title: 'Новый заказ 2026-000002',
      // `ru-RU` в Node разделяет тысячи неразрывным пробелом — сравниваем через тот же формат.
      body: `Оплачен на ${(250_000 / 100).toLocaleString('ru-RU')} ₽`,
      link: '/seller/orders',
    });
  });

  it('события сортируются по дате, `lastSeenAt` задаёт unseenCount', async () => {
    const { service } = build({
      settings: {
        findSetting: vi.fn(async () => ({
          newProduct: true,
          orderStatus: true,
          backInStock: true,
          newOrder: true,
          lastSeenAt: daysAgo(3),
        })),
      },
      orders: {
        listBuyerOrderEvents: vi.fn(async () => [
          { orderId: 'o1', number: '1', toStatus: 'PAID' as const, createdAt: daysAgo(5) },
          { orderId: 'o2', number: '2', toStatus: 'SHIPPED' as const, createdAt: daysAgo(1) },
        ]),
      },
    });

    const feed = await service.getFeed('user-1');

    expect(feed.items.map((item) => item.id)).toEqual([
      `order:o2:${daysAgo(1).toISOString()}`,
      `order:o1:${daysAgo(5).toISOString()}`,
    ]);
    expect(feed.unseenCount).toBe(1);
  });

  it('выключенный тип не читает порты и не попадает в ленту', async () => {
    const { service, community, catalog, orders } = build({
      settings: {
        findSetting: vi.fn(async () => ({
          newProduct: false,
          orderStatus: false,
          backInStock: false,
          newOrder: false,
          lastSeenAt: null,
        })),
      },
    });

    const feed = await service.getFeed('user-1');

    expect(feed.items).toEqual([]);
    expect(feed.preferences.newProduct).toBe(false);
    expect(community.listFollowedShops).not.toHaveBeenCalled();
    expect(community.listFavorites).not.toHaveBeenCalled();
    expect(catalog.listNewestByShops).not.toHaveBeenCalled();
    expect(orders.listBuyerOrderEvents).not.toHaveBeenCalled();
    expect(orders.listShopOrderEvents).not.toHaveBeenCalled();
  });
});

describe('NotificationService: настройки и отметка просмотра', () => {
  it('`markSeen` ставит текущее время через репозиторий', async () => {
    const { service, settings } = build();

    await service.markSeen('user-1');

    expect(settings.markSeen).toHaveBeenCalledTimes(1);
    const markSeenMock = settings.markSeen as unknown as {
      mock: { calls: [string, Date][] };
    };
    const [, seenAt] = markSeenMock.mock.calls[0] as [string, Date];
    expect(seenAt.getTime()).toBeGreaterThanOrEqual(NOW.getTime());
  });

  it('`getPreferences` без строки отдаёт дефолты и `lastSeenAt: null`', async () => {
    const { service } = build();

    expect(await service.getPreferences('user-1')).toEqual({
      newProduct: true,
      orderStatus: true,
      backInStock: true,
      newOrder: true,
      lastSeenAt: null,
      email: { 'auth.welcome': true, 'marketing.digest': false },
      transactional: ['auth.welcome'],
    });
  });

  it('`updatePreferences` передаёт патч ленты в репозиторий', async () => {
    const { service, settings } = build();

    const view = await service.updatePreferences('user-1', { backInStock: false });

    expect(settings.updatePreferences).toHaveBeenCalledWith('user-1', { backInStock: false });
    expect(view.backInStock).toBe(false);
    expect(view.email).toEqual({ 'auth.welcome': true, 'marketing.digest': false });
  });
});

describe('NotificationService: канальные настройки писем', () => {
  it('накладывает строки пользователя поверх дефолтов', async () => {
    const { service } = build({
      settings: {
        listChannelPreferences: vi.fn(async () => [
          { type: 'marketing.digest', channel: 'EMAIL' as const, enabled: true },
        ]),
      },
    });

    const view = await service.getPreferences('user-1');

    expect(view.email).toEqual({ 'auth.welcome': true, 'marketing.digest': true });
  });

  it('не даёт выключить транзакционный тип', async () => {
    const { service, settings } = build();

    await expect(
      service.updatePreferences('user-1', { email: { 'auth.welcome': false } }),
    ).rejects.toMatchObject({ code: 'TRANSACTIONAL_TYPE_LOCKED', httpStatus: 409 });
    expect(settings.setChannelPreference).not.toHaveBeenCalled();
    expect(settings.updatePreferences).not.toHaveBeenCalled();
  });

  it('не даёт включить маркетинг без согласия', async () => {
    const { service, settings } = build();

    await expect(
      service.updatePreferences('user-1', { email: { 'marketing.digest': true } }),
    ).rejects.toMatchObject({ code: 'MARKETING_CONSENT_REQUIRED', httpStatus: 409 });
    expect(settings.setChannelPreference).not.toHaveBeenCalled();
  });

  it('сохраняет отказ от маркетинга', async () => {
    const { service, settings } = build();

    await service.updatePreferences('user-1', { email: { 'marketing.digest': false } });

    expect(settings.setChannelPreference).toHaveBeenCalledWith(
      'user-1',
      { type: 'marketing.digest', enabled: false },
      'EMAIL',
    );
  });

  it('не трогает переключатели ленты, если патч только про письма', async () => {
    const { service, settings } = build();

    const view = await service.updatePreferences('user-1', {
      email: { 'marketing.digest': false },
    });

    expect(settings.updatePreferences).not.toHaveBeenCalled();
    expect(view.newProduct).toBe(true);
  });
});


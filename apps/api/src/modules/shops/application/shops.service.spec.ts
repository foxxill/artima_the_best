import { describe, expect, it, vi } from 'vitest';
import { DomainError } from '../../../shared/kernel/errors/domain-error.js';
import type { AuthService } from '../../identity/index.js';
import type {
  BrandApplication,
  CreateShopData,
  Shop,
  ShopModerationEvent,
  ShopWithApplication,
  UpdateShopPatch,
} from '../domain/shop.entity.js';
import { ShopRepository } from '../domain/shop.repository.js';
import { ShopsService } from './shops.service.js';

const NOW = new Date('2026-01-01T00:00:00.000Z');

function makeShop(overrides: Partial<Shop> = {}): Shop {
  return {
    id: 'shop-1',
    ownerUserId: 'u1',
    slug: 'anna-shop',
    name: 'Мастерская Анны',
    description: null,
    city: null,
    logoUrl: null,
    contactPhone: null,
    pickupAddress: null,
    returnPolicy: null,
    status: 'ACTIVE',
    isHidden: false,
    shippingPriceMinor: 0,
    pickupAvailable: true,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

class InMemoryShopRepository extends ShopRepository {
  readonly shops = new Map<string, Shop>();
  readonly log: string[] = [];
  createError: unknown = null;

  override async findBySlug(slug: string): Promise<Shop | null> {
    return [...this.shops.values()].find((shop) => shop.slug === slug) ?? null;
  }

  override async findByOwnerId(ownerUserId: string): Promise<Shop | null> {
    return [...this.shops.values()].find((shop) => shop.ownerUserId === ownerUserId) ?? null;
  }

  override async findByIds(ids: readonly string[]): Promise<Shop[]> {
    return [...this.shops.values()].filter((shop) => ids.includes(shop.id));
  }

  override async findActiveIds(): Promise<string[]> {
    return [...this.shops.values()]
      .filter((shop) => shop.status === 'ACTIVE' && !shop.isHidden)
      .map((shop) => shop.id);
  }

  override async findAllIds(): Promise<string[]> {
    return [...this.shops.values()].map((shop) => shop.id);
  }

  override async create(data: CreateShopData): Promise<Shop> {
    this.log.push('create');
    if (this.createError) {
      throw this.createError;
    }
    const shop = makeShop({ id: `shop-${this.shops.size + 1}`, ...data });
    this.shops.set(shop.id, shop);
    return shop;
  }

  override async update(id: string, patch: UpdateShopPatch): Promise<Shop | null> {
    const shop = this.shops.get(id);
    if (!shop) {
      return null;
    }
    const updated = { ...shop, ...patch, updatedAt: NOW };
    this.shops.set(id, updated);
    return updated;
  }

  // Модерация брендов проверяется в `ShopModerationService` и e2e; здесь — заглушки.

  override async getApplication(): Promise<BrandApplication | null> {
    return null;
  }

  override async submitApplication(): Promise<BrandApplication> {
    throw new Error('submitApplication не используется в тестах ShopsService');
  }

  override async listByStatus(): Promise<ShopWithApplication[]> {
    return [];
  }

  override async transition(): Promise<void> {
    throw new Error('transition не используется в тестах ShopsService');
  }

  override async listModerationEvents(): Promise<ShopModerationEvent[]> {
    return [];
  }
}

function identityStub(log: string[]): AuthService {
  return {
    grantRole: vi.fn(async () => {
      log.push('grantRole');
    }),
    buildUser: vi.fn(async () => ({
      userId: 'u1',
      email: 'anna@example.com',
      roles: ['BUYER', 'SELLER'] as const,
    })),
    issueToken: vi.fn(async () => 'fresh-token'),
  } as unknown as AuthService;
}

const shopBody = {
  name: 'Мастерская Анны',
  slug: 'anna-shop',
  shippingPriceMinor: 0,
  pickupAvailable: true,
};

describe('ShopsService', () => {
  it('выдаёт роль SELLER до создания мастерской и возвращает новый токен', async () => {
    const repository = new InMemoryShopRepository();
    const log = repository.log;
    const service = new ShopsService(repository, identityStub(log));

    const result = await service.createShop('u1', shopBody);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(log).toEqual(['grantRole', 'create']);
    expect(result.value.shop.slug).toBe('anna-shop');
    expect(result.value.token).toBe('fresh-token');
    expect(result.value.user.roles).toEqual(['BUYER', 'SELLER']);
  });

  it('вторая мастерская у того же владельца — конфликт без выдачи роли', async () => {
    const repository = new InMemoryShopRepository();
    repository.shops.set('shop-1', makeShop());
    const log = repository.log;
    const service = new ShopsService(repository, identityStub(log));

    const result = await service.createShop('u1', shopBody);

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('SHOP_ALREADY_EXISTS');
      expect(result.error.httpStatus).toBe(409);
    }
    expect(log).toEqual([]);
  });

  it('занятый slug из репозитория превращается в доменную ошибку', async () => {
    const repository = new InMemoryShopRepository();
    repository.createError = DomainError.conflict('SLUG_TAKEN', 'Этот адрес мастерской уже занят');
    const service = new ShopsService(repository, identityStub(repository.log));

    const result = await service.createShop('u1', shopBody);

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('SLUG_TAKEN');
    }
  });

  it('витрина не отдаёт скрытую или неактивную мастерскую', async () => {
    const repository = new InMemoryShopRepository();
    repository.shops.set('shop-1', makeShop({ isHidden: true }));
    const service = new ShopsService(repository, identityStub([]));

    await expect(service.getShopBySlug('anna-shop')).rejects.toMatchObject({
      code: 'SHOP_NOT_FOUND',
      httpStatus: 404,
    });
  });

  it('витрина отдаёт активную мастерскую', async () => {
    const repository = new InMemoryShopRepository();
    repository.shops.set('shop-1', makeShop());
    const service = new ShopsService(repository, identityStub([]));

    await expect(service.getShopBySlug('anna-shop')).resolves.toMatchObject({
      slug: 'anna-shop',
      ownerUserId: 'u1',
    });
  });

  it('правка без мастерской — 404', async () => {
    const service = new ShopsService(new InMemoryShopRepository(), identityStub([]));

    await expect(service.updateMyShop('u1', { name: 'Новое имя' })).rejects.toMatchObject({
      code: 'SHOP_NOT_FOUND',
      httpStatus: 404,
    });
  });
});

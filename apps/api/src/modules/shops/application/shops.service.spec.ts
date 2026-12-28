import { describe, expect, it, vi } from 'vitest';
import { DomainError } from '../../../shared/kernel/errors/domain-error.js';
import type { AuthService } from '../../identity/index.js';
import type { MediaService } from '../../media/index.js';
import type {
  CreateShopData,
  Shop,
  ShopModerationEvent,
  ShopWithApplication,
  UpdateShopPatch,
} from '../domain/shop.entity.js';
import { ShopRepository } from '../domain/shop.repository.js';
import { TeamRepository } from '../domain/team.repository.js';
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
    story: null,
    specialization: null,
    productionInfo: null,
    productionTerms: null,
    websiteUrl: null,
    coverUrl: null,
    logoMediaId: null,
    coverMediaId: null,
    socialLinks: [],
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

  override async findPublic(): Promise<Shop[]> {
    return [...this.shops.values()]
      .filter((shop) => shop.status === 'ACTIVE' && !shop.isHidden)
      .sort((left, right) => left.name.localeCompare(right.name));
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

function mediaStub(): MediaService {
  return {
    assertAttachable: vi.fn(async () => undefined),
    getPublicUrls: vi.fn(async (ids: readonly string[]) => {
      const urls = new Map<string, { full: string; card: string; thumb: string }>();
      for (const id of ids) {
        urls.set(id, {
          full: `https://cdn.example.com/${id}/full.webp`,
          card: `https://cdn.example.com/${id}/card.webp`,
          thumb: `https://cdn.example.com/${id}/thumb.webp`,
        });
      }
      return urls;
    }),
    syncShopMedia: vi.fn(async () => undefined),
  } as unknown as MediaService;
}

function makeService(
  repository: ShopRepository,
  log: string[] = [],
  media: MediaService = mediaStub(),
): ShopsService {
  return new ShopsService(repository, identityStub(log), media, teamStub());
}

/** Команда бренда в unit-тестах `ShopsService`: участников нет, владелец — по `ownerUserId`. */
function teamStub(): TeamRepository {
  return {
    findMembershipByAccount: vi.fn(async () => null),
  } as unknown as TeamRepository;
}

const shopBody = {
  name: 'Мастерская Анны',
  slug: 'anna-shop',
  shippingPriceMinor: 0,
  pickupAvailable: true,
};

/** Тело без `slug`: адрес бренда сервер строит из названия. */
const autoSlugBody = {
  name: 'Мастерская Анны',
  shippingPriceMinor: 0,
  pickupAvailable: true,
};

describe('ShopsService', () => {
  it('выдаёт роль SELLER до создания мастерской и возвращает новый токен', async () => {
    const repository = new InMemoryShopRepository();
    const log = repository.log;
    const service = makeService(repository, log);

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
    const service = makeService(repository, log);

    const result = await service.createShop('u1', shopBody);

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('SHOP_ALREADY_EXISTS');
      expect(result.error.httpStatus).toBe(409);
    }
    expect(log).toEqual([]);
  });

  it('без slug строит адрес бренда из названия', async () => {
    const repository = new InMemoryShopRepository();
    const service = makeService(repository);

    const result = await service.createShop('u1', autoSlugBody);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.shop.slug).toBe('masterskaya-anny');
  });

  it('занятый сгенерированный адрес получает следующий суффикс', async () => {
    const repository = new InMemoryShopRepository();
    repository.shops.set(
      'shop-1',
      makeShop({ id: 'shop-1', ownerUserId: 'u2', slug: 'masterskaya-anny' }),
    );
    const service = makeService(repository);

    const result = await service.createShop('u1', autoSlugBody);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.shop.slug).toBe('masterskaya-anny-2');
  });

  it('гонку за сгенерированный адрес переживает повтором', async () => {
    const repository = new InMemoryShopRepository();
    const service = makeService(repository);
    const original = repository.create.bind(repository);
    let calls = 0;
    vi.spyOn(repository, 'create').mockImplementation(async (data) => {
      calls += 1;
      if (calls === 1) {
        // Параллельный запрос занял адрес между подбором и вставкой.
        repository.shops.set(
          'racer',
          makeShop({ id: 'racer', ownerUserId: 'u9', slug: data.slug }),
        );
        throw DomainError.conflict('SLUG_TAKEN', 'Этот адрес бренда уже занят');
      }
      return original(data);
    });

    const result = await service.createShop('u1', autoSlugBody);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.shop.slug).toBe('masterskaya-anny-2');
    expect(calls).toBe(2);
  });

  it('занятый slug из репозитория превращается в доменную ошибку', async () => {
    const repository = new InMemoryShopRepository();
    repository.createError = DomainError.conflict('SLUG_TAKEN', 'Этот адрес мастерской уже занят');
    const service = makeService(repository, repository.log);

    const result = await service.createShop('u1', shopBody);

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe('SLUG_TAKEN');
    }
  });

  it('витрина не отдаёт скрытую или неактивную мастерскую', async () => {
    const repository = new InMemoryShopRepository();
    repository.shops.set('shop-1', makeShop({ isHidden: true }));
    const service = makeService(repository);

    await expect(service.getShopBySlug('anna-shop')).rejects.toMatchObject({
      code: 'SHOP_NOT_FOUND',
      httpStatus: 404,
    });
  });

  it('витрина отдаёт активную мастерскую', async () => {
    const repository = new InMemoryShopRepository();
    repository.shops.set('shop-1', makeShop());
    const service = makeService(repository);

    await expect(service.getShopBySlug('anna-shop')).resolves.toMatchObject({
      slug: 'anna-shop',
      ownerUserId: 'u1',
    });
  });

  it('правка без мастерской — 404', async () => {
    const service = makeService(new InMemoryShopRepository());

    await expect(service.updateMyShop('u1', { name: 'Новое имя' })).rejects.toMatchObject({
      code: 'SHOP_NOT_FOUND',
      httpStatus: 404,
    });
  });

  it('публичный список брендов: только активные и не скрытые, по имени', async () => {
    const repository = new InMemoryShopRepository();
    repository.shops.set('shop-1', makeShop({ id: 'shop-1', name: 'Бета', slug: 'beta' }));
    repository.shops.set('shop-2', makeShop({ id: 'shop-2', name: 'Альфа', slug: 'alfa' }));
    repository.shops.set(
      'shop-3',
      makeShop({ id: 'shop-3', name: 'Гамма', slug: 'gamma', status: 'SUSPENDED' }),
    );
    repository.shops.set(
      'shop-4',
      makeShop({ id: 'shop-4', name: 'Дельта', slug: 'delta', isHidden: true }),
    );
    const service = makeService(repository);

    const shops = await service.listPublicShops();

    expect(shops.map((shop) => shop.name)).toEqual(['Альфа', 'Бета']);
  });

  it('логотип из media: URL берётся из файла, использование синхронизируется', async () => {
    const repository = new InMemoryShopRepository();
    repository.shops.set('shop-1', makeShop());
    const media = mediaStub();
    const service = makeService(repository, [], media);

    const updated = await service.updateMyShop('u1', {
      logoMediaId: 'm-logo',
      story: 'История бренда',
    });

    expect(media.assertAttachable).toHaveBeenCalledWith('u1', ['m-logo']);
    expect(updated.logoMediaId).toBe('m-logo');
    expect(updated.logoUrl).toBe('https://cdn.example.com/m-logo/full.webp');
    expect(updated.story).toBe('История бренда');
    expect(media.syncShopMedia).toHaveBeenCalledWith('u1', 'shop-1', ['m-logo']);
  });

  it('чужой файл логотипа не сохраняет настройки', async () => {
    const repository = new InMemoryShopRepository();
    repository.shops.set('shop-1', makeShop());
    const media = mediaStub();
    vi.mocked(media.assertAttachable).mockRejectedValueOnce(
      DomainError.notFound('MEDIA_NOT_FOUND', 'Файл не найден'),
    );
    const service = makeService(repository, [], media);

    await expect(service.updateMyShop('u1', { logoMediaId: 'm-foreign' })).rejects.toMatchObject({
      code: 'MEDIA_NOT_FOUND',
      httpStatus: 404,
    });
    expect(repository.shops.get('shop-1')?.logoMediaId).toBeNull();
    expect(media.syncShopMedia).not.toHaveBeenCalled();
  });

  it('сбой синхронизации MediaUsage не отменяет сохранение настроек', async () => {
    const repository = new InMemoryShopRepository();
    repository.shops.set('shop-1', makeShop());
    const media = mediaStub();
    vi.mocked(media.syncShopMedia).mockRejectedValueOnce(new Error('media down'));
    const service = makeService(repository, [], media);

    const updated = await service.updateMyShop('u1', { logoMediaId: 'm-logo' });

    expect(updated.logoUrl).toBe('https://cdn.example.com/m-logo/full.webp');
  });
});

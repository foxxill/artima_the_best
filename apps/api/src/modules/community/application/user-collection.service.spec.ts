import { describe, expect, it, vi } from 'vitest';
import type { CatalogService, ProductListItem } from '../../catalog/index.js';
import type {
  UserCollectionRow,
  UserCollectionView,
} from '../domain/user-collection.entity.js';
import { USER_COLLECTION_LIMITS } from '../domain/user-collection.entity.js';
import type { UserCollectionRepository } from '../domain/user-collection.repository.js';
import { UserCollectionService } from './user-collection.service.js';

const NOW = new Date('2026-01-01T00:00:00.000Z');

/** Товары с префиксом `hidden` считаются скрытыми: проверка видимости — в `catalog`. */
function listItem(id: string): ProductListItem {
  return {
    id,
    shopId: 'shop-1',
    shopSlug: 'brand-1',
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

function row(
  id: string,
  productIds: readonly string[],
  overrides: Partial<UserCollectionRow> = {},
): UserCollectionRow {
  return {
    id,
    userId: 'user-1',
    title: `Коллекция ${id}`,
    description: null,
    createdAt: NOW,
    updatedAt: NOW,
    items: productIds.map((productId, position) => ({ productId, position })),
    ...overrides,
  };
}

function build(stubs: { collections?: Partial<UserCollectionRepository> } = {}) {
  const collections = {
    listByUser: vi.fn(async () => [] as UserCollectionRow[]),
    findById: vi.fn(async () => null as UserCollectionRow | null),
    countByUser: vi.fn(async () => 0),
    create: vi.fn(async () => row('c1', [])),
    update: vi.fn(async () => row('c1', [])),
    remove: vi.fn(async () => true),
    replaceItems: vi.fn(async () => row('c1', [])),
    addItem: vi.fn(async () => row('c1', ['p1'])),
    removeItem: vi.fn(async () => row('c1', [])),
    ...stubs.collections,
  };
  const catalog = {
    getListItemsByIds: vi.fn(async (ids: readonly string[]) =>
      ids.filter((id) => !id.startsWith('hidden')).map((id) => listItem(id)),
    ),
  };

  const service = new UserCollectionService(
    collections as unknown as UserCollectionRepository,
    catalog as unknown as CatalogService,
  );
  return { service, collections, catalog };
}

describe('UserCollectionService.list', () => {
  it('отдаёт превью до 4 видимых товаров, счётчик — весь состав', async () => {
    const { service } = build({
      collections: {
        listByUser: vi.fn(async () => [
          row('c1', ['hidden-1', 'p1', 'p2', 'hidden-2', 'p3', 'p4', 'p5']),
        ]),
      },
    });

    const [summary] = await service.list('user-1');

    expect(summary).toMatchObject({ id: 'c1', itemCount: 7 });
    expect(summary?.preview.map((item) => item.id)).toEqual(['p1', 'p2', 'p3', 'p4']);
  });

  it('пустой список не ходит в catalog', async () => {
    const { service, catalog } = build();

    expect(await service.list('user-1')).toEqual([]);
    expect(catalog.getListItemsByIds).not.toHaveBeenCalled();
  });

  it('`?product=` добавляет hasProduct к каждой подборке', async () => {
    const { service } = build({
      collections: {
        listByUser: vi.fn(async () => [row('c1', ['p1']), row('c2', ['p2'])]),
      },
    });

    const withProduct = await service.list('user-1', 'p1');
    expect(withProduct.map((item) => item.hasProduct)).toEqual([true, false]);

    const plain = await service.list('user-1');
    expect(plain[0]).not.toHaveProperty('hasProduct');
  });
});

describe('UserCollectionService.get', () => {
  it('отдаёт видимые товары в порядке коллекции', async () => {
    const { service } = build({
      collections: { findById: vi.fn(async () => row('c1', ['p2', 'hidden-1', 'p1'])) },
    });

    const view: UserCollectionView = await service.get('user-1', 'c1');

    expect(view.items.map((item) => item.id)).toEqual(['p2', 'p1']);
    expect(view.itemCount).toBe(3);
  });

  it('чужая или несуществующая коллекция — 404 USER_COLLECTION_NOT_FOUND', async () => {
    const { service } = build();

    await expect(service.get('user-1', 'alien')).rejects.toMatchObject({
      code: 'USER_COLLECTION_NOT_FOUND',
      httpStatus: 404,
    });
  });
});

describe('UserCollectionService.create', () => {
  it('создаёт коллекцию с описанием и без него', async () => {
    const { service, collections } = build();

    await service.create('user-1', { title: 'Идеи для подарков' });
    expect(collections.create).toHaveBeenCalledWith('user-1', {
      title: 'Идеи для подарков',
      description: null,
    });
  });

  it(`больше ${USER_COLLECTION_LIMITS.collections} коллекций — 409 USER_COLLECTION_LIMIT`, async () => {
    const { service, collections } = build({
      collections: { countByUser: vi.fn(async () => USER_COLLECTION_LIMITS.collections) },
    });

    await expect(service.create('user-1', { title: 'Ещё одна' })).rejects.toMatchObject({
      code: 'USER_COLLECTION_LIMIT',
      httpStatus: 409,
    });
    expect(collections.create).not.toHaveBeenCalled();
  });
});

describe('UserCollectionService.update и remove', () => {
  it('правит название и очищает описание через null', async () => {
    const { service, collections } = build({
      collections: { update: vi.fn(async () => row('c1', [])) },
    });

    await service.update('user-1', 'c1', { description: null });

    expect(collections.update).toHaveBeenCalledWith('user-1', 'c1', {
      title: undefined,
      description: null,
    });
  });

  it('несуществующая коллекция — 404 при правке и удалении', async () => {
    const { service } = build({
      collections: {
        update: vi.fn(async () => null),
        remove: vi.fn(async () => false),
      },
    });

    await expect(service.update('user-1', 'alien', { title: 'Имя' })).rejects.toMatchObject({
      code: 'USER_COLLECTION_NOT_FOUND',
    });
    await expect(service.remove('user-1', 'alien')).rejects.toMatchObject({
      code: 'USER_COLLECTION_NOT_FOUND',
    });
  });
});

describe('UserCollectionService.replaceItems', () => {
  it('схлопывает дубли, сохраняет порядок и отдаёт состав', async () => {
    const { service, collections } = build({
      collections: {
        findById: vi.fn(async () => row('c1', ['p1'])),
        replaceItems: vi.fn(async () => row('c1', ['p2', 'p1'])),
      },
    });

    await service.replaceItems('user-1', 'c1', ['p2', 'p1', 'p2']);

    expect(collections.replaceItems).toHaveBeenCalledWith('user-1', 'c1', ['p2', 'p1']);
  });

  it('новый скрытый товар — 422 COLLECTION_PRODUCT_UNAVAILABLE', async () => {
    const { service, collections } = build({
      collections: { findById: vi.fn(async () => row('c1', ['p1'])) },
    });

    await expect(
      service.replaceItems('user-1', 'c1', ['p1', 'hidden-1', 'p9']),
    ).rejects.toMatchObject({
      code: 'COLLECTION_PRODUCT_UNAVAILABLE',
      httpStatus: 422,
      meta: { productIds: ['hidden-1'] },
    });
    expect(collections.replaceItems).not.toHaveBeenCalled();
  });

  it('уже добавленный и позже скрытый товар остаётся в составе', async () => {
    const { service, collections } = build({
      collections: {
        findById: vi.fn(async () => row('c1', ['hidden-1', 'p1'])),
        replaceItems: vi.fn(async () => row('c1', ['hidden-1', 'p1'])),
      },
    });

    await service.replaceItems('user-1', 'c1', ['hidden-1', 'p1']);

    expect(collections.replaceItems).toHaveBeenCalledWith('user-1', 'c1', ['hidden-1', 'p1']);
  });

  it(`больше ${USER_COLLECTION_LIMITS.items} товаров — 409 USER_COLLECTION_ITEMS_LIMIT`, async () => {
    const { service } = build({
      collections: { findById: vi.fn(async () => row('c1', [])) },
    });
    const ids = Array.from({ length: USER_COLLECTION_LIMITS.items + 1 }, (_, i) => `p${i}`);

    await expect(service.replaceItems('user-1', 'c1', ids)).rejects.toMatchObject({
      code: 'USER_COLLECTION_ITEMS_LIMIT',
      httpStatus: 409,
    });
  });
});

describe('UserCollectionService.addItem', () => {
  it('добавляет видимый товар', async () => {
    const { service, collections } = build({
      collections: {
        findById: vi.fn(async () => row('c1', ['p2'])),
        addItem: vi.fn(async () => row('c1', ['p2', 'p1'])),
      },
    });

    await service.addItem('user-1', 'c1', 'p1');

    expect(collections.addItem).toHaveBeenCalledWith('user-1', 'c1', 'p1');
  });

  it('повторное добавление идемпотентно и не трогает репозиторий', async () => {
    const { service, collections } = build({
      collections: { findById: vi.fn(async () => row('c1', ['p1'])) },
    });

    await service.addItem('user-1', 'c1', 'p1');

    expect(collections.addItem).not.toHaveBeenCalled();
  });

  it('скрытый или несуществующий товар — 422', async () => {
    const { service, collections } = build({
      collections: { findById: vi.fn(async () => row('c1', [])) },
    });

    await expect(service.addItem('user-1', 'c1', 'hidden-1')).rejects.toMatchObject({
      code: 'COLLECTION_PRODUCT_UNAVAILABLE',
      httpStatus: 422,
    });
    expect(collections.addItem).not.toHaveBeenCalled();
  });

  it(`полная коллекция (${USER_COLLECTION_LIMITS.items}) — 409`, async () => {
    const ids = Array.from({ length: USER_COLLECTION_LIMITS.items }, (_, i) => `p${i}`);
    const { service } = build({
      collections: { findById: vi.fn(async () => row('c1', ids)) },
    });

    await expect(service.addItem('user-1', 'c1', 'p-new')).rejects.toMatchObject({
      code: 'USER_COLLECTION_ITEMS_LIMIT',
      httpStatus: 409,
    });
  });
});

describe('UserCollectionService.removeItem', () => {
  it('удаление отсутствующего товара не ошибка', async () => {
    const { service, collections } = build();

    await service.removeItem('user-1', 'c1', 'p1');

    expect(collections.removeItem).toHaveBeenCalledWith('user-1', 'c1', 'p1');
  });

  it('чужая коллекция — 404', async () => {
    const { service } = build({ collections: { removeItem: vi.fn(async () => null) } });

    await expect(service.removeItem('user-1', 'alien', 'p1')).rejects.toMatchObject({
      code: 'USER_COLLECTION_NOT_FOUND',
      httpStatus: 404,
    });
  });
});


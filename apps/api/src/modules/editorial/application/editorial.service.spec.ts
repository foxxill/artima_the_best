import { describe, expect, it, vi } from 'vitest';
import { DomainError } from '../../../shared/kernel/errors/domain-error.js';
import type { CatalogService, ProductListItem } from '../../catalog/index.js';
import type {
  CollectionStatus,
  CollectionWithItems,
  CreateCollectionData,
  UpdateCollectionData,
} from '../domain/collection.entity.js';
import type { CollectionRepository } from '../domain/collection.repository.js';
import type { SelectionRepository } from '../domain/selection.repository.js';
import { EditorialService } from './editorial.service.js';

const NOW = new Date('2026-01-01T00:00:00.000Z');

function collection(overrides: Partial<CollectionWithItems> = {}): CollectionWithItems {
  return {
    id: 'col-1',
    slug: 'limit',
    title: 'Лимит',
    description: 'Лимитированные серии',
    status: 'PUBLISHED',
    isSponsored: false,
    position: 0,
    publishedAt: NOW,
    curatorName: null,
    createdByUserId: 'user-editor',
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

interface Stubs {
  collections?: Partial<CollectionRepository>;
  selections?: Partial<SelectionRepository>;
  catalog?: Partial<CatalogService>;
}

function build(stubs: Stubs = {}) {
  const collections = {
    listPublished: vi.fn(async () => [collection()]),
    findPublishedBySlug: vi.fn(async () => collection()),
    findPublishedByProduct: vi.fn(async () => collection()),
    listAll: vi.fn(async () => [collection()]),
    findById: vi.fn(async () => collection()),
    existsBySlug: vi.fn(async () => false),
    create: vi.fn(async (data: CreateCollectionData) =>
      collection({ ...data, status: 'DRAFT', publishedAt: null, items: [] }),
    ),
    update: vi.fn(async (_id: string, data: UpdateCollectionData) => collection(data)),
    replaceItems: vi.fn(async (_id: string, productIds: readonly string[]) =>
      collection({
        items: productIds.map((productId, position) => ({ productId, position })),
      }),
    ),
    setStatus: vi.fn(
      async (_id: string, status: CollectionStatus, publishedAt: Date | null) =>
        collection({ status, publishedAt }),
    ),
    ...stubs.collections,
  };
  const selections = {
    findActiveByTarget: vi.fn(async () => null),
    ...stubs.selections,
  };
  const catalog = {
    getListItemsByIds: vi.fn(async (ids: readonly string[]) => ids.map(listItem)),
    listCategories: vi.fn(async () => []),
    ...stubs.catalog,
  };

  const service = new EditorialService(
    collections as unknown as CollectionRepository,
    selections as unknown as SelectionRepository,
    catalog as unknown as CatalogService,
  );
  return { service, collections, selections, catalog };
}

describe('EditorialService.listPublished', () => {
  it('отдаёт сводки с числом товаров, без состава', async () => {
    const { service } = build();

    const list = await service.listPublished();

    expect(list).toEqual([
      {
        slug: 'limit',
        title: 'Лимит',
        description: 'Лимитированные серии',
        isSponsored: false,
        position: 0,
        publishedAt: NOW,
        curatorName: null,
        coverUrl: null,
        itemCount: 2,
      },
    ]);
  });

  it('фильтр по категории оставляет подборки с товарами раздела и его подкатегорий', async () => {
    const { service } = build({
      catalog: {
        listCategories: vi.fn(async () => [
          {
            id: 'c1',
            parentId: null,
            slug: 'dom',
            name: 'Дом',
            path: '/dom/',
            depth: 0,
            position: 0,
            isActive: true,
            seoTitle: null,
            seoDescription: null,
            heroText: null,
            children: [
              {
                id: 'c2',
                parentId: 'c1',
                slug: 'svet',
                name: 'Свет',
                path: '/dom/svet/',
                depth: 1,
                position: 0,
                isActive: true,
                seoTitle: null,
                seoDescription: null,
                heroText: null,
                children: [],
              },
            ],
          },
        ]),
        getListItemsByIds: vi.fn(async (ids: readonly string[]) =>
          ids.map((id) => ({ ...listItem(id), category: { slug: 'svet', name: 'Свет' } })),
        ),
      },
    });

    const matched = await service.listPublished('dom');
    expect(matched).toHaveLength(1);

    const other = await service.listPublished('odezhda');
    expect(other).toEqual([]);
  });
});

describe('EditorialService.getPublished', () => {
  it('разворачивает состав через catalog', async () => {
    const { service, catalog } = build();

    const view = await service.getPublished('limit');

    expect(view.items.map((item) => item.id)).toEqual(['p1', 'p2']);
    expect(catalog.getListItemsByIds).toHaveBeenCalledWith(['p1', 'p2']);
  });

  it('черновик и неизвестный slug — 404', async () => {
    const { service } = build({
      collections: { findPublishedBySlug: vi.fn(async () => null) },
    });

    await expect(service.getPublished('limit')).rejects.toMatchObject({
      code: 'COLLECTION_NOT_FOUND',
      httpStatus: 404,
    });
  });
});

describe('EditorialService.create', () => {
  it('подставляет создателя, черновик, флаги по умолчанию', async () => {
    const { service, collections } = build();

    const view = await service.create('user-editor', {
      slug: 'custom',
      title: 'Кастом',
      description: '',
    });

    expect(collections.create).toHaveBeenCalledWith({
      slug: 'custom',
      title: 'Кастом',
      description: '',
      isSponsored: false,
      position: 0,
      curatorName: null,
      createdByUserId: 'user-editor',
    });
    expect(view.status).toBe('DRAFT');
    expect(view.itemIds).toEqual([]);
  });

  it('без slug строит адрес из названия подборки', async () => {
    const { service, collections } = build();

    await service.create('user-editor', { title: 'Лимит', description: '' });

    expect(collections.create).toHaveBeenCalledWith(
      expect.objectContaining({ slug: 'limit', title: 'Лимит' }),
    );
  });

  it('занятый сгенерированный адрес получает суффикс -2', async () => {
    const { service, collections } = build({
      collections: { existsBySlug: vi.fn(async (slug: string) => slug === 'limit') },
    });

    await service.create('user-editor', { title: 'Лимит', description: '' });

    expect(collections.create).toHaveBeenCalledWith(expect.objectContaining({ slug: 'limit-2' }));
  });

  it('гонку за сгенерированный адрес переживает повтором', async () => {
    const { service, collections } = build({
      collections: { existsBySlug: vi.fn(async (slug: string) => slug === 'limit') },
    });
    const createMock = vi.mocked(collections.create);
    createMock.mockRejectedValueOnce(
      DomainError.conflict('COLLECTION_SLUG_TAKEN', 'Адрес подборки уже занят'),
    );

    await service.create('user-editor', { title: 'Лимит', description: '' });

    expect(createMock).toHaveBeenCalledTimes(2);
    expect(createMock).toHaveBeenLastCalledWith(expect.objectContaining({ slug: 'limit-2' }));
  });

  it('явный занятый slug не переписывается, а отдаёт 409', async () => {
    const { service, collections } = build({
      collections: {
        create: vi.fn(async () => {
          throw DomainError.conflict('COLLECTION_SLUG_TAKEN', 'Адрес подборки уже занят');
        }),
      },
    });

    await expect(
      service.create('user-editor', { slug: 'limit', title: 'Лимит', description: '' }),
    ).rejects.toMatchObject({ code: 'COLLECTION_SLUG_TAKEN', httpStatus: 409 });
    expect(collections.create).toHaveBeenCalledTimes(1);
  });
});

describe('EditorialService.update', () => {
  it('неизвестная подборка — 404', async () => {
    const { service } = build({ collections: { update: vi.fn(async () => null) } });

    await expect(service.update('nope', { title: 'Новое имя' })).rejects.toMatchObject({
      code: 'COLLECTION_NOT_FOUND',
      httpStatus: 404,
    });
  });
});

describe('EditorialService.replaceItems', () => {
  it('схлопывает дубли и сохраняет порядок', async () => {
    const { service, collections, catalog } = build();

    const view = await service.replaceItems('col-1', ['p2', 'p1', 'p2']);

    expect(collections.replaceItems).toHaveBeenCalledWith('col-1', ['p2', 'p1']);
    expect(catalog.getListItemsByIds).toHaveBeenCalledWith(['p2', 'p1']);
    expect(view.itemIds).toEqual(['p2', 'p1']);
  });

  it('скрытый товар, которого нет в подборке, добавить нельзя — 422', async () => {
    const { service, collections } = build({
      catalog: { getListItemsByIds: vi.fn(async () => [listItem('p1')]) },
    });

    await expect(service.replaceItems('col-1', ['p1', 'ghost'])).rejects.toMatchObject({
      code: 'COLLECTION_PRODUCT_UNAVAILABLE',
      httpStatus: 422,
    });
    expect(collections.replaceItems).not.toHaveBeenCalled();
  });

  it('уже добавленный товар остаётся, даже если стал невидимым', async () => {
    const { service, collections } = build({
      catalog: { getListItemsByIds: vi.fn(async () => [listItem('p1')]) },
    });

    await service.replaceItems('col-1', ['p1', 'p2']);

    expect(collections.replaceItems).toHaveBeenCalledWith('col-1', ['p1', 'p2']);
  });

  it('больше 24 товаров — 422 COLLECTION_ITEMS_LIMIT', async () => {
    const { service, collections } = build();
    const ids = Array.from({ length: 25 }, (_, index) => `p${String(index + 1)}`);

    await expect(service.replaceItems('col-1', ids)).rejects.toMatchObject({
      code: 'COLLECTION_ITEMS_LIMIT',
      httpStatus: 422,
    });
    expect(collections.replaceItems).not.toHaveBeenCalled();
  });

  it('неизвестная подборка — 404', async () => {
    const { service } = build({ collections: { findById: vi.fn(async () => null) } });

    await expect(service.replaceItems('nope', ['p1'])).rejects.toMatchObject({
      code: 'COLLECTION_NOT_FOUND',
      httpStatus: 404,
    });
  });
});

describe('EditorialService.publish и unpublish', () => {
  it('публикует черновик и проставляет publishedAt', async () => {
    const { service, collections } = build({
      collections: {
        findById: vi.fn(async () => collection({ status: 'DRAFT', publishedAt: null })),
      },
    });

    const view = await service.publish('col-1');

    expect(view.status).toBe('PUBLISHED');
    const call = (collections.setStatus as unknown as { mock: { calls: unknown[][] } }).mock
      .calls[0];
    expect(call?.[0]).toBe('col-1');
    expect(call?.[1]).toBe('PUBLISHED');
    expect(call?.[2]).toBeInstanceOf(Date);
  });

  it('снимает с публикации и очищает publishedAt', async () => {
    const { service, collections } = build();

    const view = await service.unpublish('col-1');

    expect(view.status).toBe('DRAFT');
    expect(collections.setStatus).toHaveBeenCalledWith('col-1', 'DRAFT', null);
  });

  it('повторная публикация и снятие черновика — 412', async () => {
    const { service } = build();
    await expect(service.publish('col-1')).rejects.toMatchObject({
      code: 'INVALID_STATUS_TRANSITION',
      httpStatus: 412,
    });

    const draft = build({
      collections: {
        findById: vi.fn(async () => collection({ status: 'DRAFT', publishedAt: null })),
      },
    });
    await expect(draft.service.unpublish('col-1')).rejects.toMatchObject({
      code: 'INVALID_STATUS_TRANSITION',
      httpStatus: 412,
    });
  });

  it('неизвестная подборка — 404', async () => {
    const { service } = build({ collections: { findById: vi.fn(async () => null) } });

    await expect(service.publish('nope')).rejects.toMatchObject({
      code: 'COLLECTION_NOT_FOUND',
      httpStatus: 404,
    });
  });

describe('EditorialService.getProductLabel (этап 4.3, PDP-22; этап 4.5, CAT-08)', () => {
  it('товар в опубликованной подборке получает метку со ссылкой на подборку', async () => {
    const { service, collections } = build();

    await expect(service.getProductLabel('p1')).resolves.toEqual({
      collection: { slug: 'limit', title: 'Лимит' },
      selection: null,
    });
    expect(collections.findPublishedByProduct).toHaveBeenCalledWith('p1');
  });

  it('товара нет в опубликованных подборках — метки нет', async () => {
    const { service } = build({
      collections: { findPublishedByProduct: vi.fn(async () => null) },
    });

    await expect(service.getProductLabel('p1')).resolves.toEqual({
      collection: null,
      selection: null,
    });
  });

  it('скрытый товар метку не получает', async () => {
    const { service } = build({ catalog: { getListItemsByIds: vi.fn(async () => []) } });

    await expect(service.getProductLabel('p1')).resolves.toEqual({
      collection: null,
      selection: null,
    });
  });

  it('активная метка «Выбор редакции» отдаёт срок и подборку, куда ведёт', async () => {
    const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
    const { service } = build({
      collections: { findPublishedByProduct: vi.fn(async () => null) },
      selections: {
        findActiveByTarget: vi.fn(async () => ({
          id: 'sel-1',
          targetType: 'PRODUCT' as const,
          targetId: 'p1',
          collectionId: 'col-1',
          status: 'ACTIVE' as const,
          expiresAt,
          createdByUserId: 'user-editor',
          revokedAt: null,
          createdAt: NOW,
          updatedAt: NOW,
        })),
      },
    });

    await expect(service.getProductLabel('p1')).resolves.toEqual({
      collection: null,
      selection: { expiresAt, collection: { slug: 'limit', title: 'Лимит' } },
    });
  });

  it('истёкшая метка не показывается, даже если воркер ещё не снял её', async () => {
    const { service } = build({
      collections: { findPublishedByProduct: vi.fn(async () => null) },
      selections: {
        findActiveByTarget: vi.fn(async () => ({
          id: 'sel-1',
          targetType: 'PRODUCT' as const,
          targetId: 'p1',
          collectionId: null,
          status: 'ACTIVE' as const,
          expiresAt: new Date('2025-12-01T00:00:00.000Z'),
          createdByUserId: 'user-editor',
          revokedAt: null,
          createdAt: NOW,
          updatedAt: NOW,
        })),
      },
    });

    await expect(service.getProductLabel('p1')).resolves.toEqual({
      collection: null,
      selection: null,
    });
  });
});

});
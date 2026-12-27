import { describe, expect, it, vi } from 'vitest';
import { DomainError } from '../../../shared/kernel/errors/domain-error.js';
import type { CatalogService, ProductListItem } from '../../catalog/index.js';
import type { OrderService } from '../../orders/index.js';
import type { Shop, ShopsService } from '../../shops/index.js';
import type { UsersService } from '../../users/index.js';
import { encodeModerationCursor } from '../domain/moderation-cursor.js';
import { toAuthorName, type ReviewRecord } from '../domain/review.entity.js';
import type { ReviewRepository } from '../domain/review.repository.js';
import { ReviewService } from './review.service.js';

const NOW = new Date('2026-01-01T00:00:00.000Z');

function review(overrides: Partial<ReviewRecord> = {}): ReviewRecord {
  return {
    id: 'r1',
    productId: 'p1',
    shopId: 'shop-1',
    authorUserId: 'user-1',
    orderId: 'order-1',
    authorName: 'A.',
    rating: 5,
    text: 'Отличная вещь',
    status: 'VISIBLE',
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

interface Stubs {
  reviews?: Partial<ReviewRepository>;
  catalog?: Partial<CatalogService>;
  orders?: Partial<OrderService>;
  users?: Partial<UsersService>;
  shops?: Partial<ShopsService>;
}

function build(stubs: Stubs = {}) {
  const reviews = {
    listVisibleWithReplies: vi.fn(async () => [{ review: review(), reply: null }]),
    listByAuthor: vi.fn(async () => [] as ReviewRecord[]),
    listForModeration: vi.fn(async () => ({ rows: [], nextCursor: null })),
    findByAuthorAndProduct: vi.fn(async () => null),
    findById: vi.fn(async () => review()),
    upsert: vi.fn(async (data: Parameters<ReviewRepository['upsert']>[0]) =>
      review({ ...data, status: 'VISIBLE' }),
    ),
    setStatus: vi.fn(async (_id: string, status: 'VISIBLE' | 'HIDDEN') =>
      review({ status }),
    ),
    listByShop: vi.fn(async () => ({ rows: [], nextCursor: null })),
    findReplyByReview: vi.fn(async () => null),
    upsertReply: vi.fn(async (data: Parameters<ReviewRepository['upsertReply']>[0]) => ({
      id: 'rep1',
      ...data,
      createdAt: NOW,
      updatedAt: NOW,
    })),
    ...stubs.reviews,
  };
  const catalog = {
    getListItemsByIds: vi.fn(async (ids: readonly string[]) =>
      ids.map((id) => ({ id, title: `Товар ${id}` })),
    ),
    ...stubs.catalog,
  };
  const orders = {
    findCompletedPurchase: vi.fn(async () => ({ orderId: 'order-1', shopId: 'shop-1' })),
    ...stubs.orders,
  };
  const users = {
    getProfile: vi.fn(async () => ({ displayName: 'anna.petrova' })),
    ...stubs.users,
  };
  const shops = {
    getShopsByIds: vi.fn(async (ids: readonly string[]) =>
      ids.map((id) => ({ id, name: `Бренд ${id}` })),
    ),
    getMyShop: vi.fn(async () => ({ id: 'shop-1', name: 'Бренд', slug: 'brand' })),
    ...stubs.shops,
  };

  const service = new ReviewService(
    reviews as unknown as ReviewRepository,
    catalog as unknown as CatalogService,
    orders as unknown as OrderService,
    users as unknown as UsersService,
    shops as unknown as ShopsService,
  );
  return { service, reviews, catalog, orders, users, shops };
}

describe('toAuthorName', () => {
  it('берёт первую букву имени заглавной и ставит точку', () => {
    expect(toAuthorName('anna.petrova')).toBe('A.');
    expect(toAuthorName('борис')).toBe('Б.');
    expect(toAuthorName(null)).toBe('П.');
    expect(toAuthorName('   ')).toBe('П.');
  });
});

describe('ReviewService.list', () => {
  it('считает среднюю оценку по видимым отзывам и отдаёт их без служебных полей', async () => {
    const { service, catalog } = build({
      reviews: {
        listVisibleWithReplies: vi.fn(async () => [
          { review: review({ id: 'r1', rating: 5 }), reply: null },
          { review: review({ id: 'r2', rating: 4 }), reply: null },
          { review: review({ id: 'r3', rating: 4 }), reply: null },
        ]),
      },
    });

    const list = await service.list('p1');

    expect(catalog.getListItemsByIds).toHaveBeenCalledWith(['p1']);
    expect(list.count).toBe(3);
    expect(list.average).toBe(4.3);
    expect(list.items[0]).toEqual({
      id: 'r1',
      authorName: 'A.',
      rating: 5,
      text: 'Отличная вещь',
      sellerReply: null,
      createdAt: NOW,
      updatedAt: NOW,
    });
    expect(list.items[0]).not.toHaveProperty('authorUserId');
    expect(list.items[0]).not.toHaveProperty('orderId');
  });

  it('без отзывов отдаёт пустой список и `average: null`', async () => {
    const { service } = build({ reviews: { listVisibleWithReplies: vi.fn(async () => []) } });

    expect(await service.list('p1')).toEqual({ items: [], count: 0, average: null });
  });

  it('скрытый или несуществующий товар — 404 без чтения отзывов', async () => {
    const { service, reviews } = build({
      catalog: { getListItemsByIds: vi.fn(async () => []) },
    });

    await expect(service.list('p-hidden')).rejects.toMatchObject({
      code: 'PRODUCT_NOT_FOUND',
      httpStatus: 404,
    });
    expect(reviews.listVisibleWithReplies).not.toHaveBeenCalled();
  });

  it('ответ бренда приходит вместе с видимым отзывом (этап 8)', async () => {
    const reply = {
      id: 'rep1',
      reviewId: 'r1',
      shopId: 'shop-1',
      authorUserId: 'owner-1',
      text: 'Спасибо за отзыв!',
      createdAt: NOW,
      updatedAt: NOW,
    };
    const { service } = build({
      reviews: {
        listVisibleWithReplies: vi.fn(async () => [{ review: review(), reply }]),
      },
    });

    const list = await service.list('p1');

    expect(list.items[0]?.sellerReply).toEqual({
      text: 'Спасибо за отзыв!',
      createdAt: NOW,
      updatedAt: NOW,
    });
  });
});

describe('ReviewService.eligibility', () => {
  it('гость получает `canReview: false` без запросов к заказам и отзывам', async () => {
    const { service, orders, reviews } = build();

    expect(await service.eligibility(undefined, 'p1')).toEqual({
      canReview: false,
      review: null,
    });
    expect(orders.findCompletedPurchase).not.toHaveBeenCalled();
    expect(reviews.findByAuthorAndProduct).not.toHaveBeenCalled();
  });

  it('без полученного заказа отзыв недоступен, но свой скрытый отзыв виден', async () => {
    const { service } = build({
      orders: { findCompletedPurchase: vi.fn(async () => null) },
      reviews: {
        findByAuthorAndProduct: vi.fn(async () => review({ status: 'HIDDEN' })),
      },
    });

    const result = await service.eligibility('user-1', 'p1');

    expect(result.canReview).toBe(false);
    expect(result.review).toMatchObject({ id: 'r1', status: 'HIDDEN' });
  });

  it('после получения заказа отзыв доступен', async () => {
    const { service, orders } = build();

    const result = await service.eligibility('user-1', 'p1');

    expect(orders.findCompletedPurchase).toHaveBeenCalledWith('user-1', 'p1');
    expect(result).toEqual({ canReview: true, review: null });
  });

  it('скрытый товар — 404', async () => {
    const { service } = build({ catalog: { getListItemsByIds: vi.fn(async () => []) } });

    await expect(service.eligibility('user-1', 'p-hidden')).rejects.toMatchObject({
      code: 'PRODUCT_NOT_FOUND',
      httpStatus: 404,
    });
  });
});

describe('ReviewService.upsert', () => {
  it('без полученного заказа — 403 PURCHASE_REQUIRED', async () => {
    const { service, reviews, users } = build({
      orders: { findCompletedPurchase: vi.fn(async () => null) },
    });

    await expect(
      service.upsert('user-1', 'p1', { rating: 5, text: 'Отлично' }),
    ).rejects.toMatchObject({ code: 'PURCHASE_REQUIRED', httpStatus: 403 });
    expect(users.getProfile).not.toHaveBeenCalled();
    expect(reviews.upsert).not.toHaveBeenCalled();
  });

  it('сохраняет снимок имени, заказ и бренд, пустой текст превращает в null', async () => {
    const { service, reviews, users } = build();

    const saved = await service.upsert('user-1', 'p1', { rating: 4, text: '   ' });

    expect(users.getProfile).toHaveBeenCalledWith('user-1');
    expect(reviews.upsert).toHaveBeenCalledWith({
      productId: 'p1',
      shopId: 'shop-1',
      authorUserId: 'user-1',
      orderId: 'order-1',
      authorName: 'A.',
      rating: 4,
      text: null,
    });
    expect(saved).toMatchObject({ rating: 4, text: null, status: 'VISIBLE' });
  });

  it('правка скрытого отзыва сохраняет статус HIDDEN', async () => {
    const { service } = build({
      reviews: {
        upsert: vi.fn(async () =>
          review({ status: 'HIDDEN', rating: 3, text: 'Исправленный текст' }),
        ),
      },
    });

    const saved = await service.upsert('user-1', 'p1', { rating: 3, text: ' Исправленный текст ' });

    expect(saved).toMatchObject({ status: 'HIDDEN', text: 'Исправленный текст' });
  });
});

describe('ReviewService.hide и restore', () => {
  it('скрытие пишет причину и статус HIDDEN', async () => {
    const { service, reviews } = build();

    const hidden = await service.hide('mod-1', 'r1', {
      internalReason: '  оскорбления  ',
      publicMessage: '  ',
    });

    expect(reviews.setStatus).toHaveBeenCalledWith('r1', 'HIDDEN', {
      action: 'HIDE',
      actorUserId: 'mod-1',
      internalReason: 'оскорбления',
      publicMessage: null,
    });
    expect(hidden.status).toBe('HIDDEN');
  });

  it('возврат переводит отзыв в VISIBLE и тоже требует причину', async () => {
    const { service, reviews } = build({
      reviews: {
        findById: vi.fn(async () => review({ status: 'HIDDEN' })),
        setStatus: vi.fn(async (_id: string, status: 'VISIBLE' | 'HIDDEN') =>
          review({ status }),
        ),
      },
    });

    const restored = await service.restore('mod-1', 'r1', { internalReason: 'проверено' });

    expect(reviews.setStatus).toHaveBeenCalledWith('r1', 'VISIBLE', {
      action: 'RESTORE',
      actorUserId: 'mod-1',
      internalReason: 'проверено',
      publicMessage: null,
    });
    expect(restored.status).toBe('VISIBLE');
  });

  it('без причины — 422 MODERATION_REASON_REQUIRED, статус не меняется', async () => {
    const { service, reviews } = build();

    await expect(service.hide('mod-1', 'r1', {})).rejects.toMatchObject({
      code: 'MODERATION_REASON_REQUIRED',
      httpStatus: 422,
    });
    expect(reviews.setStatus).not.toHaveBeenCalled();
  });

  it('неизвестный отзыв — 404 REVIEW_NOT_FOUND', async () => {
    const { service } = build({ reviews: { findById: vi.fn(async () => null) } });

    await expect(
      service.hide('mod-1', 'missing', { internalReason: 'спам' }),
    ).rejects.toMatchObject({ code: 'REVIEW_NOT_FOUND', httpStatus: 404 });
  });
});

describe('ReviewService.listForModeration', () => {
  it('отдаёт названия товара и бренда из портов, последнее событие и курсор страницы', async () => {
    const page = {
      rows: [
        {
          review: review({ id: 'r1', status: 'HIDDEN' }),
          lastEvent: {
            id: 'e1',
            reviewId: 'r1',
            action: 'HIDE' as const,
            internalReason: 'спам',
            publicMessage: 'Нарушение правил',
            actorUserId: 'mod-1',
            createdAt: NOW,
          },
        },
      ],
      nextCursor: 'cursor-1',
    };
    const { service, reviews, catalog, shops } = build({
      reviews: { listForModeration: vi.fn(async () => page) },
    });

    const list = await service.listForModeration({ status: 'HIDDEN', limit: 20 });

    expect(reviews.listForModeration).toHaveBeenCalledWith({ status: 'HIDDEN', limit: 20 });
    expect(catalog.getListItemsByIds).toHaveBeenCalledWith(['p1']);
    expect(shops.getShopsByIds).toHaveBeenCalledWith(['shop-1']);
    expect(list).toEqual({
      items: [
        {
          id: 'r1',
          productId: 'p1',
          productTitle: 'Товар p1',
          shopId: 'shop-1',
          shopName: 'Бренд shop-1',
          authorName: 'A.',
          rating: 5,
          text: 'Отличная вещь',
          status: 'HIDDEN',
          createdAt: NOW,
          updatedAt: NOW,
          lastEvent: {
            action: 'HIDE',
            internalReason: 'спам',
            publicMessage: 'Нарушение правил',
            actorUserId: 'mod-1',
            createdAt: NOW,
          },
        },
      ],
      nextCursor: 'cursor-1',
    });
  });

  it('скрытый товар и неизвестный бренд дают null в названиях', async () => {
    const { service } = build({
      reviews: {
        listForModeration: vi.fn(async () => ({
          rows: [{ review: review({ status: 'HIDDEN' }), lastEvent: null }],
          nextCursor: null,
        })),
      },
      catalog: { getListItemsByIds: vi.fn(async () => []) },
      shops: { getShopsByIds: vi.fn(async () => []) },
    });

    const list = await service.listForModeration({ status: 'HIDDEN', limit: 20 });

    expect(list.items[0]).toMatchObject({
      productTitle: null,
      shopName: null,
      lastEvent: null,
    });
  });

  it('валидный курсор декодируется и уходит в репозиторий', async () => {
    const { service, reviews } = build();
    const cursor = encodeModerationCursor({ updatedAt: NOW, id: 'review-12345678' });

    await service.listForModeration({ status: 'VISIBLE', cursor, limit: 5 });

    expect(reviews.listForModeration).toHaveBeenCalledWith({
      status: 'VISIBLE',
      cursor: { updatedAt: NOW, id: 'review-12345678' },
      limit: 5,
    });
  });

  it('некорректный курсор — 422 INVALID_CURSOR без запроса к репозиторию', async () => {
    const { service, reviews } = build();

    await expect(
      service.listForModeration({ status: 'HIDDEN', cursor: 'not-a-cursor', limit: 20 }),
    ).rejects.toMatchObject({ code: 'INVALID_CURSOR', httpStatus: 422 });
    expect(reviews.listForModeration).not.toHaveBeenCalled();
  });

  it('пустая страница не ходит в порты названий', async () => {
    const { service, catalog, shops } = build();

    expect(await service.listForModeration({ status: 'HIDDEN', limit: 20 })).toEqual({
      items: [],
      nextCursor: null,
    });
    expect(catalog.getListItemsByIds).not.toHaveBeenCalled();
    expect(shops.getShopsByIds).not.toHaveBeenCalled();
  });
});

describe('ReviewService.listMine', () => {
  it('отдаёт свои отзывы со статусом и названиями товара и бренда из портов', async () => {
    const { service, reviews, catalog, shops } = build({
      reviews: {
        listByAuthor: vi.fn(async () => [
          review({ id: 'r1', status: 'VISIBLE' }),
          review({ id: 'r2', productId: 'p2', shopId: 'shop-2', status: 'HIDDEN' }),
        ]),
      },
      catalog: {
        getListItemsByIds: vi.fn(async (ids: readonly string[]) =>
          ids.map(
            (id) => ({ id, title: `Товар ${id}`, slug: `tovar-${id}` }) as ProductListItem,
          ),
        ),
      },
      shops: {
        getShopsByIds: vi.fn(async (ids: readonly string[]) =>
          ids.map((id) => ({ id, name: `Бренд ${id}`, slug: `brend-${id}` }) as Shop),
        ),
      },
    });

    const list = await service.listMine('user-1');

    expect(reviews.listByAuthor).toHaveBeenCalledWith('user-1', 100);
    expect(catalog.getListItemsByIds).toHaveBeenCalledWith(['p1', 'p2']);
    expect(shops.getShopsByIds).toHaveBeenCalledWith(['shop-1', 'shop-2']);
    expect(list).toEqual([
      {
        id: 'r1',
        productId: 'p1',
        productTitle: 'Товар p1',
        productSlug: 'tovar-p1',
        shopId: 'shop-1',
        shopName: 'Бренд shop-1',
        shopSlug: 'brend-shop-1',
        rating: 5,
        text: 'Отличная вещь',
        status: 'VISIBLE',
        createdAt: NOW,
        updatedAt: NOW,
      },
      expect.objectContaining({
        id: 'r2',
        productId: 'p2',
        productTitle: 'Товар p2',
        status: 'HIDDEN',
      }),
    ]);
    expect(list[0]).not.toHaveProperty('authorUserId');
    expect(list[0]).not.toHaveProperty('orderId');
  });

  it('скрытый товар и неизвестный бренд дают null в названиях и адресах', async () => {
    const { service } = build({
      reviews: { listByAuthor: vi.fn(async () => [review({ status: 'HIDDEN' })]) },
      catalog: { getListItemsByIds: vi.fn(async () => []) },
      shops: { getShopsByIds: vi.fn(async () => []) },
    });

    const list = await service.listMine('user-1');

    expect(list[0]).toMatchObject({
      productTitle: null,
      productSlug: null,
      shopName: null,
      shopSlug: null,
      status: 'HIDDEN',
    });
  });

  it('без отзывов не ходит в порты названий', async () => {
    const { service, catalog, shops } = build();

    expect(await service.listMine('user-1')).toEqual([]);
    expect(catalog.getListItemsByIds).not.toHaveBeenCalled();
    expect(shops.getShopsByIds).not.toHaveBeenCalled();
  });
});

describe('ReviewService.reply', () => {
  it('создаёт ответ от имени владельца мастерской', async () => {
    const { service, reviews } = build();

    const reply = await service.reply('owner-1', 'r1', { text: '  Спасибо за отзыв!  ' });

    expect(reviews.upsertReply).toHaveBeenCalledWith({
      reviewId: 'r1',
      shopId: 'shop-1',
      authorUserId: 'owner-1',
      text: 'Спасибо за отзыв!',
    });
    expect(reply).toEqual({ text: 'Спасибо за отзыв!', createdAt: NOW, updatedAt: NOW });
  });

  it('чужой отзыв — 404 REVIEW_NOT_FOUND без записи', async () => {
    const { service, reviews } = build({ reviews: { findById: vi.fn(async () => null) } });

    await expect(service.reply('owner-1', 'alien', { text: 'Ответ' })).rejects.toMatchObject({
      code: 'REVIEW_NOT_FOUND',
      httpStatus: 404,
    });
    expect(reviews.upsertReply).not.toHaveBeenCalled();
  });

  it('без мастерской — 404 SHOP_NOT_FOUND', async () => {
    const { service } = build({
      shops: {
        getMyShop: vi.fn(async () => {
          throw DomainError.notFound('SHOP_NOT_FOUND', 'Бренд не создан');
        }),
      },
    });

    await expect(service.reply('owner-1', 'r1', { text: 'Ответ' })).rejects.toMatchObject({
      code: 'SHOP_NOT_FOUND',
      httpStatus: 404,
    });
  });

  it('отвечать можно и на скрытый модератором отзыв', async () => {
    const { service, reviews } = build({
      reviews: { findById: vi.fn(async () => review({ status: 'HIDDEN' })) },
    });

    await service.reply('owner-1', 'r1', { text: 'Верните, пожалуйста' });

    expect(reviews.upsertReply).toHaveBeenCalledTimes(1);
  });
});

describe('ReviewService.listForSeller', () => {
  it('отдаёт отзывы бренда с ответом и названием товара', async () => {
    const { service, reviews, catalog } = build({
      reviews: {
        listByShop: vi.fn(async () => ({
          rows: [
            {
              review: review({ id: 'r1', status: 'VISIBLE' }),
              reply: {
                id: 'rep1',
                reviewId: 'r1',
                shopId: 'shop-1',
                authorUserId: 'owner-1',
                text: 'Спасибо!',
                createdAt: NOW,
                updatedAt: NOW,
              },
            },
            { review: review({ id: 'r2', rating: 3, status: 'HIDDEN' }), reply: null },
          ],
          nextCursor: 'cursor-2',
        })),
      },
    });

    const page = await service.listForSeller('owner-1', { limit: 20 });

    expect(reviews.listByShop).toHaveBeenCalledWith({ shopId: 'shop-1', limit: 20 });
    expect(catalog.getListItemsByIds).toHaveBeenCalledWith(['p1']);
    expect(page.items).toHaveLength(2);
    expect(page.items[0]).toMatchObject({
      id: 'r1',
      productTitle: 'Товар p1',
      status: 'VISIBLE',
      reply: { text: 'Спасибо!', createdAt: NOW, updatedAt: NOW },
    });
    expect(page.items[1]).toMatchObject({ id: 'r2', status: 'HIDDEN', reply: null });
    expect(page.nextCursor).toBe('cursor-2');
  });

  it('мусорный курсор — 422 INVALID_CURSOR без чтения отзывов', async () => {
    const { service, reviews } = build();

    await expect(
      service.listForSeller('owner-1', { cursor: 'not-a-cursor', limit: 20 }),
    ).rejects.toMatchObject({ code: 'INVALID_CURSOR', httpStatus: 422 });
    expect(reviews.listByShop).not.toHaveBeenCalled();
  });

  it('пустая страница не ходит в catalog', async () => {
    const { service, catalog } = build();

    expect(await service.listForSeller('owner-1', { limit: 20 })).toEqual({
      items: [],
      nextCursor: null,
    });
    expect(catalog.getListItemsByIds).not.toHaveBeenCalled();
  });
});


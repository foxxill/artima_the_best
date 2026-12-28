import { describe, expect, it, vi } from 'vitest';
import { isDomainError } from '../../../shared/kernel/errors/domain-error.js';
import type { MediaService } from '../../media/index.js';
import type { Shop } from '../domain/shop.entity.js';
import type { ShopRepository } from '../domain/shop.repository.js';
import type {
  ShopBlock,
  ShopBlockInput,
  ShopBlockRevision,
  ShopRevisionPayload,
} from '../domain/space.js';
import type { ShopSpaceRepository } from '../domain/space.repository.js';
import type { BrandPublicService } from './brand-public.service.js';
import type { SaveSpaceBody } from './dto/space.dto.js';
import type { ShopsService } from './shops.service.js';
import { SpaceService } from './space.service.js';

function makeShop(overrides: Partial<Shop> = {}): Shop {
  const now = new Date('2026-06-01T00:00:00.000Z');
  return {
    id: 'shop-1',
    ownerUserId: 'owner-1',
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

function makeBlock(overrides: Partial<ShopBlock> = {}): ShopBlock {
  const now = new Date('2026-06-01T00:00:00.000Z');
  return {
    id: 'block-1',
    shopId: 'shop-1',
    type: 'STORY',
    position: 0,
    title: null,
    body: 'История мастерской',
    mediaIds: [],
    content: null,
    isPublished: true,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function makeRevision(overrides: Partial<ShopBlockRevision> = {}): ShopBlockRevision {
  const now = new Date('2026-06-01T00:00:00.000Z');
  return {
    id: 'rev-1',
    shopId: 'shop-1',
    blockId: null,
    kind: 'NAME',
    payload: { name: 'Новое имя' },
    status: 'PENDING',
    reason: null,
    reviewedByUserId: null,
    reviewedAt: null,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

interface Stubs {
  readonly service: SpaceService;
  readonly shops: { update: ReturnType<typeof vi.fn> };
  readonly space: {
    listBlocks: ReturnType<typeof vi.fn>;
    listPublishedBlocks: ReturnType<typeof vi.fn>;
    replaceBlocks: ReturnType<typeof vi.fn>;
    publishBlocks: ReturnType<typeof vi.fn>;
    listBlockMediaIds: ReturnType<typeof vi.fn>;
    listRevisions: ReturnType<typeof vi.fn>;
    findRevision: ReturnType<typeof vi.fn>;
    upsertPendingRevision: ReturnType<typeof vi.fn>;
    decideRevision: ReturnType<typeof vi.fn>;
  };
  readonly media: {
    assertAttachable: ReturnType<typeof vi.fn>;
    getPublicUrls: ReturnType<typeof vi.fn>;
    syncShopMedia: ReturnType<typeof vi.fn>;
  };
}

function makeService(shop: Shop = makeShop()): Stubs {
  const shops = {
    update: vi.fn(async () => shop),
    findByIds: vi.fn(async () => [shop]),
  };
  const space = {
    listBlocks: vi.fn(async () => [makeBlock()]),
    listPublishedBlocks: vi.fn(async () => [makeBlock()]),
    replaceBlocks: vi.fn(async (_shopId: string, blocks: readonly ShopBlockInput[]) =>
      blocks.map((block, index) => makeBlock({ ...block, id: `block-${index}`, position: index })),
    ),
    publishBlocks: vi.fn(async () => [makeBlock()]),
    listBlockMediaIds: vi.fn(async () => []),
    listRevisions: vi.fn(async () => [] as ShopBlockRevision[]),
    findRevision: vi.fn(async () => makeRevision()),
    upsertPendingRevision: vi.fn(async (input: { kind: string; payload: ShopRevisionPayload }) =>
      makeRevision({ kind: input.kind as ShopBlockRevision['kind'], payload: input.payload }),
    ),
    decideRevision: vi.fn(async (_id: string, input: { status: string }) =>
      makeRevision({ status: input.status as ShopBlockRevision['status'] }),
    ),
  };
  const media = {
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
  };
  const shopsService = {
    getMyShop: vi.fn(async () => shop),
    getShopBySlug: vi.fn(async () => shop),
  } as unknown as ShopsService;
  const brandPublic = {
    getBrandPublicInfo: vi.fn(async () => ({ verified: true, country: 'RU', seller: null })),
  } as unknown as BrandPublicService;

  const service = new SpaceService(
    shopsService,
    shops as unknown as ShopRepository,
    space as unknown as ShopSpaceRepository,
    brandPublic,
    media as unknown as MediaService,
  );
  return { service, shops, space, media };
}

const storyBlock = (
  overrides: Partial<SaveSpaceBody['blocks'][number]> = {},
): SaveSpaceBody['blocks'][number] => ({
  type: 'STORY',
  title: null,
  body: 'История мастерской',
  mediaIds: [],
  content: null,
  ...overrides,
});

describe('SpaceService: сохранение и модерация (STF-10)', () => {
  it('название и лого уходят на модерацию, публичные поля бренда не меняются', async () => {
    const { service, shops, space } = makeService();
    const view = await service.saveSpace('owner-1', {
      blocks: [storyBlock(), storyBlock({ type: 'LOGO', body: null })],
      name: 'Новое имя',
      logoMediaId: 'media-logo',
    });

    expect(shops.update).not.toHaveBeenCalled();
    expect(space.upsertPendingRevision).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'NAME', payload: { name: 'Новое имя' } }),
    );
    expect(space.upsertPendingRevision).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'LOGO',
        blockId: 'block-1',
        payload: { logoMediaId: 'media-logo' },
      }),
    );
    expect(view.shop.name).toBe('Мастерская Анны');
  });

  it('блоки без существенных полей сохраняются сразу, правок не создаётся', async () => {
    const { service, space } = makeService();
    await service.saveSpace('owner-1', { blocks: [storyBlock({ body: 'Новая история' })] });

    expect(space.replaceBlocks).toHaveBeenCalledTimes(1);
    expect(space.upsertPendingRevision).not.toHaveBeenCalled();
  });

  it('призыв покупать вне ARTIMA — 422 EXTERNAL_PURCHASE_CALL до записи', async () => {
    const { service, space } = makeService();
    await expect(
      service.saveSpace('owner-1', {
        blocks: [storyBlock({ body: 'Купить на сайте бренда дешевле' })],
      }),
    ).rejects.toSatisfy(
      (error: unknown) => isDomainError(error) && error.code === 'EXTERNAL_PURCHASE_CALL',
    );
    expect(space.replaceBlocks).not.toHaveBeenCalled();
  });

  it('низкий контраст обложки: 422 без согласия, сохранение с acceptContrastWarning', async () => {
    const { service, space } = makeService();
    const cover = storyBlock({
      type: 'COVER',
      body: null,
      content: { textColor: '#cccccc', overlayColor: '#ffffff' },
    });

    await expect(service.saveSpace('owner-1', { blocks: [cover] })).rejects.toSatisfy(
      (error: unknown) => isDomainError(error) && error.code === 'CONTRAST_TOO_LOW',
    );
    expect(space.replaceBlocks).not.toHaveBeenCalled();

    await service.saveSpace('owner-1', { blocks: [cover], acceptContrastWarning: true });
    expect(space.replaceBlocks).toHaveBeenCalledTimes(1);
  });

  it('публикация блоков включает черновики', async () => {
    const { service, space } = makeService();
    await service.publishSpace('owner-1');
    expect(space.publishBlocks).toHaveBeenCalledWith('shop-1');
  });
});

describe('SpaceService: публичные страницы', () => {
  it('витрина отдаёт опубликованные блоки с адресами медиа', async () => {
    const { service, space } = makeService();
    space.listPublishedBlocks.mockResolvedValue([
      makeBlock({ type: 'WORKSHOP', mediaIds: ['m1'], content: { alts: ['Мастерская'] } }),
    ]);

    const data = await service.getPublicSpace('anna-shop');
    expect(data.blocks).toEqual([
      expect.objectContaining({
        type: 'WORKSHOP',
        media: [
          expect.objectContaining({
            id: 'm1',
            url: 'https://cdn.example.com/m1/full.webp',
          }),
        ],
      }),
    ]);
    expect(data.brand.verified).toBe(true);
  });

  it('«О бренде» отбрасывает обложку и лого', async () => {
    const { service, space } = makeService();
    space.listPublishedBlocks.mockResolvedValue([
      makeBlock({ id: 'b1', type: 'COVER' }),
      makeBlock({ id: 'b2', type: 'LOGO' }),
      makeBlock({ id: 'b3', type: 'PROCESS' }),
    ]);

    const data = await service.getPublicAbout('anna-shop');
    expect(data.blocks.map((block) => block.type)).toEqual(['PROCESS']);
  });

  it('условия бренда отдают доставку, возврат и юрлицо продавца', async () => {
    const { service } = makeService(
      makeShop({ shippingPriceMinor: 30_000, returnPolicy: 'Возврат 14 дней' }),
    );
    const data = await service.getPublicTerms('anna-shop');
    expect(data.terms).toMatchObject({
      shippingPriceMinor: 30_000,
      returnPolicy: 'Возврат 14 дней',
      legal: null,
    });
  });
});

describe('SpaceService: решения по правкам', () => {
  it('одобрение названия применяет его к бренду', async () => {
    const { service, shops, space } = makeService();
    const decided = await service.decideRevision('admin-1', 'shop-1', 'rev-1', {
      decision: 'APPROVE',
    });
    expect(shops.update).toHaveBeenCalledWith('shop-1', { name: 'Новое имя' });
    expect(decided.status).toBe('APPROVED');
    expect(space.decideRevision).toHaveBeenCalledWith(
      'rev-1',
      expect.objectContaining({ status: 'APPROVED', reviewedByUserId: 'admin-1' }),
    );
  });

  it('отклонение без причины — 422 MODERATION_REASON_REQUIRED', async () => {
    const { service, space } = makeService();
    await expect(
      service.decideRevision('admin-1', 'shop-1', 'rev-1', { decision: 'REJECT' }),
    ).rejects.toSatisfy(
      (error: unknown) => isDomainError(error) && error.code === 'MODERATION_REASON_REQUIRED',
    );
    expect(space.decideRevision).not.toHaveBeenCalled();
  });

  it('свой бренд модерировать нельзя — 403 OWN_SHOP_MODERATION', async () => {
    const { service } = makeService(makeShop({ ownerUserId: 'admin-1' }));
    await expect(
      service.decideRevision('admin-1', 'shop-1', 'rev-1', { decision: 'APPROVE' }),
    ).rejects.toSatisfy(
      (error: unknown) => isDomainError(error) && error.code === 'OWN_SHOP_MODERATION',
    );
  });
});

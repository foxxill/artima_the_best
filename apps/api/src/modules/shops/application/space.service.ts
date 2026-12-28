import { Injectable, Logger } from '@nestjs/common';
import { DomainError } from '../../../shared/kernel/errors/domain-error.js';
import { MediaService, type MediaPublicUrls } from '../../media/index.js';
import type { RevisionDecisionBody, SaveSpaceBody } from './dto/space.dto.js';
import {
  BrandPublicService,
  type BrandPublicInfo,
  type SellerLegalInfo,
} from './brand-public.service.js';
import { ShopsService } from './shops.service.js';
import type { Shop } from '../domain/shop.entity.js';
import { ShopRepository } from '../domain/shop.repository.js';
import {
  ABOUT_BLOCK_TYPES,
  assertCoverContrast,
  assertNoExternalPurchaseCalls,
  normalizeBlocks,
  spaceWarnings,
  type ShopBlock,
  type ShopBlockInput,
  type ShopBlockRevision,
  type ShopBlockView,
  type SpaceWarning,
} from '../domain/space.js';
import { ShopSpaceRepository } from '../domain/space.repository.js';

/** Состояние редактора Brand Space (`GET/PUT /api/studio/space`). */
export interface SpaceEditorView {
  readonly shop: Shop;
  readonly blocks: readonly ShopBlockView[];
  readonly revisions: readonly ShopBlockRevision[];
  readonly warnings: readonly SpaceWarning[];
}

/** Превью Brand Space (`GET /api/studio/space/preview`): все блоки, включая черновики. */
export interface SpacePreviewView {
  readonly shop: Shop;
  readonly blocks: readonly ShopBlockView[];
  readonly brand: BrandPublicInfo;
  readonly warnings: readonly SpaceWarning[];
}

/** Публичная витрина бренда: `shops` отдаёт данные, контроллер добавляет `PublicShop`. */
export interface BrandSpaceData {
  readonly shop: Shop;
  readonly blocks: readonly ShopBlockView[];
  readonly brand: BrandPublicInfo;
}

/** Условия бренда (`PUB-11`, `BRD-06`): доставка, возврат, производство, юрлицо. */
export interface BrandTerms {
  readonly shippingPriceMinor: number;
  readonly pickupAvailable: boolean;
  readonly returnPolicy: string | null;
  readonly productionTerms: string | null;
  readonly productionInfo: string | null;
  readonly legal: SellerLegalInfo | null;
}

export interface BrandTermsData {
  readonly shop: Shop;
  readonly brand: BrandPublicInfo;
  readonly terms: BrandTerms;
}

/**
 * Brand Space и редактор блоков (этап 4.4, `STU-04/05`, `STF-07/08/10`, `PUB-08…PUB-12`).
 * Блоки публикуются сразу с пост-модерацией; существенные изменения (название, лого)
 * уходят на модерацию правкой `ShopBlockRevision` и до одобрения публичные поля не
 * меняют. Контраст обложки — предупреждение (`422 CONTRAST_TOO_LOW` без согласия).
 */
@Injectable()
export class SpaceService {
  private readonly logger = new Logger(SpaceService.name);

  constructor(
    private readonly shopsService: ShopsService,
    private readonly shops: ShopRepository,
    private readonly space: ShopSpaceRepository,
    private readonly brandPublic: BrandPublicService,
    private readonly media: MediaService,
  ) {}

  /** `GET /api/studio/space`: блоки, правки и предупреждения доступности. */
  async getEditorState(actorUserId: string): Promise<SpaceEditorView> {
    const shop = await this.shopsService.getMyShop(actorUserId);
    return this.buildEditorView(shop);
  }

  /**
   * `PUT /api/studio/space`: сохраняет блоки (порядок — порядок массива) и
   * отправляет существенные изменения на модерацию. Новый блок — черновик,
   * правка опубликованного блока видна сразу (пост-модерация).
   */
  async saveSpace(actorUserId: string, body: SaveSpaceBody): Promise<SpaceEditorView> {
    const shop = await this.shopsService.getMyShop(actorUserId);
    const blocks = normalizeBlocks(body.blocks.map(toBlockInput));
    assertNoExternalPurchaseCalls(blocks);
    assertCoverContrast(blocks, body.acceptContrastWarning === true);

    const blockMediaIds = [...new Set(blocks.flatMap((block) => block.mediaIds))];
    if (blockMediaIds.length > 0) {
      await this.media.assertAttachable(actorUserId, blockMediaIds);
    }

    const saved = await this.space.replaceBlocks(shop.id, blocks);

    if (body.name !== undefined && body.name !== shop.name) {
      await this.space.upsertPendingRevision({
        shopId: shop.id,
        blockId: null,
        kind: 'NAME',
        payload: { name: body.name },
      });
    }
    if (body.logoMediaId !== undefined && body.logoMediaId !== shop.logoMediaId) {
      await this.media.assertAttachable(actorUserId, [body.logoMediaId]);
      const logoBlock = saved.find((block) => block.type === 'LOGO') ?? null;
      await this.space.upsertPendingRevision({
        shopId: shop.id,
        blockId: logoBlock?.id ?? null,
        kind: 'LOGO',
        payload: { logoMediaId: body.logoMediaId },
      });
    }

    await this.syncMedia(actorUserId, shop, saved);
    return this.buildEditorView(shop);
  }

  /** `POST /api/studio/space/publish`: публикует все блоки бренда сразу. */
  async publishSpace(actorUserId: string): Promise<SpaceEditorView> {
    const shop = await this.shopsService.getMyShop(actorUserId);
    await this.space.publishBlocks(shop.id);
    return this.buildEditorView(shop);
  }

  /** `GET /api/studio/space/preview`: все блоки, включая черновики, и предупреждения. */
  async getPreview(actorUserId: string): Promise<SpacePreviewView> {
    const shop = await this.shopsService.getMyShop(actorUserId);
    const [blocks, brand] = await Promise.all([
      this.space.listBlocks(shop.id),
      this.brandPublic.getBrandPublicInfo(shop.id),
    ]);
    const urls = await this.mediaUrls(blocks, shop);
    return { shop, blocks: toBlockViews(blocks, urls), brand, warnings: spaceWarnings(blocks) };
  }

  /** `GET /api/brands/:slug`: витрина бренда с опубликованными блоками. */
  async getPublicSpace(slug: string): Promise<BrandSpaceData> {
    const shop = await this.shopsService.getShopBySlug(slug);
    const [blocks, brand] = await Promise.all([
      this.space.listPublishedBlocks(shop.id),
      this.brandPublic.getBrandPublicInfo(shop.id),
    ]);
    const urls = await this.mediaUrls(blocks, shop);
    return { shop, blocks: toBlockViews(blocks, urls), brand };
  }

  /** `GET /api/brands/:slug/about`: только блоки «О бренде и процессе» (`PUB-10`). */
  async getPublicAbout(slug: string): Promise<BrandSpaceData> {
    const data = await this.getPublicSpace(slug);
    return {
      ...data,
      blocks: data.blocks.filter((block) => ABOUT_BLOCK_TYPES.includes(block.type)),
    };
  }

  /** `GET /api/brands/:slug/terms`: условия бренда и юрлицо продавца (`PUB-11`). */
  async getPublicTerms(slug: string): Promise<BrandTermsData> {
    const shop = await this.shopsService.getShopBySlug(slug);
    const brand = await this.brandPublic.getBrandPublicInfo(shop.id);
    return {
      shop,
      brand,
      terms: {
        shippingPriceMinor: shop.shippingPriceMinor,
        pickupAvailable: shop.pickupAvailable,
        returnPolicy: shop.returnPolicy,
        productionTerms: shop.productionTerms,
        productionInfo: shop.productionInfo,
        legal: brand.seller,
      },
    };
  }

  /** `GET /api/admin/brands/:id/space-revisions`: правки бренда для модерации. */
  async listRevisions(shopId: string): Promise<ShopBlockRevision[]> {
    await this.requireShop(shopId);
    return this.space.listRevisions(shopId);
  }

  /**
   * `POST /api/admin/brands/:id/space-revisions/:revisionId/decision`: одобрение
   * применяет существенное изменение к бренду, отклонение требует причины.
   */
  async decideRevision(
    adminUserId: string,
    shopId: string,
    revisionId: string,
    body: RevisionDecisionBody,
  ): Promise<ShopBlockRevision> {
    const shop = await this.requireShop(shopId);
    if (shop.ownerUserId === adminUserId) {
      throw DomainError.forbidden('OWN_SHOP_MODERATION', 'Нельзя модерировать свой бренд');
    }
    const revision = await this.space.findRevision(shopId, revisionId);
    if (!revision) {
      throw DomainError.notFound('SPACE_REVISION_NOT_FOUND', 'Правка не найдена');
    }
    if (revision.status !== 'PENDING') {
      throw DomainError.precondition('INVALID_STATUS_TRANSITION', 'Правка уже рассмотрена', {
        status: revision.status,
      });
    }
    const reason = body.reason ?? null;
    if (body.decision === 'REJECT' && (reason === null || reason.trim().length === 0)) {
      throw DomainError.validation('MODERATION_REASON_REQUIRED', 'Укажите причину отклонения', {
        action: 'REJECT',
      });
    }
    if (body.decision === 'APPROVE') {
      await this.applyRevision(shop, revision);
    }
    return this.space.decideRevision(revision.id, {
      status: body.decision === 'APPROVE' ? 'APPROVED' : 'REJECTED',
      reason,
      reviewedByUserId: adminUserId,
      reviewedAt: new Date(),
    });
  }

  /** Применение одобренной правки: название или лого становятся публичными. */
  private async applyRevision(shop: Shop, revision: ShopBlockRevision): Promise<void> {
    if (revision.kind === 'NAME') {
      const name = revision.payload.name;
      if (typeof name !== 'string' || name.trim().length === 0) {
        throw DomainError.validation('VALIDATION_ERROR', 'В правке нет названия', {
          revisionId: revision.id,
        });
      }
      await this.shops.update(shop.id, { name: name.trim() });
      return;
    }
    if (revision.kind === 'LOGO') {
      const logoMediaId = revision.payload.logoMediaId;
      if (typeof logoMediaId !== 'string' || logoMediaId.length === 0) {
        throw DomainError.validation('VALIDATION_ERROR', 'В правке нет файла логотипа', {
          revisionId: revision.id,
        });
      }
      const urls = await this.media.getPublicUrls([logoMediaId]);
      const logoUrl = urls.get(logoMediaId)?.full ?? null;
      await this.shops.update(shop.id, { logoMediaId, logoUrl });
      return;
    }
    // Юрлицо меняется через заявку бренда (`STU-24`), а не редактором Brand Space.
    throw DomainError.validation(
      'VALIDATION_ERROR',
      'Юридические данные меняются через заявку бренда',
      { kind: revision.kind },
    );
  }

  private async buildEditorView(shop: Shop): Promise<SpaceEditorView> {
    const [blocks, revisions] = await Promise.all([
      this.space.listBlocks(shop.id),
      this.space.listRevisions(shop.id),
    ]);
    const urls = await this.mediaUrls(blocks, shop, revisions);
    return { shop, blocks: toBlockViews(blocks, urls), revisions, warnings: spaceWarnings(blocks) };
  }

  /** Публичные адреса медиа блоков, лого/обложки и логотипа из активной правки. */
  private async mediaUrls(
    blocks: readonly ShopBlock[],
    shop: Shop,
    revisions: readonly ShopBlockRevision[] = [],
  ): Promise<Map<string, MediaPublicUrls>> {
    const ids = new Set<string>(blocks.flatMap((block) => block.mediaIds));
    if (shop.logoMediaId) {
      ids.add(shop.logoMediaId);
    }
    if (shop.coverMediaId) {
      ids.add(shop.coverMediaId);
    }
    for (const revision of revisions) {
      if (revision.status === 'PENDING' && revision.payload.logoMediaId) {
        ids.add(revision.payload.logoMediaId);
      }
    }
    if (ids.size === 0) {
      return new Map();
    }
    return this.media.getPublicUrls([...ids]);
  }

  /**
   * `MediaUsage` бренда = лого + обложка + медиа блоков + логотип из активной
   * правки: иначе воркер удалит файлы как осиротевшие.
   */
  private async syncMedia(
    actorUserId: string,
    shop: Shop,
    blocks: readonly ShopBlock[],
  ): Promise<void> {
    const pending = await this.space.listRevisions(shop.id, 'PENDING');
    const mediaIds = new Set<string>(blocks.flatMap((block) => block.mediaIds));
    if (shop.logoMediaId) {
      mediaIds.add(shop.logoMediaId);
    }
    if (shop.coverMediaId) {
      mediaIds.add(shop.coverMediaId);
    }
    for (const revision of pending) {
      if (revision.payload.logoMediaId) {
        mediaIds.add(revision.payload.logoMediaId);
      }
    }
    try {
      await this.media.syncShopMedia(actorUserId, shop.id, [...mediaIds]);
    } catch (error) {
      this.logger.warn(`Не удалось синхронизировать медиа Brand Space ${shop.id}: ${String(error)}`);
    }
  }

  private async requireShop(shopId: string): Promise<Shop> {
    const [shop] = await this.shops.findByIds([shopId]);
    if (!shop) {
      throw DomainError.notFound('SHOP_NOT_FOUND', 'Бренд не найден');
    }
    return shop;
  }
}

/** Тело запроса → блок домена: пустые тексты и контент — `null`. */
function toBlockInput(block: SaveSpaceBody['blocks'][number]): ShopBlockInput {
  return {
    type: block.type,
    title: block.title ?? null,
    body: block.body ?? null,
    mediaIds: block.mediaIds,
    content: block.content ?? null,
  };
}

/** Блоки домена → блоки витрины: медиа разрешаются в публичные адреса. */
function toBlockViews(
  blocks: readonly ShopBlock[],
  urls: Map<string, MediaPublicUrls>,
): ShopBlockView[] {
  return blocks.map((block) => ({
    id: block.id,
    type: block.type,
    position: block.position,
    title: block.title,
    body: block.body,
    media: block.mediaIds.flatMap((id) => {
      const url = urls.get(id);
      return url ? [{ id, url: url.full, card: url.card, thumb: url.thumb }] : [];
    }),
    content: block.content,
    isPublished: block.isPublished,
  }));
}

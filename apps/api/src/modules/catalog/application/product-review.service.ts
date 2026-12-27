import { Inject, Injectable } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../../../shared/kernel/config/index.js';
import { DomainError } from '../../../shared/kernel/errors/domain-error.js';
import { MediaService } from '../../media/index.js';
import { ShopsService } from '../../shops/index.js';
import { BannedWordRepository } from '../domain/banned-word.repository.js';
import type { Category } from '../domain/category.entity.js';
import { CategoryRepository } from '../domain/category.repository.js';
import {
  checkListingQuality,
  type ListingQualityResult,
  type QualityIssue,
  type QualityPhoto,
} from '../domain/listing-quality.js';
import { requiresManualReview, reviewDeadline } from '../domain/moderation-queue.js';
import {
  findMissingRequiredAttributes,
  selectApplicableDefinitions,
} from '../domain/product-attributes.js';
import type { ProductReviewState, ProductWithVariants } from '../domain/product.entity.js';
import { ProductRepository } from '../domain/product.repository.js';
import { TaxonomyRepository } from '../domain/taxonomy.repository.js';

/** Ответ автопроверки карточки: состояние, оценка и замечания с полями (этап 2.2). */
export interface ProductReviewResult {
  readonly reviewState: ProductReviewState;
  readonly qualityScore: number;
  readonly issues: readonly QualityIssue[];
}

/**
 * Автопроверка карточки (этап 2.2 программы): подача `POST /api/seller/products/:id/submit`
 * и повторная проверка после существенной правки опубликованного товара. Проверка не меняет
 * статус и публикацию: текущая версия остаётся на витрине до решения модерации (карта §5.2).
 */
@Injectable()
export class ProductReviewService {
  constructor(
    private readonly products: ProductRepository,
    private readonly categories: CategoryRepository,
    private readonly taxonomy: TaxonomyRepository,
    private readonly bannedWords: BannedWordRepository,
    private readonly media: MediaService,
    private readonly shops: ShopsService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  /** Подача карточки: считает оценку и сохраняет результат; повторная подача разрешена. */
  async submit(ownerUserId: string, productId: string): Promise<ProductReviewResult> {
    const shop = await this.shops.getMyShop(ownerUserId);
    const product = await this.products.findByShopAndId(shop.id, productId);
    if (!product) {
      throw DomainError.notFound('PRODUCT_NOT_FOUND', 'Товар не найден');
    }
    return this.runAutoCheck(shop.id, product);
  }

  /**
   * Автопроверка товара с сохранением результата; статус товара не меняется.
   * Ошибки качества → `CHANGES_REQUESTED`, риск (`TS-03`) → `PENDING` в очередь, иначе `AUTO_REVIEW`.
   */
  async runAutoCheck(shopId: string, product: ProductWithVariants): Promise<ProductReviewResult> {
    const result = await this.check(product);
    const submittedAt = new Date();
    const reviewState = await this.resolveReviewState(shopId, product, result);
    const updated = await this.products.setReviewResult(shopId, product.id, {
      reviewState,
      qualityScore: result.score,
      issues: result.issues,
      submittedAt,
      reviewDeadlineAt:
        reviewState === 'PENDING'
          ? reviewDeadline(submittedAt, this.config.MODERATION_REVIEW_DEADLINE_HOURS)
          : null,
    });
    if (!updated) {
      throw DomainError.notFound('PRODUCT_NOT_FOUND', 'Товар не найден');
    }
    return {
      reviewState,
      qualityScore: result.score,
      issues: result.issues,
    };
  }

  /** Итог проверки: блокирующие замечания важнее риска, риск важнее автоприёмки. */
  private async resolveReviewState(
    shopId: string,
    product: ProductWithVariants,
    result: ListingQualityResult,
  ): Promise<ProductReviewState> {
    if (!result.passed) {
      return 'CHANGES_REQUESTED';
    }
    const category = await this.categories.findById(product.categoryId);
    const manual = requiresManualReview({
      reviewedCount: await this.products.countReviewedByShop(shopId),
      categoryPath: category?.path ?? '/',
      riskSlugs: this.config.MODERATION_RISK_CATEGORY_SLUGS,
      newShopLimit: this.config.MODERATION_NEW_SHOP_LIMIT,
    });
    return manual ? 'PENDING' : 'AUTO_REVIEW';
  }

  private async check(product: ProductWithVariants): Promise<ListingQualityResult> {
    const category = await this.categories.findById(product.categoryId);
    const [photos, bannedWords, priceStats, missingAttributes] = await Promise.all([
      this.photos(product),
      this.bannedWords.listActiveWords(),
      this.products.findCategoryPriceStats(product.categoryId),
      category ? this.missingAttributes(product, category) : Promise.resolve([]),
    ]);

    return checkListingQuality({
      title: product.title,
      description: product.description,
      materials: product.materials,
      tags: product.tags,
      photos,
      missingAttributes,
      priceMinor: product.priceFromMinor,
      categoryMedianPriceMinor: priceStats.medianMinor,
      categorySampleSize: priceStats.sampleSize,
      bannedWords,
    });
  }

  /** Коды обязательных характеристик категории, для которых у товара нет значения. */
  private async missingAttributes(product: ProductWithVariants, category: Category): Promise<string[]> {
    const definitions = selectApplicableDefinitions(
      await this.taxonomy.listDefinitions(),
      category,
    );
    if (!definitions.some((definition) => definition.isRequired)) {
      return [];
    }
    return findMissingRequiredAttributes(definitions, await this.taxonomy.findValueRows(product.id));
  }

  /**
   * Фото в порядке галереи: файлы `media` (размеры и хеш из публичного API модуля) идут
   * первыми, внешние ссылки — после них, как их и сохраняет `resolveImages`.
   */
  private async photos(product: ProductWithVariants): Promise<QualityPhoto[]> {
    const facts = await this.media.getImageFacts(product.imageMediaIds);
    const mediaPhotos: QualityPhoto[] = product.imageMediaIds.map((mediaId) => {
      const fact = facts.get(mediaId);
      return {
        url: null,
        width: fact?.width ?? null,
        height: fact?.height ?? null,
        checksumSha256: fact?.checksumSha256 ?? null,
      };
    });
    const externalUrls = product.imageUrls.slice(product.imageMediaIds.length);
    const externalPhotos: QualityPhoto[] = externalUrls.map((url) => ({
      url,
      width: null,
      height: null,
      checksumSha256: null,
    }));
    return [...mediaPhotos, ...externalPhotos];
  }
}

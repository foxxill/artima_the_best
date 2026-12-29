import { randomUUID } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { DomainError, isDomainError } from '../../../shared/kernel/errors/domain-error.js';
import { ProductOrdersPort } from '../../../shared/kernel/orders/product-orders.port.js';
import { UnitOfWork } from '../../../shared/kernel/persistence/unit-of-work.js';
import { MediaService } from '../../media/index.js';
import { SearchProjection } from '../../search/index.js';
import { ShopsService, isShopStorefrontVisible } from '../../shops/index.js';
import { toSearchAttributes, toSearchSnapshot } from './product-search-snapshot.js';
import { ProductReviewService } from './product-review.service.js';
import { assertAvailability, type AvailabilityFields, type AvailabilityVariant } from '../domain/availability.js';
import {
  assertUniqueVariantSkus,
  assertVariantAxes,
  assertVariantImages,
  normalizeVariantAxes,
  normalizeVariantSku,
  variantImageUrl,
} from '../domain/variant-axes.js';
import { assertPublishAllowed, type ModerationFieldReasons } from '../domain/moderation-queue.js';
import type { Category } from '../domain/category.entity.js';
import { CategoryRepository } from '../domain/category.repository.js';
import { calculatePriceFrom } from '../domain/price.js';
import {
  findMissingRequiredAttributes,
  normalizeProductAttributes,
  presentAttributes,
  selectApplicableDefinitions,
  type ProductAttributes,
  type ProductAttributeRow,
  type ScopedAttributeDefinition,
} from '../domain/product-attributes.js';
import { TaxonomyRepository } from '../domain/taxonomy.repository.js';
import type {
  ProductAvailabilityMode,
  ProductStatus,
  ProductVariant,
  ProductWithVariants,
} from '../domain/product.entity.js';
import {
  ProductRepository,
  type CreateProductData,
  type CreateVariantData,
  type ProductImageData,
  type SyncVariantData,
} from '../domain/product.repository.js';
import {
  MAX_PRODUCT_IMAGES,
  slugifyTitle,
  withSlugSuffix,
  withSlugTail,
} from '../domain/slug.js';
import { StockRepository } from '../domain/stock.repository.js';
import type {
  AdjustStockBody,
} from './dto/adjust-stock.dto.js';
import type { BulkProductsBody } from './dto/bulk-products.dto.js';
import {
  MAX_SCHEDULE_DAYS,
  type ScheduleProductBody,
} from './dto/schedule-product.dto.js';
import type {
  CreateProductBody,
  CreateVariantBody,
  UpdateProductBody,
} from './dto/create-product.dto.js';

/** Сколько суффиксов `-2`, `-3`… перебрать, прежде чем добавить случайный хвост. */
const MAX_SLUG_PICK_ATTEMPTS = 20;
/** Сколько раз повторить create, если адрес успел занять параллельный запрос. */
const MAX_SLUG_RETRIES = 3;
/** Предел названия из `createProductSchema`: копия обязана в него вписаться. */
const MAX_PRODUCT_TITLE = 160;
/** Суффикс названия копии (этап 6 «Кабинеты v1»). */
const COPY_TITLE_SUFFIX = ' (копия)';
/** Длительность суток для окна планирования публикации (этап 7). */
const DAY_MS = 24 * 60 * 60 * 1000;

/** Итог массовой операции: обновлённые товары и отказы с кодом доменной ошибки. */
export interface BulkProductResult {
  readonly updated: readonly string[];
  readonly failed: readonly { readonly productId: string; readonly code: string }[];
}

/** Вариант в ответе кабинета: плюс URL своего фото (этап 2.4). */
export interface SellerVariantView extends ProductVariant {
  /** URL фото варианта (первым в галерее), `null` — своего фото нет. */
  readonly imageUrl: string | null;
}

/** Товар в кабинете бренда: карточка плюс значения характеристик в форме API (этап 1.2). */
export interface SellerProductView extends Omit<ProductWithVariants, 'variants'> {
  readonly variants: readonly SellerVariantView[];
  readonly attributes: ProductAttributes;
  /** Причины по полям последнего решения модерации (этап 2.3): экран «Требует исправлений». */
  readonly moderationFieldReasons: ModerationFieldReasons;
}

/** Продавец управляет только своими товарами: чужая мастерская = `404`, как и в этапе 1. */
@Injectable()
export class SellerCatalogService {
  private readonly logger = new Logger(SellerCatalogService.name);

  constructor(
    private readonly products: ProductRepository,
    private readonly categories: CategoryRepository,
    private readonly taxonomy: TaxonomyRepository,
    private readonly stock: StockRepository,
    private readonly shops: ShopsService,
    private readonly media: MediaService,
    private readonly uow: UnitOfWork,
    private readonly projection: SearchProjection,
    private readonly review: ProductReviewService,
    private readonly orders: ProductOrdersPort,
  ) {}

  async listProducts(ownerUserId: string): Promise<SellerProductView[]> {
    const shop = await this.shops.getMyShop(ownerUserId);
    const products = await this.products.listByShop(shop.id);
    return this.withAttributes(products);
  }

  async createProduct(ownerUserId: string, body: CreateProductBody): Promise<SellerProductView> {
    const shop = await this.shops.getMyShop(ownerUserId);
    const category = await this.categories.findById(body.categoryId);
    if (!category) {
      throw DomainError.validation('CATEGORY_NOT_FOUND', 'Категория не найдена');
    }

    // Значения проверяются до создания товара: невалидный запрос не оставляет следов.
    const attributes = normalizeProductAttributes(
      await this.applicableDefinitions(category),
      body.attributes ?? {},
    );

    const variants = normalizeVariants(body.variants);
    // Оси и SKU (этап 2.4): проверяются до создания товара.
    assertVariantAxes(variants);
    assertUniqueVariantSkus(variants);
    // Режим наличия (этап 2.1): инварианты проверяются до создания товара.
    const availability = this.resolveAvailability(
      body,
      DEFAULT_AVAILABILITY,
      variants.map((variant) => ({
        stockQty: variant.stockQty,
        reservedQty: 0,
        isActive: variant.isActive ?? true,
      })),
    );
    const priceFromMinor = calculatePriceFrom(
      variants.map((variant) => ({ priceMinor: variant.priceMinor, isActive: true })),
    );
    if (priceFromMinor === null) {
      throw DomainError.validation('NO_ACTIVE_VARIANTS', 'Нужен хотя бы один активный вариант');
    }

    const images = await this.resolveImages(ownerUserId, body);
    // Фото варианта — только файл из галереи товара (этап 2.4).
    assertVariantImages(
      variants,
      images.flatMap((image) => (image.mediaId === null ? [] : [image.mediaId])),
    );
    const productId = randomUUID();

    // `media` владеет `MediaUsage`: сначала фиксируем использование, потом товар.
    // Если создание упадёт, компенсация снимет usage.
    await this.media.syncProductMedia(ownerUserId, productId, body.imageMediaIds);

    const draft: Omit<CreateProductData, 'slug'> = {
      id: productId,
      shopId: shop.id,
      categoryId: category.id,
      title: body.title,
      description: body.description,
      materials: body.materials,
      tags: body.tags,
      images,
      leadTimeDays: body.leadTimeDays ?? null,
      ...availability,
      priceFromMinor,
      variants,
      attributes,
    };

    try {
      const created = await this.createWithSlug(draft, body.slug);
      await this.applySearch(shop.id, productId, false);
      return this.withOne(created);
    } catch (error) {
      await this.media
        .syncProductMedia(ownerUserId, productId, [])
        .catch((cleanupError: unknown) => {
          this.logger.warn(
            `Не удалось снять MediaUsage для ${productId}: ${String(cleanupError)}`,
          );
        });
      throw error;
    }
  }

  /**
   * `slug` не передан — адрес строится из `title`: `base`, `base-2`, `base-3` …
   * Гонку двух одновременных create с одинаковым названием ловит unique-индекс:
   * репозиторий отдаёт `PRODUCT_SLUG_TAKEN`, и мы подбираем следующий свободный адрес.
   */
  private async createWithSlug(
    draft: Omit<CreateProductData, 'slug'>,
    requestedSlug: string | undefined,
  ): Promise<ProductWithVariants> {
    const base = requestedSlug === undefined ? slugifyTitle(draft.title) : '';

    for (let attempt = 1; ; attempt += 1) {
      const slug = requestedSlug ?? (await this.pickFreeSlug(draft.shopId, base));
      try {
        return await this.products.create({ ...draft, slug });
      } catch (error) {
        const canRetry =
          requestedSlug === undefined &&
          attempt < MAX_SLUG_RETRIES &&
          isDomainError(error) &&
          error.code === 'PRODUCT_SLUG_TAKEN';
        if (!canRetry) {
          throw error;
        }
      }
    }
  }

  /** `base`, `base-2`, … до `MAX_SLUG_PICK_ATTEMPTS` попыток, дальше — случайный хвост. */
  private async pickFreeSlug(shopId: string, base: string): Promise<string> {
    for (let attempt = 1; attempt <= MAX_SLUG_PICK_ATTEMPTS; attempt += 1) {
      const candidate = withSlugSuffix(base, attempt);
      if (!(await this.products.findByShopAndSlug(shopId, candidate))) {
        return candidate;
      }
    }
    return withSlugTail(base, randomUUID().replace(/-/g, '').slice(0, 6));
  }

  /**
   * Массовые действия (этап 6 «Кабинеты v1»): пачка до 50 товаров теми же методами,
   * что и одиночные правки. Доменная ошибка по товару не обрывает пачку — она
   * попадает в `failed` с кодом; неожиданные ошибки (БД, сеть) пробрасываются.
   */
  async bulkUpdate(ownerUserId: string, body: BulkProductsBody): Promise<BulkProductResult> {
    // Категория одна на всю пачку: проверяем до цикла, чтобы не ловить одно и то же 50 раз.
    const categoryId = body.patch?.categoryId;
    if (categoryId !== undefined) {
      const category = await this.categories.findById(categoryId);
      if (!category) {
        throw DomainError.validation('CATEGORY_NOT_FOUND', 'Категория не найдена');
      }
    }

    const productIds = [...new Set(body.productIds)];
    const updated: string[] = [];
    const failed: { productId: string; code: string }[] = [];

    for (const productId of productIds) {
      try {
        await this.applyBulkAction(ownerUserId, productId, body);
        updated.push(productId);
      } catch (error) {
        if (!isDomainError(error)) {
          throw error;
        }
        failed.push({ productId, code: error.code });
      }
    }

    return { updated, failed };
  }

  private async applyBulkAction(
    ownerUserId: string,
    productId: string,
    body: BulkProductsBody,
  ): Promise<void> {
    if (body.action === 'publish') {
      await this.publishProduct(ownerUserId, productId);
      return;
    }
    if (body.action === 'unpublish') {
      await this.unpublishProduct(ownerUserId, productId);
      return;
    }
    if (body.action === 'archive') {
      await this.archiveProduct(ownerUserId, productId);
      return;
    }

    const patch = body.patch ?? {};
    if (patch.isHidden !== undefined) {
      await this.setProductVisibility(ownerUserId, productId, patch.isHidden);
    }
    const fields: UpdateProductBody = {
      ...(patch.leadTimeDays !== undefined ? { leadTimeDays: patch.leadTimeDays } : {}),
      ...(patch.categoryId !== undefined ? { categoryId: patch.categoryId } : {}),
    };
    if (Object.keys(fields).length > 0) {
      await this.updateProduct(ownerUserId, productId, fields);
    }
  }

  /**
   * Копия товара (этап 6 «Кабинеты v1»): новый черновик с тем же составом, но без
   * остатка и истории. Файлы `media` переиспользуются: `MediaUsage` допускает один
   * файл у нескольких товаров, поэтому физические фото не дублируются.
   */
  async duplicateProduct(ownerUserId: string, productId: string): Promise<SellerProductView> {
    const shop = await this.shops.getMyShop(ownerUserId);
    const source = await this.products.findByShopAndId(shop.id, productId);
    if (!source) {
      throw DomainError.notFound('PRODUCT_NOT_FOUND', 'Товар не найден');
    }

    const priceFromMinor = calculatePriceFrom(
      source.variants.map((variant) => ({
        priceMinor: variant.priceMinor,
        isActive: variant.isActive,
      })),
    );
    if (priceFromMinor === null) {
      throw DomainError.validation('NO_ACTIVE_VARIANTS', 'Нужен хотя бы один активный вариант');
    }

    const images = await this.copyImages(source.id);
    const mediaIds = images.flatMap((image) => (image.mediaId === null ? [] : [image.mediaId]));
    const variants: CreateVariantData[] = source.variants.map((variant) => ({
      title: variant.title,
      attributes: variant.attributes,
      axisValues: variant.axisValues,
      // SKU уникален в бренде: копия его не наследует (этап 2.4).
      sku: null,
      imageMediaId: variant.imageMediaId,
      priceMinor: variant.priceMinor,
      // Конечный остаток копии — 0: тот же физический товар не должен считаться дважды.
      stockQty: variant.stockQty === null ? null : 0,
      isDefault: variant.isDefault,
      leadTimeDays: variant.leadTimeDays,
      isActive: variant.isActive,
    }));

    const draft: Omit<CreateProductData, 'slug'> = {
      id: randomUUID(),
      shopId: shop.id,
      categoryId: source.categoryId,
      title: copyTitle(source.title),
      description: source.description,
      materials: source.materials,
      tags: source.tags,
      images,
      leadTimeDays: source.leadTimeDays,
      // Копия наследует режим наличия, но нумерация экземпляров у копии своя (этап 2.1).
      ...availabilityForCopy(source),
      priceFromMinor,
      variants,
      // Копия наследует значения характеристик: категория та же, словарь тот же.
      attributes: await this.taxonomy.findValueRows(source.id),
    };

    const created = await this.createWithSlug(draft, undefined);
    await this.applySearch(shop.id, created.id, false);

    try {
      await this.media.syncProductMedia(ownerUserId, created.id, mediaIds);
    } catch (error) {
      this.logger.warn(
        `Не удалось синхронизировать MediaUsage копии ${created.id}: ${String(error)}`,
      );
    }

    return this.withOne(created);
  }

  /**
   * Галерея копии в исходном порядке: файлы получают URL через публичный API `media`,
   * внешние ссылки переносятся как есть.
   */
  private async copyImages(productId: string): Promise<ProductImageData[]> {
    const sources = await this.products.findImages(productId);
    const mediaIds = sources.flatMap((image) => (image.mediaId === null ? [] : [image.mediaId]));
    const publicUrls = mediaIds.length > 0 ? await this.media.getPublicUrls(mediaIds) : null;

    return sources.map((source, index) => {
      if (source.mediaId === null) {
        const url = source.externalUrl ?? '';
        if (url.length === 0) {
          throw DomainError.validation('MEDIA_NOT_READY', 'У изображения нет источника');
        }
        return {
          mediaId: null,
          externalUrl: url,
          url,
          cardUrl: url,
          thumbUrl: url,
          position: index,
          isCover: source.isCover,
          alt: source.alt,
        };
      }

      const urls = publicUrls?.get(source.mediaId);
      if (!urls) {
        throw DomainError.validation('MEDIA_NOT_READY', 'Файл ещё не обработан', {
          mediaId: source.mediaId,
        });
      }
      return {
        mediaId: source.mediaId,
        externalUrl: null,
        url: urls.full,
        cardUrl: urls.card,
        thumbUrl: urls.thumb,
        position: index,
        isCover: source.isCover,
        alt: source.alt,
      };
    });
  }

  /** Расписание публикации (этап 7): только черновик активного бренда, не дальше 90 дней. */
  async scheduleProduct(
    ownerUserId: string,
    productId: string,
    body: ScheduleProductBody,
  ): Promise<SellerProductView> {
    const shop = await this.shops.getMyShop(ownerUserId);
    if (shop.status !== 'ACTIVE') {
      throw DomainError.precondition('SHOP_NOT_ACTIVE', 'Бренд ещё не прошёл проверку');
    }

    const product = await this.products.findByShopAndId(shop.id, productId);
    if (!product) {
      throw DomainError.notFound('PRODUCT_NOT_FOUND', 'Товар не найден');
    }
    if (product.status !== 'DRAFT') {
      throw DomainError.precondition(
        'INVALID_STATUS_TRANSITION',
        'Планировать публикацию можно только для черновика',
      );
    }

    const publishAt = new Date(body.publishAt);
    const now = Date.now();
    if (publishAt.getTime() <= now || publishAt.getTime() > now + MAX_SCHEDULE_DAYS * DAY_MS) {
      throw DomainError.validation(
        'VALIDATION_ERROR',
        `Дата публикации: будущее время в пределах ${MAX_SCHEDULE_DAYS} дней`,
      );
    }

    const updated = await this.products.setScheduledPublishAt(shop.id, productId, publishAt);
    if (!updated) {
      throw DomainError.notFound('PRODUCT_NOT_FOUND', 'Товар не найден');
    }
    return this.withOne(updated);
  }

  /** Снятие расписания: чужой/неизвестный товар — `404`, отсутствие даты — не ошибка. */
  async cancelSchedule(ownerUserId: string, productId: string): Promise<void> {
    const shop = await this.shops.getMyShop(ownerUserId);
    const product = await this.products.findByShopAndId(shop.id, productId);
    if (!product) {
      throw DomainError.notFound('PRODUCT_NOT_FOUND', 'Товар не найден');
    }
    if (product.scheduledPublishAt === null) {
      return;
    }
    await this.products.setScheduledPublishAt(shop.id, productId, null);
  }

  /**
   * Тик воркера отложенной публикации (этап 7): публикует черновики с наступившим сроком.
   * Неактивный бренд останавливает публикацию — дата сохраняется и повторится на следующем
   * тике; ошибка по одному товару не мешает остальным.
   */
  async publishScheduled(now: Date = new Date(), limit = 50): Promise<string[]> {
    const due = await this.products.listScheduledDue(now, limit);
    if (due.length === 0) {
      return [];
    }

    const shops = await this.shops.getShopsByIds([
      ...new Set(due.map((product) => product.shopId)),
    ]);
    const activeShops = new Set(
      shops.filter((shop) => isShopStorefrontVisible(shop)).map((shop) => shop.id),
    );

    const published: string[] = [];
    for (const product of due) {
      if (!activeShops.has(product.shopId)) {
        this.logger.warn(
          `Отложенная публикация: бренд ${product.shopId} не активен, товар ${product.id} ждёт`,
        );
        continue;
      }

      const priceFromMinor = calculatePriceFrom(product.variants);
      if (priceFromMinor === null) {
        this.logger.warn(`Отложенная публикация: у товара ${product.id} нет активных вариантов`);
        continue;
      }

      // Обязательные характеристики (этап 1.2): без них публикация ждёт, дата сохраняется.
      try {
        await this.assertRequiredAttributes(product.id, product.categoryId);
        // Устаревший режим наличия (дата предзаказа прошла) тоже останавливает публикацию.
        assertAvailability(currentAvailability(product), now, product.variants);
        // Мягкий гейт модерации (этап 2.3): товар в очереди или на исправлении не публикуется.
        assertPublishAllowed(product.reviewState, product.qualityIssues);
      } catch (error) {
        const reason = isDomainError(error) ? error.code : String(error);
        this.logger.warn(`Отложенная публикация: товар ${product.id} ждёт — ${reason}`);
        continue;
      }

      try {
        const result = await this.uow.run(async (tx) =>
          this.products.publish(product.shopId, product.id, priceFromMinor, now, tx),
        );
        if (!result) {
          this.logger.warn(`Отложенная публикация: товар ${product.id} не найден`);
          continue;
        }
        await this.applySearch(product.shopId, product.id, true);
        published.push(product.id);
      } catch (error) {
        this.logger.warn(`Отложенная публикация ${product.id} не удалась: ${String(error)}`);
      }
    }

    return published;
  }

  async updateProduct(
    ownerUserId: string,
    productId: string,
    body: UpdateProductBody,
  ): Promise<SellerProductView> {
    const shop = await this.shops.getMyShop(ownerUserId);
    const current = await this.products.findByShopAndId(shop.id, productId);
    if (!current) {
      throw DomainError.notFound('PRODUCT_NOT_FOUND', 'Товар не найден');
    }

    let nextCategory: Category | null = null;
    if (body.categoryId && body.categoryId !== current.categoryId) {
      nextCategory = await this.categories.findById(body.categoryId);
      if (!nextCategory) {
        throw DomainError.validation('CATEGORY_NOT_FOUND', 'Категория не найдена');
      }
    }

    const {
      imageMediaIds,
      imageUrls,
      variants,
      attributes: attributesInput,
      availabilityMode,
      productionDaysMin,
      productionDaysMax,
      preorderShipDate,
      editionSize,
      editionNumber,
      ...fields
    } = body;

    // Режим наличия (этап 2.1): присланные поля сводятся с текущими, проверка — до транзакции.
    // В репозиторий уходят только при реальном изменении: обычная правка не трогает режим.
    const availabilityChanged = [
      availabilityMode,
      productionDaysMin,
      productionDaysMax,
      preorderShipDate,
      editionSize,
      editionNumber,
    ].some((value) => value !== undefined);
    const availability =
      availabilityChanged || variants !== undefined
        ? this.resolveAvailability(
            {
              availabilityMode,
              productionDaysMin,
              productionDaysMax,
              preorderShipDate,
              editionSize,
              editionNumber,
            },
            currentAvailability(current),
            mergedVariantsStock(current, variants),
          )
        : null;

    // Характеристики: присланные значения заменяют набор целиком и проверяются по словарю
    // целевой категории. Без них смена категории допустима, только если существующие
    // значения остаются применимыми (иначе — `422 ATTRIBUTE_VALUE_INVALID`).
    let attributeRows: ProductAttributeRow[] | undefined;
    if (attributesInput !== undefined) {
      const category = nextCategory ?? (await this.categories.findById(current.categoryId));
      if (!category) {
        throw DomainError.validation('CATEGORY_NOT_FOUND', 'Категория не найдена');
      }
      attributeRows = normalizeProductAttributes(
        await this.applicableDefinitions(category),
        attributesInput,
      );
    } else if (nextCategory) {
      await this.assertCategoryChangeAllowed(productId, nextCategory);
    }
    const hasGalleryChange = imageMediaIds !== undefined || imageUrls !== undefined;
    const images = hasGalleryChange
      ? await this.resolveImages(ownerUserId, { imageMediaIds, imageUrls })
      : undefined;

    // Варианты (этап 2.4): оси, SKU и фото проверяются до транзакции.
    const incomingVariants = variants === undefined ? undefined : variants.map(toSyncVariant);
    if (incomingVariants !== undefined) {
      assertVariantAxes(incomingVariants);
      assertUniqueVariantSkus(incomingVariants);
      const galleryMediaIds = images
        ? images.flatMap((image) => (image.mediaId === null ? [] : [image.mediaId]))
        : current.imageMediaIds;
      assertVariantImages(incomingVariants, galleryMediaIds);
    }

    // Задача эмбеддинга — только за поля документа: цена, остаток и галерея в него не входят.
    const docChanged = isDocumentChanged(current, body);
    const stockChanges = collectStockChanges(current, variants);

    const result = await this.uow.run(async (tx) => {
      let priceFromMinor: number | undefined;

      if (incomingVariants !== undefined) {
        const active = await this.products.syncVariants(productId, incomingVariants, tx);
        for (const change of stockChanges) {
          await this.stock.adjustStock(
            change.variantId,
            { stockQty: change.stockQty, note: 'Правка товара' },
            tx,
          );
        }

        const price = calculatePriceFrom(active);
        if (price === null) {
          throw DomainError.validation('NO_ACTIVE_VARIANTS', 'Нужен хотя бы один активный вариант');
        }
        priceFromMinor = price;
        await this.products.setPriceFrom(productId, price, tx);
      }

      const updated = await this.products.update(
        shop.id,
        productId,
        {
          ...fields,
          ...(availability !== null && availabilityChanged ? availability : {}),
          ...(images ? { images } : {}),
          ...(priceFromMinor !== undefined ? { priceFromMinor } : {}),
          ...(attributeRows !== undefined ? { attributes: attributeRows } : {}),
        },
        tx,
      );
      if (!updated) {
        throw DomainError.notFound('PRODUCT_NOT_FOUND', 'Товар не найден');
      }

      return updated;
    });

    await this.applySearch(shop.id, productId, docChanged);

    // `MediaUsage` синхронизируется после commit: `catalog` не входит в чужую транзакцию.
    if (hasGalleryChange) {
      try {
        await this.media.syncProductMedia(ownerUserId, productId, imageMediaIds ?? []);
      } catch (error) {
        this.logger.warn(
          `Не удалось синхронизировать MediaUsage товара ${productId}: ${String(error)}`,
        );
      }
    }

    // Существенная правка опубликованного товара запускает автопроверку (этап 2.2):
    // текущая версия остаётся опубликованной до решения модерации (карта §5.2).
    const reviewed =
      current.status === 'PUBLISHED' && isSignificantEdit(current, body)
        ? await this.runAutoCheck(shop.id, result)
        : result;

    return this.withOne(reviewed);
  }

  /** Автопроверка после правки: её сбой не отменяет сохранённые изменения товара. */
  private async runAutoCheck(
    shopId: string,
    product: ProductWithVariants,
  ): Promise<ProductWithVariants> {
    try {
      await this.review.runAutoCheck(shopId, product);
      return (await this.products.findByShopAndId(shopId, product.id)) ?? product;
    } catch (error) {
      this.logger.warn(`Автопроверка товара ${product.id} не удалась: ${String(error)}`);
      return product;
    }
  }

  async publishProduct(ownerUserId: string, productId: string): Promise<SellerProductView> {
    const shop = await this.shops.getMyShop(ownerUserId);
    if (shop.status !== 'ACTIVE') {
      throw DomainError.precondition('SHOP_NOT_ACTIVE', 'Бренд ещё не прошёл проверку');
    }

    const product = await this.products.findByShopAndId(shop.id, productId);
    if (!product) {
      throw DomainError.notFound('PRODUCT_NOT_FOUND', 'Товар не найден');
    }
    if (product.status === 'ARCHIVED') {
      throw DomainError.precondition(
        'INVALID_STATUS_TRANSITION',
        'Товар в архиве: сначала восстановите его',
      );
    }

    const priceFromMinor = calculatePriceFrom(product.variants);
    if (priceFromMinor === null) {
      throw DomainError.validation('NO_ACTIVE_VARIANTS', 'Нужен хотя бы один активный вариант');
    }

    // Повторная публикация идемпотентна: `publishedAt` не сдвигается.
    if (product.status === 'PUBLISHED' && product.priceFromMinor === priceFromMinor) {
      return this.withOne(product);
    }

    // Без обязательных характеристик категории товар не публикуется (этап 1.2).
    await this.assertRequiredAttributes(product.id, product.categoryId);
    // Режим наличия мог устареть в черновике (например, дата предзаказа прошла) — этап 2.1.
    assertAvailability(currentAvailability(product), new Date(), product.variants);
    // Мягкий гейт модерации (этап 2.3): `PENDING`/`IN_REVIEW` ждут решения, `CHANGES_REQUESTED` — правок.
    assertPublishAllowed(product.reviewState, product.qualityIssues);

    const published = await this.uow.run(async (tx) => {
      const result = await this.products.publish(
        shop.id,
        productId,
        priceFromMinor,
        product.publishedAt ?? new Date(),
        tx,
      );
      if (!result) {
        throw DomainError.notFound('PRODUCT_NOT_FOUND', 'Товар не найден');
      }
      return result;
    });

    await this.applySearch(shop.id, productId, true);
    return this.withOne(published);
  }

  /** `PUBLISHED → DRAFT`: товар пропадает из витрины, но остаётся у продавца. */
  async unpublishProduct(ownerUserId: string, productId: string): Promise<SellerProductView> {
    return this.withOne(
      await this.changeStatus(ownerUserId, productId, 'DRAFT', ['PUBLISHED']),
    );
  }

  /** `DRAFT/PUBLISHED → ARCHIVED`: терминальное состояние, выход — только restore. */
  async archiveProduct(ownerUserId: string, productId: string): Promise<SellerProductView> {
    return this.withOne(
      await this.changeStatus(ownerUserId, productId, 'ARCHIVED', ['DRAFT', 'PUBLISHED']),
    );
  }

  /** `ARCHIVED → DRAFT`: вернуть товар в работу, затем можно публиковать. */
  async restoreProduct(ownerUserId: string, productId: string): Promise<SellerProductView> {
    return this.withOne(
      await this.changeStatus(ownerUserId, productId, 'DRAFT', ['ARCHIVED']),
    );
  }

  /**
   * Удаление черновика (этап 2.5): только `DRAFT` и только без заказов. Товар с заказами
   * архивируется — `409 PRODUCT_HAS_ORDERS`. После коммита уходят проекция поиска и
   * привязка файлов `media`; их ошибки не отменяют удаление.
   */
  async deleteProduct(ownerUserId: string, productId: string): Promise<void> {
    const shop = await this.shops.getMyShop(ownerUserId);
    const product = await this.products.findByShopAndId(shop.id, productId);
    if (!product) {
      throw DomainError.notFound('PRODUCT_NOT_FOUND', 'Товар не найден');
    }
    if (product.status !== 'DRAFT') {
      throw DomainError.precondition(
        'INVALID_STATUS_TRANSITION',
        'Удалить можно только черновик — опубликованный товар перенесите в архив',
      );
    }
    if (await this.orders.hasOrders(productId)) {
      throw DomainError.conflict(
        'PRODUCT_HAS_ORDERS',
        'Товар есть в заказах — перенесите его в архив',
      );
    }

    const deleted = await this.uow.run((tx) => this.products.delete(shop.id, productId, tx));
    if (!deleted) {
      throw DomainError.notFound('PRODUCT_NOT_FOUND', 'Товар не найден');
    }

    try {
      await this.projection.remove(productId);
    } catch (error) {
      this.logger.warn(`Не удалось убрать товар ${productId} из поиска: ${String(error)}`);
    }
    try {
      await this.media.detachProductMedia(productId);
    } catch (error) {
      this.logger.warn(`Не удалось освободить файлы товара ${productId}: ${String(error)}`);
    }
  }

  /** Скрытие из витрины без смены статуса; идемпотентно. */
  async setProductVisibility(
    ownerUserId: string,
    productId: string,
    isHidden: boolean,
  ): Promise<SellerProductView> {
    const shop = await this.shops.getMyShop(ownerUserId);
    const product = await this.products.findByShopAndId(shop.id, productId);
    if (!product) {
      throw DomainError.notFound('PRODUCT_NOT_FOUND', 'Товар не найден');
    }
    if (product.isHidden === isHidden) {
      return this.withOne(product);
    }

    const updated = await this.uow.run(async (tx) => {
      const result = await this.products.setHidden(shop.id, productId, isHidden, tx);
      if (!result) {
        throw DomainError.notFound('PRODUCT_NOT_FOUND', 'Товар не найден');
      }
      return result;
    });

    await this.applySearch(shop.id, productId, false);
    return this.withOne(updated);
  }

  /**
   * Сводит поля режима наличия из тела запроса с текущими/дефолтными и проверяет инварианты.
   * `undefined` — «не меняем», `null` — «очистить».
   */
  private resolveAvailability(
    body: AvailabilityBody,
    fallback: AvailabilityFields,
    variants: readonly AvailabilityVariant[],
  ): AvailabilityFields {
    const fields: AvailabilityFields = {
      availabilityMode: body.availabilityMode ?? fallback.availabilityMode,
      productionDaysMin:
        body.productionDaysMin === undefined ? fallback.productionDaysMin : body.productionDaysMin,
      productionDaysMax:
        body.productionDaysMax === undefined ? fallback.productionDaysMax : body.productionDaysMax,
      preorderShipDate:
        body.preorderShipDate === undefined
          ? fallback.preorderShipDate
          : body.preorderShipDate === null
            ? null
            : new Date(body.preorderShipDate),
      editionSize: body.editionSize === undefined ? fallback.editionSize : body.editionSize,
      editionNumber:
        body.editionNumber === undefined ? fallback.editionNumber : body.editionNumber,
    };
    assertAvailability(fields, new Date(), variants);
    return fields;
  }

  /** Применимые определения категории товара: собственные и унаследованные (этап 1.2). */
  private async applicableDefinitions(
    category: Category,
  ): Promise<ScopedAttributeDefinition[]> {
    const definitions = await this.taxonomy.listDefinitions();
    return selectApplicableDefinitions(definitions, category);
  }

  /** Карточка товара для кабинета: варианты получают URL своего фото (этап 2.4). */
  private toView(
    product: ProductWithVariants,
    attributes: ProductAttributes,
    reasons: ModerationFieldReasons,
  ): SellerProductView {
    const variants: readonly SellerVariantView[] = product.variants.map((variant) => ({
      ...variant,
      imageUrl: variantImageUrl(product.imageMediaIds, product.imageUrls, variant.imageMediaId),
    }));
    return {
      ...product,
      variants,
      attributes,
      moderationFieldReasons: reasons,
    };
  }

  /** Значения характеристик в форме API для списка товаров (один запрос на пачку). */
  private async withAttributes(
    products: readonly ProductWithVariants[],
  ): Promise<SellerProductView[]> {
    if (products.length === 0) {
      return [];
    }
    const rows = await this.taxonomy.findJoinedRows(products.map((product) => product.id));
    const reasons = await this.products.findLatestDecisionReasons(
      products.map((product) => product.id),
    );
    return products.map((product) =>
      this.toView(
        product,
        presentAttributes(rows.get(product.id) ?? []),
        reasons.get(product.id) ?? {},
      ),
    );
  }

  private async withOne(product: ProductWithVariants): Promise<SellerProductView> {
    const [view] = await this.withAttributes([product]);
    return view ?? this.toView(product, {}, {});
  }

  /** Публикация требует заполненных обязательных характеристик категории. */
  private async assertRequiredAttributes(productId: string, categoryId: string): Promise<void> {
    const category = await this.categories.findById(categoryId);
    if (!category) {
      return;
    }
    const definitions = await this.applicableDefinitions(category);
    if (!definitions.some((definition) => definition.isRequired)) {
      return;
    }
    const rows = await this.taxonomy.findValueRows(productId);
    const missing = findMissingRequiredAttributes(definitions, rows);
    if (missing.length > 0) {
      throw DomainError.validation(
        'ATTRIBUTE_REQUIRED',
        'Заполните обязательные характеристики категории',
        { missing },
      );
    }
  }

  /**
   * Смена категории без `attributes`: существующие значения должны остаться применимыми,
   * иначе продавец обязан прислать новый набор (иначе значения «повиснут» без словаря).
   */
  private async assertCategoryChangeAllowed(
    productId: string,
    category: Category,
  ): Promise<void> {
    const rows = await this.taxonomy.findValueRows(productId);
    if (rows.length === 0) {
      return;
    }
    const definitions = await this.taxonomy.listDefinitions();
    const applicable = new Set(
      selectApplicableDefinitions(definitions, category).map((definition) => definition.id),
    );
    const stale = rows.find((row) => !applicable.has(row.definitionId));
    if (!stale) {
      return;
    }
    const code = definitions.find((definition) => definition.id === stale.definitionId)?.code;
    throw DomainError.validation(
      'ATTRIBUTE_VALUE_INVALID',
      'Характеристики не подходят к новой категории — пришлите attributes',
      { ...(code === undefined ? {} : { code }), reason: 'CATEGORY_CHANGED' },
    );
  }

  private async changeStatus(
    ownerUserId: string,
    productId: string,
    next: ProductStatus,
    allowedFrom: readonly ProductStatus[],
  ): Promise<ProductWithVariants> {
    const shop = await this.shops.getMyShop(ownerUserId);
    const product = await this.products.findByShopAndId(shop.id, productId);
    if (!product) {
      throw DomainError.notFound('PRODUCT_NOT_FOUND', 'Товар не найден');
    }
    if (product.status === next) {
      return product;
    }
    if (!allowedFrom.includes(product.status)) {
      throw DomainError.precondition(
        'INVALID_STATUS_TRANSITION',
        `Нельзя перевести товар из ${product.status} в ${next}`,
      );
    }

    const updated = await this.uow.run(async (tx) => {
      const result = await this.products.setStatus(shop.id, productId, next, tx);
      if (!result) {
        throw DomainError.notFound('PRODUCT_NOT_FOUND', 'Товар не найден');
      }
      return result;
    });

    // Статус входит в проекцию поиска; модель не вызываем.
    await this.applySearch(shop.id, productId, false);
    return updated;
  }

  async adjustStock(
    ownerUserId: string,
    productId: string,
    variantId: string,
    body: AdjustStockBody,
  ): Promise<ProductVariant> {
    const shop = await this.shops.getMyShop(ownerUserId);
    const product = await this.products.findByShopAndId(shop.id, productId);
    if (!product) {
      throw DomainError.notFound('PRODUCT_NOT_FOUND', 'Товар не найден');
    }
    if (!product.variants.some((variant) => variant.id === variantId)) {
      throw DomainError.notFound('VARIANT_NOT_FOUND', 'Вариант не найден');
    }

    const variant = await this.uow.run(async (tx) => {
      return this.stock.adjustStock(
        variantId,
        { stockQty: body.stockQty, note: body.note ?? null },
        tx,
      );
    });

    // Наличие меняется без модели: обновляем проекцию, задачу не ставим (§7.3.1).
    await this.applySearch(shop.id, productId, false);
    return variant;
  }

  /** После commit: `search` получает снимок и сам решает про задачу. */
  private async applySearch(
    shopId: string,
    productId: string,
    requestEmbedding: boolean,
  ): Promise<void> {
    try {
      const product = await this.products.findByShopAndId(shopId, productId);
      if (!product) {
        return;
      }
      const category = await this.categories.findById(product.categoryId);
      if (!category) {
        return;
      }
      const attributes = await this.taxonomy.findJoinedRows([productId]);
      await this.projection.apply(
        toSearchSnapshot(
          product,
          category.path,
          category.name,
          toSearchAttributes(attributes.get(productId) ?? []),
        ),
        { requestEmbedding },
      );
    } catch (error) {
      this.logger.warn(
        `Не удалось обновить проекцию поиска товара ${productId}: ${String(error)}`,
      );
    }
  }

  /**
   * Галерея собирается из загруженных файлов (id из `media`) и внешних ссылок:
   * media идут первыми, позиции и обложка — по порядку. `catalog` не читает
   * `media.*`, URL приходят через публичный API модуля (MVP §4).
   */
  private async resolveImages(
    ownerUserId: string,
    input: {
      readonly imageMediaIds?: readonly string[] | undefined;
      readonly imageUrls?: readonly string[] | undefined;
    },
  ): Promise<ProductImageData[]> {
    const mediaIds = [...new Set(input.imageMediaIds ?? [])];
    const externalUrls = input.imageUrls ?? [];

    if (mediaIds.length + externalUrls.length > MAX_PRODUCT_IMAGES) {
      throw DomainError.validation('TOO_MANY_IMAGES', `Фотографий не больше ${MAX_PRODUCT_IMAGES}`);
    }

    if (mediaIds.length > 0) {
      await this.media.assertAttachable(ownerUserId, mediaIds);
    }
    const publicUrls = await this.media.getPublicUrls(mediaIds);

    const images: ProductImageData[] = [];
    for (const [index, mediaId] of mediaIds.entries()) {
      const urls = publicUrls.get(mediaId);
      if (!urls) {
        throw DomainError.validation('MEDIA_NOT_READY', 'Файл ещё не обработан', { mediaId });
      }
      images.push({
        mediaId,
        externalUrl: null,
        url: urls.full,
        cardUrl: urls.card,
        thumbUrl: urls.thumb,
        position: index,
        isCover: index === 0,
        alt: null,
      });
    }

    for (const [offset, url] of externalUrls.entries()) {
      const position = mediaIds.length + offset;
      images.push({
        mediaId: null,
        externalUrl: url,
        url,
        cardUrl: url,
        thumbUrl: url,
        position,
        isCover: position === 0,
        alt: null,
      });
    }

    return images;
  }
}

/** Вариант из PATCH → данные полной замены. Остаток у существующих меняется отдельно. */
function toSyncVariant(variant: NonNullable<UpdateProductBody['variants']>[number]): SyncVariantData {
  return {
    id: variant.id,
    title: variant.title,
    attributes: variant.attributes,
    axisValues: normalizeVariantAxes(variant.axisValues),
    sku: normalizeVariantSku(variant.sku),
    imageMediaId: variant.imageMediaId ?? null,
    priceMinor: variant.priceMinor,
    stockQty: variant.stockQty,
    isDefault: variant.isDefault,
    leadTimeDays: variant.leadTimeDays,
  };
}

/**
 * Остатки, которые надо провести через `StockRepository` (с `StockMovement`).
 * Для новых вариантов остаток задаётся при создании.
 */
function collectStockChanges(
  current: ProductWithVariants,
  variants: UpdateProductBody['variants'],
): { readonly variantId: string; readonly stockQty: number | null }[] {
  if (variants === undefined) {
    return [];
  }

  const changes: { variantId: string; stockQty: number | null }[] = [];
  for (const variant of variants) {
    if (variant.id === undefined || variant.stockQty === undefined) {
      continue;
    }
    const existing = current.variants.find((row) => row.id === variant.id);
    if (!existing) {
      // Неизвестный id отдаст `syncVariants` как `404 VARIANT_NOT_FOUND`.
      continue;
    }
    if (existing.stockQty !== variant.stockQty) {
      changes.push({ variantId: variant.id, stockQty: variant.stockQty });
    }
  }
  return changes;
}

/**
 * Меняет ли правка документ эмбеддинга (§7.2). Цена, остаток, `isDefault`,
 * `leadTimeDays` и галерея в документ не входят — задача не создаётся.
 */
function isDocumentChanged(current: ProductWithVariants, body: UpdateProductBody): boolean {
  if (body.title !== undefined && body.title !== current.title) {
    return true;
  }
  if (body.description !== undefined && body.description !== current.description) {
    return true;
  }
  if (body.categoryId !== undefined && body.categoryId !== current.categoryId) {
    return true;
  }
  if (body.materials !== undefined && !sameList(body.materials, current.materials)) {
    return true;
  }
  if (body.tags !== undefined && !sameList(body.tags, current.tags)) {
    return true;
  }

  if (body.variants !== undefined) {
    const active = current.variants.filter((variant) => variant.isActive);
    if (body.variants.length !== active.length) {
      return true;
    }

    for (const variant of body.variants) {
      if (variant.id === undefined) {
        return true;
      }
      const existing = current.variants.find((row) => row.id === variant.id);
      if (!existing || !existing.isActive) {
        return true;
      }
      if (existing.title !== variant.title) {
        return true;
      }
      if (!sameAttributes(existing.attributes, variant.attributes)) {
        return true;
      }
      if (!sameAttributes(existing.axisValues, variant.axisValues)) {
        return true;
      }
    }
  }

  return false;
}

function sameList(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length && left.every((value, index) => value === right[index]);
}

/**
 * Существенная правка опубликованного товара (карта §5.2, этап 2.2): категория,
 * название, материалы или фото. Описание и цены автопроверку не запускают.
 */
function isSignificantEdit(current: ProductWithVariants, body: UpdateProductBody): boolean {
  if (body.categoryId !== undefined && body.categoryId !== current.categoryId) {
    return true;
  }
  if (body.title !== undefined && body.title !== current.title) {
    return true;
  }
  if (body.materials !== undefined && !sameList(body.materials, current.materials)) {
    return true;
  }
  return body.imageUrls !== undefined || body.imageMediaIds !== undefined;
}

function sameAttributes(
  left: Readonly<Record<string, string>>,
  right: Readonly<Record<string, string>>,
): boolean {
  const leftEntries = Object.entries(left);
  const rightEntries = Object.entries(right);
  if (leftEntries.length !== rightEntries.length) {
    return false;
  }
  return leftEntries.every(([key, value]) => right[key] === value);
}

/** Ровно один вариант по умолчанию: если продавец не выбрал — первый. */
function normalizeVariants(variants: readonly CreateVariantBody[]): CreateVariantData[] {
  const hasExplicitDefault = variants.some((variant) => variant.isDefault === true);

  return variants.map((variant, index) => ({
    title: variant.title,
    attributes: variant.attributes,
    axisValues: normalizeVariantAxes(variant.axisValues),
    sku: normalizeVariantSku(variant.sku),
    imageMediaId: variant.imageMediaId ?? null,
    priceMinor: variant.priceMinor,
    stockQty: variant.stockQty,
    isDefault: hasExplicitDefault ? variant.isDefault === true : index === 0,
    leadTimeDays: variant.leadTimeDays ?? null,
  }));
}

/** Название копии: « (копия)» с обрезкой базы, чтобы уложиться в лимит схемы (160). */
function copyTitle(title: string): string {
  const maxBase = MAX_PRODUCT_TITLE - COPY_TITLE_SUFFIX.length;
  const base = title.length > maxBase ? title.slice(0, maxBase).trimEnd() : title;
  return `${base}${COPY_TITLE_SUFFIX}`;
}


/** Поля режима наличия в теле запроса: `undefined` — не менять, `null` — очистить. */
interface AvailabilityBody {
  readonly availabilityMode?: ProductAvailabilityMode;
  readonly productionDaysMin?: number | null;
  readonly productionDaysMax?: number | null;
  readonly preorderShipDate?: string | null;
  readonly editionSize?: number | null;
  readonly editionNumber?: number | null;
}

/** Товар без настроек продаётся «в наличии» (этап 2.1). */
const DEFAULT_AVAILABILITY: AvailabilityFields = {
  availabilityMode: 'IN_STOCK',
  productionDaysMin: null,
  productionDaysMax: null,
  preorderShipDate: null,
  editionSize: null,
  editionNumber: null,
};

function currentAvailability(product: ProductWithVariants): AvailabilityFields {
  return {
    availabilityMode: product.availabilityMode,
    productionDaysMin: product.productionDaysMin,
    productionDaysMax: product.productionDaysMax,
    preorderShipDate: product.preorderShipDate,
    editionSize: product.editionSize,
    editionNumber: product.editionNumber,
  };
}

/** Копия наследует режим, но номер экземпляра у неё свой (нумерация не клонируется). */
function availabilityForCopy(product: ProductWithVariants): AvailabilityFields {
  return { ...currentAvailability(product), editionNumber: null };
}

/**
 * Остатки активных вариантов после правки: для проверки `ONE_OF_A_KIND`.
 * Существующий вариант без `stockQty` в запросе сохраняет текущий остаток,
 * новый — считается безлимитным (так же его создаст репозиторий).
 */
function mergedVariantsStock(
  current: ProductWithVariants,
  incoming:
    | readonly { readonly id?: string; readonly stockQty?: number | null }[]
    | undefined,
): AvailabilityVariant[] {
  if (incoming === undefined) {
    return current.variants.map((variant) => ({
      stockQty: variant.stockQty,
      reservedQty: variant.reservedQty,
      isActive: variant.isActive,
    }));
  }
  return incoming.map((variant) => {
    const existing =
      variant.id === undefined ? undefined : current.variants.find((row) => row.id === variant.id);
    return {
      stockQty: variant.stockQty !== undefined ? variant.stockQty : (existing?.stockQty ?? null),
      reservedQty: existing?.reservedQty ?? 0,
      isActive: true,
    };
  });
}


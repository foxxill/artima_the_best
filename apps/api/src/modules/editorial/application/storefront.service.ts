import { Injectable } from '@nestjs/common';
import { DomainError } from '../../../shared/kernel/errors/domain-error.js';
import {
  CatalogService,
  type CategoryNode,
  type ProductListItem,
} from '../../catalog/index.js';
import {
  BrandDirectoryService,
  ShopsService,
  isShopStorefrontVisible,
  toPublicShop,
  type BrandDirectoryItem,
  type PublicShop,
} from '../../shops/index.js';
import {
  toCollectionSummary,
  type CollectionSummary,
  type CollectionWithItems,
} from '../domain/collection.entity.js';
import { CollectionRepository } from '../domain/collection.repository.js';
import {
  isSlotActive,
  normalizeSlotInputs,
  type CreateStorefrontSlotData,
  type StorefrontPlace,
  type StorefrontSlot,
  type StorefrontSlotInput,
  type StorefrontSlotSource,
  type StorefrontSlotTarget,
} from '../domain/storefront.entity.js';
import { StorefrontRepository } from '../domain/storefront.repository.js';
import { EditorialService } from './editorial.service.js';

/** Сколько новинок показывает фолбэк главной (`PUB-01`). */
export const HOME_FALLBACK_PRODUCTS = 5;
/** Сколько новых брендов показывает фолбэк главной (`PUB-14`). */
export const HOME_FALLBACK_BRANDS = 3;
/** Сколько подборок показывает фолбэк главной (`PUB-15`). */
export const HOME_FALLBACK_COLLECTIONS = 3;

/** Объект слота, разрешённый для витрины: скрытые и недоступные выпадают. */
export type HomeSlotTargetView =
  | { readonly type: 'COLLECTION'; readonly collection: CollectionSummary }
  | { readonly type: 'PRODUCT'; readonly product: ProductListItem }
  | { readonly type: 'BRAND'; readonly brand: PublicShop }
  | { readonly type: 'CATEGORY'; readonly category: { readonly slug: string; readonly name: string } };

/** Слот главной (`PUB-01`, этап 4.6): порядок задаёт `position`. */
export interface HomeSlotView {
  readonly id: string;
  readonly position: number;
  readonly source: StorefrontSlotSource;
  readonly title: string | null;
  readonly startsAt: Date | null;
  readonly endsAt: Date | null;
  readonly target: HomeSlotTargetView;
}

/** Фолбэк главной (`PUB-01`): новинки, новые бренды и подборки, когда слотов нет. */
export interface HomeFallbackView {
  readonly newProducts: readonly ProductListItem[];
  readonly newBrands: readonly BrandDirectoryItem[];
  readonly collections: readonly CollectionSummary[];
}

/** Ответ `GET /api/home`: слоты редакции и фолбэк. */
export interface HomeView {
  readonly slots: readonly HomeSlotView[];
  readonly fallback: HomeFallbackView;
}

/** Слот в админке (`ADM-27`): объект, период и признак активности. */
export interface AdminStorefrontSlotView {
  readonly id: string;
  readonly position: number;
  readonly source: StorefrontSlotSource;
  readonly targetType: StorefrontSlotTarget;
  readonly targetId: string;
  /** Название объекта; `null` — объект недоступен на витрине. */
  readonly targetTitle: string | null;
  readonly title: string | null;
  readonly startsAt: Date | null;
  readonly endsAt: Date | null;
  /** Слот активен: период идёт и объект доступен. */
  readonly isActive: boolean;
}

/** Ответ `GET/PUT /api/admin/storefronts/:place`. */
export interface AdminStorefrontView {
  readonly place: StorefrontPlace;
  readonly categorySlug: string | null;
  readonly slots: readonly AdminStorefrontSlotView[];
}

const EMPTY_FALLBACK: HomeFallbackView = {
  newProducts: [],
  newBrands: [],
  collections: [],
};

/**
 * Витринные слоты (`PUB-01`, `ADM-27`, этап 4.6): главная наполняется из админки без
 * деплоя. Слот ссылается на подборку, товар, бренд или категорию и живёт в периоде;
 * скрытый объект выпадает из выдачи, пустой слот не ломает страницу — включается
 * фолбэк (новинки, новые бренды, подборки). Слоты «продвижение» не создаются (`D-14`).
 */
@Injectable()
export class StorefrontService {
  constructor(
    private readonly storefronts: StorefrontRepository,
    private readonly collections: CollectionRepository,
    private readonly editorial: EditorialService,
    private readonly catalog: CatalogService,
    private readonly shops: ShopsService,
    private readonly brands: BrandDirectoryService,
  ) {}

  /**
   * Главная витрина (`PUB-01`): активные слоты по порядку; недоступный объект выпадает.
   * Если слотов не осталось — фолбэк, чтобы страница оставалась наполненной.
   */
  async getHome(now: Date = new Date()): Promise<HomeView> {
    const rows = await this.storefronts.listByPlace('HOME', null);
    const active = rows.filter((slot) => isSlotActive(slot, now));
    const slots = await this.resolveSlots(active, now);
    const fallback = slots.length === 0 ? await this.buildFallback(now) : EMPTY_FALLBACK;
    return { slots, fallback };
  }

  /** Слоты места для админки: все записи, включая неактивные по периоду. */
  async getAdmin(
    place: StorefrontPlace,
    categorySlug: string | null,
    now: Date = new Date(),
  ): Promise<AdminStorefrontView> {
    const slug = await this.resolvePlaceCategory(place, categorySlug);
    const rows = await this.storefronts.listByPlace(place, slug);
    return this.toAdminView(place, slug, rows, now);
  }

  /**
   * Полная замена слотов места (`PUT /api/admin/storefronts/:place`): порядок массива =
   * порядок блоков. Источник `PROMO`/`AUTO` — `422 SLOT_SOURCE_INVALID` (`D-14`),
   * недоступный объект — `422 SLOT_TARGET_UNAVAILABLE`.
   */
  async replace(
    place: StorefrontPlace,
    categorySlug: string | null,
    inputs: readonly StorefrontSlotInput[],
    actorUserId: string,
    now: Date = new Date(),
  ): Promise<AdminStorefrontView> {
    const slug = await this.resolvePlaceCategory(place, categorySlug);
    const normalized = normalizeSlotInputs(inputs);
    await this.assertTargetsAvailable(normalized);
    const data: CreateStorefrontSlotData[] = normalized.map((input, position) => ({
      ...input,
      place,
      categorySlug: slug,
      position,
      createdByUserId: actorUserId,
    }));
    const saved = await this.storefronts.replacePlace(place, slug, data);
    return this.toAdminView(place, slug, saved, now);
  }

  /** Раздел места: у `HOME` его нет, у `CATEGORY` — обязательный и существующий. */
  private async resolvePlaceCategory(
    place: StorefrontPlace,
    categorySlug: string | null,
  ): Promise<string | null> {
    if (place === 'HOME') {
      return null;
    }
    const slug = categorySlug?.trim() ?? '';
    if (slug.length === 0) {
      throw DomainError.validation(
        'VALIDATION_ERROR',
        'Для места «категория» нужен параметр category',
      );
    }
    const categories = await this.catalog.listCategories();
    if (!findCategory(categories, slug)) {
      throw DomainError.notFound('CATEGORY_NOT_FOUND', 'Категория не найдена');
    }
    return slug;
  }

  /** Слоты → публичные блоки: недоступный объект выпадает, порядок сохраняется. */
  private async resolveSlots(
    slots: readonly StorefrontSlot[],
    now: Date,
  ): Promise<HomeSlotView[]> {
    if (slots.length === 0) {
      return [];
    }
    const productIds = slots.filter((slot) => slot.targetType === 'PRODUCT').map((s) => s.targetId);
    const brandIds = slots.filter((slot) => slot.targetType === 'BRAND').map((s) => s.targetId);
    const collectionIds = slots
      .filter((slot) => slot.targetType === 'COLLECTION')
      .map((s) => s.targetId);
    const categorySlugs = slots
      .filter((slot) => slot.targetType === 'CATEGORY')
      .map((s) => s.targetId);

    const [products, shops, collections, categories] = await Promise.all([
      productIds.length > 0 ? this.catalog.getListItemsByIds(productIds) : Promise.resolve([]),
      brandIds.length > 0 ? this.shops.getShopsByIds(brandIds) : Promise.resolve([]),
      this.collectionSummaries(collectionIds),
      categorySlugs.length > 0 ? this.catalog.listCategories() : Promise.resolve([]),
    ]);
    const productsById = new Map(products.map((item) => [item.id, item]));
    const brandsById = new Map(
      shops
        .filter((shop) => !shop.isHidden && isShopStorefrontVisible(shop))
        .map((shop) => [shop.id, toPublicShop(shop, now)]),
    );
    const categoriesBySlug = new Map<string, { readonly slug: string; readonly name: string }>();
    for (const slug of categorySlugs) {
      const node = findCategory(categories, slug);
      if (node) {
        categoriesBySlug.set(slug, { slug: node.slug, name: node.name });
      }
    }

    const views: HomeSlotView[] = [];
    for (const slot of slots) {
      const target = resolveTarget(slot, productsById, brandsById, collections, categoriesBySlug);
      if (!target) {
        continue;
      }
      views.push({
        id: slot.id,
        position: slot.position,
        source: slot.source,
        title: slot.title,
        startsAt: slot.startsAt,
        endsAt: slot.endsAt,
        target,
      });
    }
    return views;
  }

  /** Сводки опубликованных подборок с обложкой: черновик в слот не попадает. */
  private async collectionSummaries(
    ids: readonly string[],
  ): Promise<Map<string, CollectionSummary>> {
    const unique = [...new Set(ids)];
    if (unique.length === 0) {
      return new Map();
    }
    const rows = await Promise.all(unique.map((id) => this.collections.findById(id)));
    const published = rows.filter(
      (row): row is CollectionWithItems => row !== null && row.status === 'PUBLISHED',
    );
    if (published.length === 0) {
      return new Map();
    }
    const items = await this.catalog.getListItemsByIds(
      published.flatMap((row) => row.items.map((item) => item.productId)),
    );
    const itemsById = new Map(items.map((item) => [item.id, item]));
    const summaries = new Map<string, CollectionSummary>();
    for (const row of published) {
      const visible = row.items
        .map((item) => itemsById.get(item.productId))
        .filter((item): item is ProductListItem => item !== undefined);
      summaries.set(row.id, {
        ...toCollectionSummary(row),
        coverUrl: visible[0]?.imageUrls[0] ?? null,
      });
    }
    return summaries;
  }

  /** Фолбэк главной: новинки за 30 дней, новые бренды за 90 дней, подборки редакции. */
  private async buildFallback(now: Date): Promise<HomeFallbackView> {
    const [newProducts, newBrands, collections] = await Promise.all([
      this.catalog.listNewProducts({
        sort: 'new',
        inStock: 'false',
        limit: HOME_FALLBACK_PRODUCTS,
        attributes: {},
      }),
      this.brands.listNewBrands(now),
      this.editorial.listPublished(),
    ]);
    return {
      newProducts: newProducts.items.slice(0, HOME_FALLBACK_PRODUCTS),
      newBrands: newBrands.slice(0, HOME_FALLBACK_BRANDS),
      collections: collections.slice(0, HOME_FALLBACK_COLLECTIONS),
    };
  }

  /** Сохранять можно только доступные объекты: скрытый товар или бренд — `422`. */
  private async assertTargetsAvailable(inputs: readonly StorefrontSlotInput[]): Promise<void> {
    const productIds = inputs.filter((i) => i.targetType === 'PRODUCT').map((i) => i.targetId);
    const brandIds = inputs.filter((i) => i.targetType === 'BRAND').map((i) => i.targetId);
    const collectionIds = inputs
      .filter((i) => i.targetType === 'COLLECTION')
      .map((i) => i.targetId);
    const categorySlugs = inputs.filter((i) => i.targetType === 'CATEGORY').map((i) => i.targetId);

    const [products, shops, collections, categories] = await Promise.all([
      productIds.length > 0 ? this.catalog.getListItemsByIds(productIds) : Promise.resolve([]),
      brandIds.length > 0 ? this.shops.getShopsByIds(brandIds) : Promise.resolve([]),
      Promise.all(collectionIds.map((id) => this.collections.findById(id))),
      categorySlugs.length > 0 ? this.catalog.listCategories() : Promise.resolve([]),
    ]);
    const visibleProducts = new Set(products.map((item) => item.id));
    const visibleBrands = new Set(
      shops
        .filter((shop) => !shop.isHidden && isShopStorefrontVisible(shop))
        .map((shop) => shop.id),
    );
    const publishedCollections = new Set(
      collections
        .filter((row): row is CollectionWithItems => row !== null && row.status === 'PUBLISHED')
        .map((row) => row.id),
    );

    for (const input of inputs) {
      const available =
        input.targetType === 'PRODUCT'
          ? visibleProducts.has(input.targetId)
          : input.targetType === 'BRAND'
            ? visibleBrands.has(input.targetId)
            : input.targetType === 'COLLECTION'
              ? publishedCollections.has(input.targetId)
              : findCategory(categories, input.targetId) !== null;
      if (!available) {
        throw DomainError.validation(
          'SLOT_TARGET_UNAVAILABLE',
          'Объект недоступен для слота витрины',
          { targetType: input.targetType, targetId: input.targetId },
        );
      }
    }
  }

  private async toAdminView(
    place: StorefrontPlace,
    categorySlug: string | null,
    rows: readonly StorefrontSlot[],
    now: Date,
  ): Promise<AdminStorefrontView> {
    if (rows.length === 0) {
      return { place, categorySlug, slots: [] };
    }
    const productIds = rows.filter((r) => r.targetType === 'PRODUCT').map((r) => r.targetId);
    const brandIds = rows.filter((r) => r.targetType === 'BRAND').map((r) => r.targetId);
    const collectionIds = rows.filter((r) => r.targetType === 'COLLECTION').map((r) => r.targetId);
    const categorySlugs = rows.filter((r) => r.targetType === 'CATEGORY').map((r) => r.targetId);

    const [products, shops, collections, categories] = await Promise.all([
      productIds.length > 0 ? this.catalog.getListItemsByIds(productIds) : Promise.resolve([]),
      brandIds.length > 0 ? this.shops.getShopsByIds(brandIds) : Promise.resolve([]),
      Promise.all(collectionIds.map((id) => this.collections.findById(id))),
      categorySlugs.length > 0 ? this.catalog.listCategories() : Promise.resolve([]),
    ]);
    const productTitles = new Map(products.map((item) => [item.id, item.title]));
    const brandTitles = new Map(
      shops
        .filter((shop) => !shop.isHidden && isShopStorefrontVisible(shop))
        .map((shop) => [shop.id, shop.name]),
    );
    const collectionTitles = new Map(
      collections
        .filter((row): row is CollectionWithItems => row !== null && row.status === 'PUBLISHED')
        .map((row) => [row.id, row.title]),
    );

    return {
      place,
      categorySlug,
      slots: rows.map((row) => {
        const targetTitle =
          row.targetType === 'PRODUCT'
            ? (productTitles.get(row.targetId) ?? null)
            : row.targetType === 'BRAND'
              ? (brandTitles.get(row.targetId) ?? null)
              : row.targetType === 'COLLECTION'
                ? (collectionTitles.get(row.targetId) ?? null)
                : (findCategory(categories, row.targetId)?.name ?? null);
        return {
          id: row.id,
          position: row.position,
          source: row.source,
          targetType: row.targetType,
          targetId: row.targetId,
          targetTitle,
          title: row.title,
          startsAt: row.startsAt,
          endsAt: row.endsAt,
          isActive: isSlotActive(row, now) && targetTitle !== null,
        };
      }),
    };
  }
}

/** Объект слота в публичной выдаче: недоступный объект даёт `null` и выпадает. */
function resolveTarget(
  slot: StorefrontSlot,
  products: ReadonlyMap<string, ProductListItem>,
  brands: ReadonlyMap<string, PublicShop>,
  collections: ReadonlyMap<string, CollectionSummary>,
  categories: ReadonlyMap<string, { readonly slug: string; readonly name: string }>,
): HomeSlotTargetView | null {
  switch (slot.targetType) {
    case 'PRODUCT': {
      const product = products.get(slot.targetId);
      return product ? { type: 'PRODUCT', product } : null;
    }
    case 'BRAND': {
      const brand = brands.get(slot.targetId);
      return brand ? { type: 'BRAND', brand } : null;
    }
    case 'COLLECTION': {
      const collection = collections.get(slot.targetId);
      return collection ? { type: 'COLLECTION', collection } : null;
    }
    case 'CATEGORY': {
      const category = categories.get(slot.targetId);
      return category ? { type: 'CATEGORY', category } : null;
    }
  }
}

/** Поиск категории по слагу в видимом дереве (корень или подкатегория). */
function findCategory(nodes: readonly CategoryNode[], slug: string): CategoryNode | null {
  for (const node of nodes) {
    if (node.slug === slug) {
      return node;
    }
    const child = findCategory(node.children, slug);
    if (child) {
      return child;
    }
  }
  return null;
}

import { Injectable } from '@nestjs/common';
import {
  EditorialLabelPort,
  type ProductEditorialBadge,
} from '../../../shared/kernel/editorial/editorial-label.port.js';
import { DomainError, isDomainError } from '../../../shared/kernel/errors/domain-error.js';
import {
  DeliveryEstimator,
  type DeliveryEstimate,
} from '../../../shared/kernel/logistics/delivery-estimate.js';
import type { DbTransaction } from '../../../shared/kernel/persistence/transaction.js';
import { err, ok, type Result } from '../../../shared/kernel/result.js';
import { SearchProjection } from '../../search/index.js';
import type { BrandPublicInfo, Shop } from '../../shops/index.js';
import { BrandPublicService, ShopsService } from '../../shops/index.js';
import {
  isShopStorefrontVisible,
  shopVacationWindow,
} from '../../shops/index.js';
import type { Category, CategoryNode } from '../domain/category.entity.js';
import { buildCategoryTree, visibleCategories } from '../domain/category.entity.js';
import { CategoryRepository } from '../domain/category.repository.js';
import {
  buildAttributeFilters,
  type AttributeFilter,
} from '../domain/attribute-filter.js';
import { decodeListingCursor } from '../domain/listing-cursor.js';
import type {
  ListingAttributeFacetRow,
  ListingBrandFacet,
  ListingFacetsRaw,
} from '../domain/listing-facets.js';
import {
  describeAvailability,
  shipDateRange,
  type ProductAvailabilityView,
} from '../domain/availability.js';
import {
  describeProductAttributes,
  type AttributeValueType,
  type DescribedAttribute,
} from '../domain/product-attributes.js';
import {
  archivePath,
  describeProductGone,
  isArchiveVisible,
  isProductSold,
} from '../domain/product-lifecycle.js';
import type {
  ProductAvailabilityMode,
  ProductListItem,
  ProductListQuery,
  ProductListRow,
  ProductPage,
  ProductWithVariants,
  SellableVariant,
} from '../domain/product.entity.js';
import { ProductRepository, type SitemapProductEntry } from '../domain/product.repository.js';
import { TaxonomyRepository } from '../domain/taxonomy.repository.js';
import { MAX_VARIANTS_PER_ORDER_ITEM } from '../domain/slug.js';
import type { ReserveItem, SessionReservation } from '../domain/stock.entity.js';
import { StockRepository } from '../domain/stock.repository.js';
import type { ListProductsQueryBody } from './dto/list-products.query.js';
import type { ListingsQueryBody } from './dto/listings.query.js';
import { toSearchAttributes, toSearchSnapshot } from './product-search-snapshot.js';

export interface ProductCard {
  readonly product: ProductWithVariants;
  readonly category: Category;
  readonly shop: Shop;
  /** Характеристики уже разрешены на сервере: витрина не повторяет правило наследования. */
  readonly attributes: readonly DescribedAttribute[];
  /** Наличие и сроки (этап 2.1): остаток, дата отправки, подпись и бейдж. */
  readonly availability: ProductAvailabilityView;
  /** Расчётная дата доставки (`PDP-06`, этап 4.3): порт логистики, пока заглушка `ST-16`. */
  readonly delivery: DeliveryEstimate;
  /** Юрлицо продавца, страна и значок проверки бренда (`PDP-02`, `BRD-12`). */
  readonly brand: BrandPublicInfo;
}

/** Товар, который бренд вручную вернул в наличие (лента уведомлений, этап 4). */
export interface RestockedProduct {
  readonly product: ProductListItem;
  readonly restockedAt: Date;
}

/** Архивная карточка (`PUB-30`, этап 2.5): проданный или снятый с продажи товар. */
export interface ArchiveCard {
  readonly product: ProductWithVariants;
  readonly category: Category;
  /** Бренд показывается, только если он активен и не скрыт (`SYS-02`). */
  readonly shop: Shop | null;
  readonly sold: boolean;
  readonly archivePath: string;
}

/** Опции характеристики со счётчиками: панель фильтров листинга (этап 4.2). */
export interface ListingAttributeFacet {
  readonly code: string;
  readonly name: string;
  readonly type: AttributeValueType;
  readonly options: readonly {
    readonly slug: string;
    readonly name: string;
    readonly count: number;
  }[];
}

/** Фасеты листинга (этап 4.2): подписи и города уже разрешены сервером. */
export interface ListingFacets {
  readonly categories: readonly {
    readonly slug: string;
    readonly name: string;
    readonly count: number;
  }[];
  readonly brands: readonly {
    readonly slug: string;
    readonly name: string;
    readonly city: string | null;
    readonly count: number;
  }[];
  readonly cities: readonly { readonly city: string; readonly count: number }[];
  readonly availability: readonly {
    readonly mode: ProductAvailabilityMode;
    readonly count: number;
  }[];
  readonly leadDays: readonly { readonly maxDays: number | null; readonly count: number }[];
  readonly attributes: readonly ListingAttributeFacet[];
}

/** Ответ `GET /api/listings` (этап 4.2): выдача, счётчик и фасеты одним запросом. */
export interface ListingPage {
  readonly items: readonly ProductListItem[];
  readonly nextCursor: string | null;
  readonly total: number;
  readonly facets: ListingFacets;
}

const EMPTY_LISTING_FACETS: ListingFacets = {
  categories: [],
  brands: [],
  cities: [],
  availability: [],
  leadDays: [],
  attributes: [],
};

/** Во сколько раз больше движений остатка читаем, чтобы после схлопывания по товару хватило. */
const RESTOCK_SCAN_FACTOR = 4;

/** Окно «Новинок» (`PUB-13`, `CAT-13`, этап 4.5): товары, опубликованные за 30 дней. */
export const NEW_PRODUCTS_WINDOW_DAYS = 30;

const DAY_MS = 24 * 60 * 60 * 1000;

/** Дополнительные условия листинга, не приходящие из query. */
export interface ListingOptions {
  /** Окно публикации: «Новинки» передают дату `now - 30 дней`. */
  readonly publishedSince?: Date;
}

/** Публичный API модуля `catalog` (MVP §4). */
@Injectable()
export class CatalogService {
  constructor(
    private readonly products: ProductRepository,
    private readonly categories: CategoryRepository,
    private readonly taxonomy: TaxonomyRepository,
    private readonly stock: StockRepository,
    private readonly shops: ShopsService,
    private readonly projection: SearchProjection,
    private readonly brandPublic: BrandPublicService,
    private readonly delivery: DeliveryEstimator,
    private readonly editorialLabels: EditorialLabelPort,
  ) {}

  async listCategories(): Promise<CategoryNode[]> {
    const categories = await this.categories.findAll();
    // Категории — тоже снимок для `search`: фильтр по поддереву не читает `catalog`.
    try {
      await this.projection.applyCategories(
        categories.map((category) => ({
          slug: category.slug,
          path: category.path,
          name: category.name,
          isActive: category.isActive,
          position: category.position,
        })),
      );
    } catch {
      // Витрина категорий не должна падать из-за проекции поиска.
    }
    // Витрина не показывает скрытые разделы и их поддерево (этап 1.2).
    return buildCategoryTree(visibleCategories(categories));
  }

  /**
   * Видимые категории плоским списком и без побочных эффектов проекции поиска:
   * нужны `sitemap.xml` (этап 4.7), где важна только выборка адресов.
   */
  async listVisibleCategories(): Promise<Category[]> {
    const categories = await this.categories.findAll();
    return visibleCategories(categories);
  }

  /**
   * Товары для `sitemap.xml` (этап 4.7): только видимые опубликованные товары
   * перечисленных брендов, свежие по изменению сверху.
   */
  async listSitemapProducts(
    shopIds: readonly string[],
    limit: number,
  ): Promise<SitemapProductEntry[]> {
    if (shopIds.length === 0) {
      return [];
    }
    return this.products.listSitemapEntries(shopIds, limit);
  }

  async listProducts(query: ListProductsQueryBody): Promise<ProductPage> {
    let categoryPath: string | undefined;
    if (query.category) {
      const category = await this.categories.findBySlug(query.category);
      if (!category) {
        throw DomainError.notFound('CATEGORY_NOT_FOUND', 'Категория не найдена');
      }
      categoryPath = category.path;
    }

    const cursor = query.cursor ? decodeListingCursor(query.cursor) : undefined;
    if (query.cursor && !cursor) {
      throw DomainError.validation('INVALID_CURSOR', 'Некорректный курсор страницы');
    }
    if (cursor && cursor.sort !== query.sort) {
      throw DomainError.validation('INVALID_CURSOR', 'Курсор не соответствует сортировке');
    }

    // Витрина мастерской отдаёт 404 тем же правилом, что `GET /api/shops/:slug`.
    // Общий листинг показывает товары только витринных мастерских: их id отдаёт `shops`,
    // поэтому `catalog` не читает чужую таблицу (MVP §4).
    const shopIds = query.shop
      ? [(await this.shops.getShopBySlug(query.shop)).id]
      : await this.shops.listActiveShopIds();

    if (shopIds.length === 0) {
      return { items: [], nextCursor: null };
    }

    const attributes = await this.resolveAttributeFilters(query.attributes);

    const page = await this.products.listPublished({
      ...(categoryPath ? { categoryPath } : {}),
      ...(query.tags && query.tags.length > 0 ? { tags: query.tags } : {}),
      sort: query.sort,
      shopIds,
      ...(query.minPriceMinor !== undefined ? { minPriceMinor: query.minPriceMinor } : {}),
      ...(query.maxPriceMinor !== undefined ? { maxPriceMinor: query.maxPriceMinor } : {}),
      inStock: query.inStock === 'true',
      attributes,
      ...(cursor ? { cursor } : {}),
      limit: query.limit,
    });

    const items = await this.toListItems(page.rows);
    return { items, nextCursor: page.nextCursor };
  }

  /**
   * Листинг витрины (этап 4.2, `CAT-01…CAT-06`): фильтры раздела, бренда, города,
   * наличия, срока отправки, цены и характеристик; сортировки `CAT-04`; счётчик
   * «N товаров» и фасеты для панели фильтров. Любая комбинация воспроизводится по ссылке.
   */
  async listListings(query: ListingsQueryBody, options: ListingOptions = {}): Promise<ListingPage> {
    const categoryPath = await this.resolveListingCategory(query.category, query.sub);

    const cursor = query.cursor ? decodeListingCursor(query.cursor) : undefined;
    if (query.cursor && !cursor) {
      throw DomainError.validation('INVALID_CURSOR', 'Некорректный курсор страницы');
    }
    if (cursor && cursor.sort !== query.sort) {
      throw DomainError.validation('INVALID_CURSOR', 'Курсор не соответствует сортировке');
    }

    const allShopIds = await this.shops.listActiveShopIds();
    const shopIds = await this.resolveListingShopIds(query, allShopIds);
    if (shopIds.length === 0) {
      return { items: [], nextCursor: null, total: 0, facets: EMPTY_LISTING_FACETS };
    }

    const attributes = await this.resolveAttributeFilters(query.attributes);
    const listQuery: ProductListQuery = {
      ...(categoryPath ? { categoryPath } : {}),
      ...(query.tags && query.tags.length > 0 ? { tags: query.tags } : {}),
      sort: query.sort,
      shopIds,
      ...(query.minPriceMinor !== undefined ? { minPriceMinor: query.minPriceMinor } : {}),
      ...(query.maxPriceMinor !== undefined ? { maxPriceMinor: query.maxPriceMinor } : {}),
      inStock: query.inStock === 'true',
      ...(query.availability && query.availability.length > 0
        ? { availabilityModes: query.availability }
        : {}),
      ...(query.maxLeadDays !== undefined ? { maxLeadDays: query.maxLeadDays } : {}),
      attributes,
      ...(options.publishedSince ? { publishedSince: options.publishedSince } : {}),
      ...(cursor ? { cursor } : {}),
      limit: query.limit,
    };

    const [page, total, rawFacets, brandFacets] = await Promise.all([
      this.products.listPublished(listQuery),
      this.products.countPublished(listQuery),
      this.products.facetPublished(listQuery),
      // Фасет бренда считается без фильтра бренда и города: витрина показывает соседние варианты.
      this.products.facetBrands({ ...listQuery, shopIds: allShopIds }),
    ]);

    const items = await this.toListItems(page.rows);
    const facets = await this.buildListingFacets(rawFacets, brandFacets);
    return { items, nextCursor: page.nextCursor, total, facets };
  }

  /**
   * «Новинки» (`PUB-13`, `CAT-13`, этап 4.5): листинг с окном публикации 30 дней и
   * сортировкой «Свежее» по умолчанию. Фильтры, счётчик и фасеты — как у листинга.
   */
  async listNewProducts(query: ListingsQueryBody, now: Date = new Date()): Promise<ListingPage> {
    const publishedSince = new Date(now.getTime() - NEW_PRODUCTS_WINDOW_DAYS * DAY_MS);
    const sort = query.sort === 'recommended' ? 'new' : query.sort;
    return this.listListings({ ...query, sort }, { publishedSince });
  }

  /** Раздел листинга: `sub` уточняет `category`; неизвестная ветка — `404 CATEGORY_NOT_FOUND`. */
  private async resolveListingCategory(
    category: string | undefined,
    sub: string | undefined,
  ): Promise<string | undefined> {
    if (sub) {
      const node = await this.categories.findBySlug(sub);
      if (!node) {
        throw DomainError.notFound('CATEGORY_NOT_FOUND', 'Категория не найдена');
      }
      if (category) {
        const root = await this.categories.findBySlug(category);
        if (!root || !node.path.startsWith(root.path)) {
          throw DomainError.notFound('CATEGORY_NOT_FOUND', 'Категория не найдена');
        }
      }
      return node.path;
    }
    if (category) {
      const root = await this.categories.findBySlug(category);
      if (!root) {
        throw DomainError.notFound('CATEGORY_NOT_FOUND', 'Категория не найдена');
      }
      return root.path;
    }
    return undefined;
  }

  /**
   * Мастерские листинга: бренд (`brand`) и город (`city`) сужают набор витринных
   * мастерских. Город сравнивается без учёта регистра; несовпадение — пустая выдача.
   */
  private async resolveListingShopIds(
    query: ListingsQueryBody,
    allShopIds: readonly string[],
  ): Promise<readonly string[]> {
    if (query.brand) {
      const shop = await this.shops.getShopBySlug(query.brand);
      if (query.city && !sameCity(shop.city, query.city)) {
        return [];
      }
      return [shop.id];
    }
    if (query.city) {
      const city = query.city;
      const shops = await this.shops.listPublicShops();
      return shops.filter((shop) => sameCity(shop.city, city)).map((shop) => shop.id);
    }
    return allShopIds;
  }

  /** Фасеты: подписи брендов и города — из `shops`, опции характеристик — из словаря. */
  private async buildListingFacets(
    raw: ListingFacetsRaw,
    brandFacets: readonly ListingBrandFacet[],
  ): Promise<ListingFacets> {
    const shopIds = brandFacets.map((facet) => facet.shopId);
    const shops = shopIds.length > 0 ? await this.shops.getShopsByIds(shopIds) : [];
    const shopsById = new Map(shops.map((shop) => [shop.id, shop]));

    const brands = brandFacets.flatMap((facet) => {
      const shop = shopsById.get(facet.shopId);
      return shop && isShopStorefrontVisible(shop)
        ? [{ slug: shop.slug, name: shop.name, city: shop.city, count: facet.count }]
        : [];
    });

    const cityCounts = new Map<string, number>();
    for (const brand of brands) {
      if (brand.city) {
        cityCounts.set(brand.city, (cityCounts.get(brand.city) ?? 0) + brand.count);
      }
    }
    const cities = [...cityCounts.entries()]
      .map(([city, count]) => ({ city, count }))
      .sort((left, right) => right.count - left.count || left.city.localeCompare(right.city));

    return {
      categories: raw.categories,
      brands,
      cities,
      availability: raw.availability,
      leadDays: raw.leadDays,
      attributes: await this.buildAttributeFacets(raw.attributes),
    };
  }

  /** Опции характеристик: только активные фильтруемые определения и опции со счётчиком. */
  private async buildAttributeFacets(
    rows: readonly ListingAttributeFacetRow[],
  ): Promise<readonly ListingAttributeFacet[]> {
    if (rows.length === 0) {
      return [];
    }
    const definitions = await this.taxonomy.listDefinitions();
    const counts = new Map<string, Map<string, number>>();
    for (const row of rows) {
      const options = counts.get(row.definitionId) ?? new Map<string, number>();
      options.set(row.optionId, row.count);
      counts.set(row.definitionId, options);
    }

    const facets: ListingAttributeFacet[] = [];
    for (const definition of definitions) {
      if (!definition.isActive || !definition.isFilterable) {
        continue;
      }
      const optionCounts = counts.get(definition.id);
      if (!optionCounts) {
        continue;
      }
      const options = definition.options
        .filter((option) => option.isActive && optionCounts.has(option.id))
        .map((option) => ({
          slug: option.slug,
          name: option.value,
          count: optionCounts.get(option.id) ?? 0,
        }));
      if (options.length === 0) {
        continue;
      }
      facets.push({
        code: definition.code,
        name: definition.name,
        type: definition.type,
        options,
      });
    }
    return facets;
  }

  /** `attr[...]` проверяются по живому словарю: новое определение работает без деплоя. */
  private async resolveAttributeFilters(
    input: Readonly<Record<string, readonly string[]>>,
  ): Promise<AttributeFilter[]> {
    if (Object.keys(input).length === 0) {
      return [];
    }
    const definitions = await this.taxonomy.listDefinitions();
    return buildAttributeFilters(input, definitions);
  }

  /**
   * Видимые товары по списку id в исходном порядке (этап 7 «Демо v1»: редакционные
   * подборки; дальше — избранное и проверка видимости). Невидимое и скрытое
   * отбрасывается, дубли схлопываются.
   */
  async getListItemsByIds(ids: readonly string[]): Promise<ProductListItem[]> {
    const unique = [...new Set(ids)];
    if (unique.length === 0) {
      return [];
    }

    const shopIds = await this.shops.listActiveShopIds();
    if (shopIds.length === 0) {
      return [];
    }

    const rows = await this.products.listPublishedByIds(unique, shopIds);
    const items = await this.toListItems(rows);
    const byId = new Map(items.map((item) => [item.id, item]));
    return unique.flatMap((id) => {
      const item = byId.get(id);
      return item ? [item] : [];
    });
  }

  /**
   * Новинки видимых товаров выбранных мастерских (`publishedAt DESC`): лента
   * подписок покупателя (этап 8 «Демо v1»). Какие мастерские показывать, решает
   * `community`; скрытые отбрасывает `toListItems` на случай гонки.
   */
  async listNewestByShops(shopIds: readonly string[], limit: number): Promise<ProductListItem[]> {
    const unique = [...new Set(shopIds)];
    if (unique.length === 0 || limit <= 0) {
      return [];
    }

    const rows = await this.products.listNewestPublishedByShopIds(unique, limit);
    return this.toListItems(rows);
  }

  /**
   * Ручные пополнения остатка за окно (лента уведомлений, этап 4 «Кабинеты v1»):
   * одно событие на товар — самое свежее, только видимые товары витринных брендов.
   * `ORDER_CANCELLED` не учитывается: отмена чужого заказа не «вернула товар в наличие».
   */
  async listRestockedProducts(since: Date, limit: number): Promise<RestockedProduct[]> {
    if (limit <= 0) {
      return [];
    }

    // Берём с запасом: у одного товара может быть несколько пополнений за окно.
    const rows = await this.stock.listManualRestocks(since, limit * RESTOCK_SCAN_FACTOR);
    if (rows.length === 0) {
      return [];
    }

    const restockedAt = new Map<string, Date>();
    for (const row of rows) {
      if (!restockedAt.has(row.productId)) {
        restockedAt.set(row.productId, row.restockedAt);
      }
    }

    // Видимость товара и бренда проверяет тот же путь, что у витрины.
    const items = await this.getListItemsByIds([...restockedAt.keys()]);
    return items
      .flatMap((product): RestockedProduct[] => {
        const at = restockedAt.get(product.id);
        return at ? [{ product, restockedAt: at }] : [];
      })
      .sort((left, right) => right.restockedAt.getTime() - left.restockedAt.getTime())
      .slice(0, limit);
  }

  /**
   * Строки листинга → элементы витрины. Данные мастерской добавляются публичным
   * API `shops`, а не SQL-джойном (MVP §4).
   */
  private async toListItems(rows: readonly ProductListRow[]): Promise<ProductListItem[]> {
    if (rows.length === 0) {
      return [];
    }

    // Данные мастерской добавляются публичным API `shops`, а не SQL-джойном.
    const shops = await this.shops.getShopsByIds([...new Set(rows.map((row) => row.shopId))]);
    const shopsById = new Map(shops.map((shop) => [shop.id, shop]));

    const items: ProductListItem[] = [];
    for (const listingRow of rows) {
      const shop = shopsById.get(listingRow.shopId);
      // Защита от гонки: мастерскую могли скрыть между двумя запросами.
      if (!shop || !isShopStorefrontVisible(shop)) {
        continue;
      }
      const { categorySlug, categoryName, ...row } = listingRow;
      items.push({
        ...row,
        shopSlug: shop.slug,
        shopName: shop.name,
        category: { slug: categorySlug, name: categoryName },
        editorialLabel: null,
      });
    }

    // Метка «Выбор редакции» (`CAT-08`, этап 4.5): один запрос на всю страницу листинга.
    const labels = await this.editorialBadges(items.map((item) => item.id));
    return labels.size === 0
      ? items
      : items.map((item) => ({ ...item, editorialLabel: labels.get(item.id) ?? null }));
  }

  /** Метки редакции через kernel-порт: сбой порта не должен ломать листинг. */
  private async editorialBadges(
    productIds: readonly string[],
  ): Promise<ReadonlyMap<string, ProductEditorialBadge>> {
    if (productIds.length === 0) {
      return new Map();
    }
    try {
      return await this.editorialLabels.productBadges(productIds, new Date());
    } catch {
      return new Map();
    }
  }

  /** Карточка витрины: магазин проверяется тем же правилом, что и `GET /api/shops/:slug`. */
  async getProduct(shopSlug: string, slug: string): Promise<ProductCard> {
    const shop = await this.shops.getShopBySlug(shopSlug);
    const product = await this.products.findByShopAndSlug(shop.id, slug);
    if (!product) {
      throw DomainError.notFound('PRODUCT_NOT_FOUND', 'Товар не найден');
    }
    return this.buildCard(product, shop);
  }

  /**
   * Карточка по id (`GET /api/products/:id`, этап 4.1): публичный адрес `/p/{slug}-{id}`
   * не несёт slug бренда. Правила витрины бренда те же, что у `getProduct`: скрытый и
   * неопубликованный бренд — `404`, приостановленный — `410 SHOP_SUSPENDED` (`SYS-10`).
   */
  async getProductById(productId: string): Promise<ProductCard> {
    const product = await this.products.findById(productId);
    if (!product) {
      throw DomainError.notFound('PRODUCT_NOT_FOUND', 'Товар не найден');
    }
    const [shop] = await this.shops.getShopsByIds([product.shopId]);
    if (!shop) {
      throw DomainError.notFound('PRODUCT_NOT_FOUND', 'Товар не найден');
    }
    // Витринные правила бренда живут в одном месте — публичный slug проверяется `shops`.
    return this.buildCard(product, await this.shops.getShopBySlug(shop.slug));
  }

  /** Общая сборка карточки: видимость товара, категории и характеристики — одна логика. */
  private async buildCard(product: ProductWithVariants, shop: Shop): Promise<ProductCard> {
    // Недоступный товар — `410 PRODUCT_GONE` (этап 2.5, `SYS-02`): витрина показывает
    // «больше не продаётся», похожие и бренд вместо пустой страницы 404.
    if (
      product.status !== 'PUBLISHED' ||
      product.isHidden ||
      product.moderationHiddenAt !== null
    ) {
      throw DomainError.gone('PRODUCT_GONE', 'Товар больше не продаётся', {
        productId: product.id,
        ...describeProductGone(product),
        shop: { slug: shop.slug, name: shop.name },
      });
    }

    const category = await this.categories.findById(product.categoryId);
    if (!category) {
      throw DomainError.notFound('PRODUCT_NOT_FOUND', 'Товар не найден');
    }
    // Скрытая ветка (этап 1.3): скрытый предок скрывает и карточку товара в поддереве.
    const visible = visibleCategories(await this.categories.findAll());
    if (!visible.some((item) => item.id === category.id)) {
      throw DomainError.notFound('PRODUCT_NOT_FOUND', 'Товар не найден');
    }

    // Значения разрешает сервер (этап 1.4): витрина получает подписи и единицы измерения,
    // а не коды словаря, и не повторяет правило наследования определений.
    const [definitions, joined] = await Promise.all([
      this.taxonomy.listDefinitions(),
      this.taxonomy.findJoinedRows([product.id]),
    ]);
    const attributes = describeProductAttributes(definitions, joined.get(product.id) ?? []);

    const now = new Date();
    const vacation = shopVacationWindow(shop);
    const shipRange = shipDateRange(product, now);
    const brand = await this.brandPublic.getBrandPublicInfo(shop.id);
    return {
      product,
      category,
      shop,
      attributes,
      // Отпуск бренда сдвигает расчётную дату отправки (`PDP-06`, этап 3.6).
      availability: describeAvailability(product, now, vacation),
      // Расчётная доставка (`PDP-06`, этап 4.3): срок изготовления + обработка + транзит.
      delivery: this.delivery.estimate({
        now,
        shipFrom: shipRange.from,
        shipTo: shipRange.to,
        vacation,
      }),
      brand,
    };
  }

  /**
   * Архивная страница (`PUB-30`, этап 2.5): только архивный товар, который был на витрине
   * и не скрыт модератором. Остальное — `404 PRODUCT_NOT_FOUND`.
   */
  async getArchiveCard(productId: string): Promise<ArchiveCard> {
    const product = await this.products.findById(productId);
    if (!product || !isArchiveVisible(product)) {
      throw DomainError.notFound('PRODUCT_NOT_FOUND', 'Товар не найден');
    }
    const category = await this.categories.findById(product.categoryId);
    if (!category) {
      throw DomainError.notFound('PRODUCT_NOT_FOUND', 'Товар не найден');
    }
    const [shop] = await this.shops.getShopsByIds([product.shopId]);
    const visibleShop = shop && isShopStorefrontVisible(shop) ? shop : null;

    return {
      product,
      category,
      shop: visibleShop,
      sold: isProductSold(product),
      archivePath: archivePath(product),
    };
  }

  getSellableVariants(variantIds: readonly string[]): Promise<SellableVariant[]> {
    return this.products.findSellableVariants(variantIds);
  }

  /**
   * Резерв для checkout (этап 6). Один вызов на заказ: повторное резервирование
   * того же `orderId` создаст вторую пару резервов, поэтому идемпотентность
   * обеспечивает `IdempotencyRecord` в `orders`.
   */
  async reserve(
    items: readonly ReserveItem[],
    tx?: DbTransaction,
    ttlMs?: number,
  ): Promise<Result<readonly string[]>> {
    if (items.length === 0) {
      return err(DomainError.validation('EMPTY_RESERVATION', 'Нет позиций для резерва'));
    }

    for (const item of items) {
      if (
        !Number.isInteger(item.qty) ||
        item.qty < 1 ||
        item.qty > MAX_VARIANTS_PER_ORDER_ITEM
      ) {
        return err(
          DomainError.validation('INVALID_QTY', `Количество: 1–${MAX_VARIANTS_PER_ORDER_ITEM}`, {
            variantId: item.variantId,
          }),
        );
      }
    }

    try {
      const productIds = await this.stock.reserve(items, tx, ttlMs);
      return ok(productIds);
    } catch (error) {
      if (isDomainError(error)) {
        return err(error);
      }
      throw error;
    }
  }

  /**
   * Оплата заказа: списание остатка и автоархив проданного единственного экземпляра
   * (`ONE_OF_A_KIND`, этап 2.5) — одной транзакцией. Проекцию поиска обновляет
   * владелец транзакции (`orders`) через `refreshSearch`.
   */
  async commit(orderId: string, tx?: DbTransaction): Promise<readonly string[]> {
    const productIds = await this.stock.commitReservation(orderId, tx);
    if (productIds.length > 0) {
      await this.products.archiveSoldOutOneOfAKind(productIds, tx);
    }
    return productIds;
  }

  async release(orderId: string, tx?: DbTransaction): Promise<readonly string[]> {
    return this.stock.releaseReservation(orderId, tx);
  }

  /** Снятие резервов checkout-сессии (этап 6.3): отмена, истечение, передача заказу. */
  async releaseSessionReservations(
    checkoutSessionId: string,
    tx?: DbTransaction,
  ): Promise<readonly string[]> {
    const productIds = await this.stock.releaseSessionReservations(checkoutSessionId, tx);
    if (!tx && productIds.length > 0) {
      await this.refreshSearch(productIds).catch(() => undefined);
    }
    return productIds;
  }

  /** Резервы сессии для `GET /api/checkout/session/review` (этап 6.3). */
  listSessionReservations(checkoutSessionId: string): Promise<SessionReservation[]> {
    return this.stock.listSessionReservations(checkoutSessionId);
  }

  /** Отмена оплаченного заказа: вернуть остаток и уменьшить `salesCount`. */
  async restock(orderId: string, tx?: DbTransaction): Promise<readonly string[]> {
    return this.stock.restock(orderId, tx);
  }

  /**
   * Страховка от потерянных резервов: освобождает истёкшие `ACTIVE`-резервы.
   * Заказы отменяет `orders`; сюда попадают только «осиротевшие» строки.
   */
  async releaseExpiredReservations(limit = 100, tx?: DbTransaction): Promise<number> {
    const productIds = await this.stock.releaseExpiredReservations(limit, tx);
    if (!tx) {
      await this.refreshSearch(productIds);
    }
    return productIds.length;
  }

  /**
   * Публичный post-commit шаг: обновить `search.ProductSearchDoc` снимками товаров.
   * Вызывается владельцем транзакции после её завершения.
   */
  async refreshSearch(productIds: readonly string[]): Promise<void> {
    const unique = [...new Set(productIds)];
    if (unique.length === 0) {
      return;
    }

    const products = await this.products.findByIds(unique);
    const attributesByProduct = await this.taxonomy.findJoinedRows(unique);
    const categoryPaths = new Map<string, { path: string; title: string }>();
    for (const product of products) {
      let categoryInfo = categoryPaths.get(product.categoryId);
      if (categoryInfo === undefined) {
        const category = await this.categories.findById(product.categoryId);
        categoryInfo = { path: category?.path ?? '', title: category?.name ?? '' };
        categoryPaths.set(product.categoryId, categoryInfo);
      }
      try {
        await this.projection.apply(
          toSearchSnapshot(
            product,
            categoryInfo.path,
            categoryInfo.title,
            toSearchAttributes(attributesByProduct.get(product.id) ?? []),
          ),
          { requestEmbedding: false },
        );
      } catch {
        // Проекция не должна ломать stock-команду; backfill восстановит.
      }
    }
  }
}

/** Город бренда без учёта регистра и лишних пробелов: `Пермь` = `пермь `. */
function sameCity(shopCity: string | null, requested: string): boolean {
  if (shopCity === null) {
    return false;
  }
  return shopCity.trim().toLowerCase() === requested.trim().toLowerCase();
}

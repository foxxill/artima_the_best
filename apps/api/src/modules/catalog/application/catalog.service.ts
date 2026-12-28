import { Injectable } from '@nestjs/common';
import { DomainError, isDomainError } from '../../../shared/kernel/errors/domain-error.js';
import type { DbTransaction } from '../../../shared/kernel/persistence/transaction.js';
import { err, ok, type Result } from '../../../shared/kernel/result.js';
import { SearchProjection } from '../../search/index.js';
import type { Shop } from '../../shops/index.js';
import { ShopsService } from '../../shops/index.js';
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
import {
  describeAvailability,
  type ProductAvailabilityView,
} from '../domain/availability.js';
import {
  describeProductAttributes,
  type DescribedAttribute,
} from '../domain/product-attributes.js';
import {
  archivePath,
  describeProductGone,
  isArchiveVisible,
  isProductSold,
} from '../domain/product-lifecycle.js';
import type {
  ProductListItem,
  ProductListRow,
  ProductPage,
  ProductWithVariants,
  SellableVariant,
} from '../domain/product.entity.js';
import { ProductRepository } from '../domain/product.repository.js';
import { TaxonomyRepository } from '../domain/taxonomy.repository.js';
import { MAX_VARIANTS_PER_ORDER_ITEM } from '../domain/slug.js';
import type { ReserveItem } from '../domain/stock.entity.js';
import { StockRepository } from '../domain/stock.repository.js';
import type { ListProductsQueryBody } from './dto/list-products.query.js';
import { toSearchSnapshot } from './product-search-snapshot.js';

export interface ProductCard {
  readonly product: ProductWithVariants;
  readonly category: Category;
  readonly shop: Shop;
  /** Характеристики уже разрешены на сервере: витрина не повторяет правило наследования. */
  readonly attributes: readonly DescribedAttribute[];
  /** Наличие и сроки (этап 2.1): остаток, дата отправки, подпись и бейдж. */
  readonly availability: ProductAvailabilityView;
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

/** Во сколько раз больше движений остатка читаем, чтобы после схлопывания по товару хватило. */
const RESTOCK_SCAN_FACTOR = 4;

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
      });
    }

    return items;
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
    return {
      product,
      category,
      shop,
      attributes,
      // Отпуск бренда сдвигает расчётную дату отправки (`PDP-06`, этап 3.6).
      availability: describeAvailability(product, now, shopVacationWindow(shop)),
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
          toSearchSnapshot(product, categoryInfo.path, categoryInfo.title),
          { requestEmbedding: false },
        );
      } catch {
        // Проекция не должна ломать stock-команду; backfill восстановит.
      }
    }
  }
}

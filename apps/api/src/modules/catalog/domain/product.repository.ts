import type { DbTransaction } from '../../../shared/kernel/persistence/transaction.js';
import type { BrandProductStats } from '../../../shared/kernel/catalog/brand-catalog.port.js';
import type { ProductAttributeRow } from './product-attributes.js';
import type { QualityIssue } from './listing-quality.js';
import type {
  ListingBrandFacet,
  ListingFacetsRaw,
} from './listing-facets.js';
import type { ModerationAction, ModerationFieldReasons } from './moderation-queue.js';
import type {
  BrandCategoryRow,
  ProductAvailabilityMode,
  ProductListPage,
  ProductListQuery,
  ProductListRow,
  ProductModerationEvent,
  ProductReviewState,
  ProductStatus,
  ProductVariant,
  ProductWithVariants,
  SellableVariant,
} from './product.entity.js';

export interface CreateVariantData {
  readonly title: string;
  readonly attributes: Readonly<Record<string, string>>;
  /** Оси варианта (этап 2.4): `{ "Цвет": "Белый" }`; пусто — вариант без осей. */
  readonly axisValues: Readonly<Record<string, string>>;
  /** Артикул бренда (этап 2.4): уникален в пределах бренда, `null` — не задан. */
  readonly sku: string | null;
  /** Фото варианта (этап 2.4): файл `media` из галереи товара. */
  readonly imageMediaId: string | null;
  readonly priceMinor: number;
  readonly stockQty: number | null;
  readonly isDefault: boolean;
  readonly leadTimeDays: number | null;
  /** При копировании товара сохраняем активность варианта; по умолчанию — активный. */
  readonly isActive?: boolean;
}

/** Источник галереи для копирования товара: файл `media` или внешняя ссылка. */
export interface ProductImageSource {
  readonly mediaId: string | null;
  readonly externalUrl: string | null;
  readonly position: number;
  readonly isCover: boolean;
  readonly alt: string | null;
}

/**
 * Строка галереи. `url` — уже разрешённый публичный адрес: из `media` для загруженного
 * файла или внешняя ссылка. `Product.imageUrls` — проекция в этом же порядке.
 */
export interface ProductImageData {
  readonly mediaId: string | null;
  readonly externalUrl: string | null;
  /** Полный URL: карточка товара. */
  readonly url: string;
  /** Облегчённая проекция для сетки каталога. */
  readonly cardUrl: string;
  /** Миниатюра для компактных блоков. */
  readonly thumbUrl: string;
  readonly position: number;
  readonly isCover: boolean;
  readonly alt: string | null;
}

export interface CreateProductData {
  /** Id генерирует `catalog`, чтобы сначала синхронизировать `MediaUsage`. */
  readonly id?: string;
  readonly shopId: string;
  readonly categoryId: string;
  readonly slug: string;
  readonly title: string;
  readonly description: string;
  readonly materials: readonly string[];
  readonly tags: readonly string[];
  readonly images: readonly ProductImageData[];
  readonly leadTimeDays: number | null;
  /** Режим наличия (этап 2.1); по умолчанию `IN_STOCK`. */
  readonly availabilityMode?: ProductAvailabilityMode;
  readonly productionDaysMin?: number | null;
  readonly productionDaysMax?: number | null;
  readonly preorderShipDate?: Date | null;
  readonly editionSize?: number | null;
  readonly editionNumber?: number | null;
  readonly priceFromMinor: number;
  readonly variants: readonly CreateVariantData[];
  /** Значения характеристик (этап 1.2); пишутся в той же транзакции, что и товар. */
  readonly attributes?: readonly ProductAttributeRow[];
}

export interface UpdateProductData {
  readonly categoryId?: string;
  readonly title?: string;
  readonly description?: string;
  readonly materials?: readonly string[];
  readonly tags?: readonly string[];
  /** `undefined` — галерея не меняется; массив заменяет её целиком. */
  readonly images?: readonly ProductImageData[];
  readonly leadTimeDays?: number | null;
  /** Поля режима наличия (этап 2.1): `undefined` — не меняем. */
  readonly availabilityMode?: ProductAvailabilityMode;
  readonly productionDaysMin?: number | null;
  readonly productionDaysMax?: number | null;
  readonly preorderShipDate?: Date | null;
  readonly editionSize?: number | null;
  readonly editionNumber?: number | null;
  /** Пересчитывается сервисом при правке вариантов: минимум по активным. */
  readonly priceFromMinor?: number;
  /** `undefined` — значения характеристик не меняются; массив заменяет их целиком. */
  readonly attributes?: readonly ProductAttributeRow[];
}

/**
 * Элемент полной замены активного набора вариантов.
 * `stockQty` учитывается только у новых: у существующих остаток меняется через
 * `StockRepository` (там же `StockMovement`).
 */
export interface SyncVariantData {
  readonly id?: string;
  readonly title: string;
  readonly attributes: Readonly<Record<string, string>>;
  /** Оси варианта (этап 2.4): `{ "Цвет": "Белый" }`; пусто — вариант без осей. */
  readonly axisValues: Readonly<Record<string, string>>;
  /** Артикул бренда (этап 2.4): уникален в пределах бренда, `null` — не задан. */
  readonly sku: string | null;
  /** Фото варианта (этап 2.4): файл `media` из галереи товара. */
  readonly imageMediaId: string | null;
  readonly priceMinor: number;
  readonly stockQty?: number | null;
  readonly isDefault?: boolean;
  readonly leadTimeDays?: number | null;
}

/** Строка `sitemap.xml` (этап 4.7): адрес товара и дата его последнего изменения. */
export interface SitemapProductEntry {
  readonly id: string;
  readonly slug: string;
  readonly updatedAt: Date;
}

/** Статистика цен опубликованных товаров категории (этап 2.2): медиана и размер выборки. */
export interface CategoryPriceStats {
  readonly medianMinor: number | null;
  readonly sampleSize: number;
}

/** Итог автопроверки карточки (этап 2.2): пишется в товар, статус не меняется. */
export interface SetReviewResultData {
  readonly reviewState: ProductReviewState;
  readonly qualityScore: number;
  readonly issues: readonly QualityIssue[];
  readonly submittedAt: Date;
  /** Срок решения модератора (этап 2.3): есть только у `PENDING`/`IN_REVIEW`. */
  readonly reviewDeadlineAt: Date | null;
}

/** Строка очереди модерации: товар и путь категории — по нему считается риск (этап 2.3). */
export interface ModerationQueueRow {
  readonly product: ProductWithVariants;
  readonly categoryPath: string;
}

export interface ModerationQueueFilter {
  /** По умолчанию — `PENDING` и `IN_REVIEW`. */
  readonly states?: readonly ProductReviewState[];
  readonly shopId?: string;
  /** Фильтр «старше N дней»: подан не позже этой даты. */
  readonly submittedBefore?: Date;
}

/** Решение модератора из очереди: состояние и событие пишутся одной транзакцией (этап 2.3). */
export interface ApplyModerationDecisionData {
  readonly action: ModerationAction;
  /** Новое состояние проверки; `null` — состояние не меняется (`ESCALATE`). */
  readonly nextState: ProductReviewState | null;
  readonly reviewDeadlineAt: Date | null;
  /** Для `HIDE`: скрыть товар и записать сообщение бренду. */
  readonly hidden: boolean;
  readonly note: string | null;
  readonly actorUserId: string;
  readonly internalReason: string | null;
  readonly publicMessage: string | null;
  readonly decisionCode: string | null;
  readonly fieldReasons: ModerationFieldReasons;
  readonly scope: string;
  readonly policyVersion: string;
}

/** Данные скрытия/возврата товара модератором: товар и событие пишутся одной транзакцией. */
export interface SetModerationHiddenData {
  /** Публичное сообщение для бренда (`Product.moderationNote`); `null` очищает поле. */
  readonly note: string | null;
  readonly actorUserId: string;
  readonly internalReason: string | null;
  readonly publicMessage: string | null;
}

export abstract class ProductRepository {
  /**
   * Листинг одним SQL-запросом: keyset-курсор и «в наличии» (`stockQty - reservedQty > 0`)
   * на Prisma-фильтрах не выразить, поэтому здесь честный сырой запрос.
   * Чужие таблицы не читаются: `shopIds` приходят из публичного API `shops` (MVP §4).
   */
  abstract listPublished(query: ProductListQuery): Promise<ProductListPage>;

  /** Сколько товаров подходит под фильтры листинга (этап 4.2): счётчик «N товаров». */
  abstract countPublished(query: ProductListQuery): Promise<number>;

  /**
   * Фасеты листинга (этап 4.2): категории, режим наличия, срок отправки и опции
   * характеристик. Каждый фасет считается без своего собственного фильтра, чтобы
   * витрина показывала соседние варианты выбора.
   */
  abstract facetPublished(query: ProductListQuery): Promise<ListingFacetsRaw>;

  /** Счётчики по брендам (этап 4.2): сервис добавляет имя и город через `shops`. */
  abstract facetBrands(query: ProductListQuery): Promise<readonly ListingBrandFacet[]>;

  /**
   * Видимые опубликованные товары по списку id: для редакционных подборок
   * (этап 7 «Демо v1»), избранного и проверки видимости. Порядок не гарантируется —
   * его восстанавливает `CatalogService.getListItemsByIds`.
   */
  abstract listPublishedByIds(
    ids: readonly string[],
    shopIds: readonly string[],
  ): Promise<ProductListRow[]>;

  /**
   * Товары для `sitemap.xml` (этап 4.7): только видимые опубликованные товары
   * перечисленных мастерских, свежие по изменению сверху. Условия видимости те же,
   * что у `listPublished`: скрытые, снятые модератором и товары скрытых категорий
   * в sitemap не попадают.
   */
  abstract listSitemapEntries(
    shopIds: readonly string[],
    limit: number,
  ): Promise<SitemapProductEntry[]>;

  /**
   * Новинки среди видимых опубликованных товаров перечисленных мастерских
   * (`publishedAt DESC`): лента подписок покупателя (этап 8 «Демо v1»).
   */
  abstract listNewestPublishedByShopIds(
    shopIds: readonly string[],
    limit: number,
  ): Promise<ProductListRow[]>;

  /**
   * Мини-витрины брендов (`PUB-07`, `PUB-14`, этап 4.5): последние опубликованные
   * товары каждой мастерской, до `perShopLimit` на бренд.
   */
  abstract listShowcaseByShopIds(
    shopIds: readonly string[],
    perShopLimit: number,
  ): Promise<ProductListRow[]>;

  /** Категории опубликованных товаров брендов: фильтр директории по категории (`CAT-15`). */
  abstract listCategoryRefsByShopIds(shopIds: readonly string[]): Promise<BrandCategoryRow[]>;

  abstract findByShopAndSlug(shopId: string, slug: string): Promise<ProductWithVariants | null>;
  abstract findByShopAndId(shopId: string, productId: string): Promise<ProductWithVariants | null>;

  /** Товар по id без привязки к бренду: архивная страница `PUB-30` (этап 2.5). */
  abstract findById(productId: string): Promise<ProductWithVariants | null>;

  /**
   * Источники галереи в порядке `position` (этап 6 «Кабинеты v1»): нужны копированию
   * товара, потому что `ProductWithVariants.imageMediaIds` не сохраняет порядок
   * mixed-галереи (файлы + внешние ссылки).
   */
  abstract findImages(productId: string): Promise<ProductImageSource[]>;
  /** Снимки для проекции поиска после stock-команд. */
  abstract findByIds(ids: readonly string[]): Promise<ProductWithVariants[]>;
  abstract listByShop(shopId: string): Promise<ProductWithVariants[]>;

  /** Сводка товаров бренда для Brand 360 (этап 3.2): по статусам и скрытые модератором. */
  abstract countByShop(shopId: string): Promise<BrandProductStats>;

  /** Число товаров (любого статуса) по категориям: админка и запрет удаления непустой. */
  abstract countByCategoryIds(ids: readonly string[]): Promise<ReadonlyMap<string, number>>;
  /** id товаров категорий: пересборка `search.ProductSearchDoc` после правки категории. */
  abstract listIdsByCategoryIds(ids: readonly string[]): Promise<string[]>;

  /** Конфликты уникальности приходят доменными ошибками: `PRODUCT_SLUG_TAKEN`, `VARIANT_TITLE_DUPLICATE`. */
  abstract create(data: CreateProductData): Promise<ProductWithVariants>;

  abstract update(
    shopId: string,
    productId: string,
    data: UpdateProductData,
    tx?: DbTransaction,
  ): Promise<ProductWithVariants | null>;

  abstract publish(
    shopId: string,
    productId: string,
    priceFromMinor: number,
    publishedAt: Date | null,
    tx?: DbTransaction,
  ): Promise<ProductWithVariants | null>;

  /** Смена статуса жизненного цикла: `DRAFT/PUBLISHED/ARCHIVED`. */
  abstract setStatus(
    shopId: string,
    productId: string,
    status: ProductStatus,
    tx?: DbTransaction,
  ): Promise<ProductWithVariants | null>;

  /**
   * Удаление черновика (этап 2.5): вместе с товаром уходят варианты, галерея, значения
   * характеристик и события модерации (каскад), а также ручные движения остатка.
   * Заказов у такого товара нет — это проверяет сервис (`409 PRODUCT_HAS_ORDERS`).
   * `false` — товара нет или он чужой.
   */
  abstract delete(shopId: string, productId: string, tx?: DbTransaction): Promise<boolean>;

  /**
   * Автоархив проданного единственного экземпляра (этап 2.5): `PUBLISHED` + `ONE_OF_A_KIND`
   * без доступного остатка → `ARCHIVED`. Возвращает id архивированных товаров.
   */
  abstract archiveSoldOutOneOfAKind(
    productIds: readonly string[],
    tx?: DbTransaction,
  ): Promise<readonly string[]>;

  /**
   * Отложенная публикация (этап 7 «Кабинеты v1»): ставит или снимает дату.
   * `null` — товара нет или он чужой; статус товара метод не меняет.
   */
  abstract setScheduledPublishAt(
    shopId: string,
    productId: string,
    publishAt: Date | null,
  ): Promise<ProductWithVariants | null>;

  /** Черновики со сроком публикации не позже `now`: очередь воркера. */
  abstract listScheduledDue(now: Date, limit: number): Promise<ProductWithVariants[]>;

  /** Скрытие из витрины без смены статуса. */
  abstract setHidden(
    shopId: string,
    productId: string,
    isHidden: boolean,
    tx?: DbTransaction,
  ): Promise<ProductWithVariants | null>;

  /** Товары перечисленных брендов: список админки без фильтра по статусу и скрытию. */
  abstract listByShopIds(shopIds: readonly string[]): Promise<ProductWithVariants[]>;

  /**
   * Скрытие или возврат товара модератором: `moderationHiddenAt`, `moderationNote` и
   * событие в одной транзакции. Гонка двух решений даёт `412 INVALID_STATUS_TRANSITION`;
   * `null` — товара нет.
   */
  abstract setModerationHidden(
    productId: string,
    hidden: boolean,
    data: SetModerationHiddenData,
  ): Promise<ProductWithVariants | null>;

  /** История решений модератора по товару: от старых к новым. */
  abstract listModerationEvents(productId: string): Promise<ProductModerationEvent[]>;

  /** Очередь ручной модерации (этап 2.3): товары в `PENDING`/`IN_REVIEW` с путём категории. */
  abstract listModerationQueue(filter: ModerationQueueFilter): Promise<ModerationQueueRow[]>;

  /** Сколько товаров бренда уже проходили проверку: лимит первых товаров (`TS-03`). */
  abstract countReviewedByShop(shopId: string): Promise<number>;

  /**
   * Решение модератора: состояние проверки, скрытие и событие в одной транзакции.
   * Гонка двух решений даёт `412 INVALID_STATUS_TRANSITION`; `null` — товара нет.
   */
  abstract applyModerationDecision(
    productId: string,
    data: ApplyModerationDecisionData,
  ): Promise<ProductWithVariants | null>;

  /**
   * Причины по полям последнего решения модерации (`REQUEST_CHANGES`/`HIDE`) по списку
   * товаров: экран бренда «Требует исправлений» показывает их рядом с полями.
   */
  abstract findLatestDecisionReasons(
    productIds: readonly string[],
  ): Promise<ReadonlyMap<string, ModerationFieldReasons>>;

  /**
   * Медиана `priceFromMinor` видимых опубликованных товаров категории (этап 2.2):
   * по ней автопроверка ловит подозрительную цену. Мало товаров — медианы нет.
   */
  abstract findCategoryPriceStats(categoryId: string): Promise<CategoryPriceStats>;

  /** Итог автопроверки карточки: статус и публикация товара не меняются (карта §5.2). */
  abstract setReviewResult(
    shopId: string,
    productId: string,
    data: SetReviewResultData,
  ): Promise<ProductWithVariants | null>;

  /**
   * Полная замена активного набора вариантов: пришедшие обновляются/создаются,
   * отсутствующие деактивируются (на них ссылаются резервы и движения).
   * Названия и атрибуты попадают в документ, цена и остаток — нет.
   */
  abstract syncVariants(
    productId: string,
    variants: readonly SyncVariantData[],
    tx?: DbTransaction,
  ): Promise<ProductVariant[]>;

  abstract setPriceFrom(
    productId: string,
    priceFromMinor: number,
    tx?: DbTransaction,
  ): Promise<void>;

  abstract findSellableVariants(variantIds: readonly string[]): Promise<SellableVariant[]>;
}

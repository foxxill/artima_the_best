import type { ListingCursor, ListingSort } from './listing-cursor.js';
import type { AttributeFilter } from './attribute-filter.js';
import type { QualityIssue } from './listing-quality.js';
import type { ProductEditorialBadge } from '../../../shared/kernel/editorial/editorial-label.port.js';

export type ProductStatus = 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';

/**
 * Состояние проверки карточки (этап 2.2, ручная очередь — этап 2.3): `NONE` — не проверялся,
 * `AUTO_REVIEW` — прошёл, `PENDING` — ждёт модератора, `IN_REVIEW` — взят в работу,
 * `CHANGES_REQUESTED` — есть блокирующие замечания или решение модератора вернуть на исправление.
 * Совпадает с enum `catalog.ProductReviewState`.
 */
export type ProductReviewState =
  | 'NONE'
  | 'AUTO_REVIEW'
  | 'PENDING'
  | 'IN_REVIEW'
  | 'CHANGES_REQUESTED';

/**
 * Способ наличия товара (этап 2.1, `PDP-05`): от режима зависят сроки, остаток
 * и правила покупки. Совпадает с enum `catalog.AvailabilityMode`.
 */
export type ProductAvailabilityMode =
  | 'IN_STOCK'
  | 'MADE_TO_ORDER'
  | 'PREORDER'
  | 'ONE_OF_A_KIND'
  | 'LIMITED_EDITION';

/** Действия модератора по товару: скрытие и возврат (этап 4 «Демо v1»), очередь (этап 2.3). */
export type ProductModerationAction =
  | 'HIDE'
  | 'RESTORE'
  | 'TAKE'
  | 'APPROVE'
  | 'REQUEST_CHANGES'
  | 'ESCALATE';

export interface ProductVariant {
  readonly id: string;
  readonly productId: string;
  readonly shopId: string;
  readonly title: string;
  readonly attributes: Readonly<Record<string, string>>;
  /** Оси варианта (этап 2.4): `{ "Цвет": "Белый" }`; пусто — вариант без осей. */
  readonly axisValues: Readonly<Record<string, string>>;
  /** Артикул бренда (этап 2.4): уникален в пределах бренда. */
  readonly sku: string | null;
  /** Файл `media` — фото варианта из галереи товара. */
  readonly imageMediaId: string | null;
  readonly priceMinor: number;
  /** `null` — безлимит (изготовление на заказ). */
  readonly stockQty: number | null;
  readonly reservedQty: number;
  readonly version: number;
  readonly isDefault: boolean;
  readonly isActive: boolean;
  readonly leadTimeDays: number | null;
}

export interface Product {
  readonly id: string;
  readonly shopId: string;
  readonly categoryId: string;
  readonly slug: string;
  readonly title: string;
  readonly description: string;
  readonly materials: readonly string[];
  readonly tags: readonly string[];
  /** Полные URL для карточки товара. */
  readonly imageUrls: readonly string[];
  /** `card`-URL для сетки. */
  readonly imageCardUrls: readonly string[];
  /** `thumb`-URL для миниатюр. */
  readonly imageThumbUrls: readonly string[];
  readonly status: ProductStatus;
  readonly isHidden: boolean;
  /** Скрыт модератором: витрина, поиск и корзина не видят товар до явного `restore`. */
  readonly moderationHiddenAt: Date | null;
  /** Публичное сообщение модератора: видит только владелец в кабинете бренда. */
  readonly moderationNote: string | null;
  /** Автопроверка карточки (этап 2.2): состояние, оценка 0–100, замечания, время подачи. */
  readonly reviewState: ProductReviewState;
  readonly qualityScore: number | null;
  readonly qualityIssues: readonly QualityIssue[];
  readonly submittedAt: Date | null;
  /** Срок решения модератора (этап 2.3): только пока товар ждёт решения. */
  readonly reviewDeadlineAt: Date | null;
  readonly publishedAt: Date | null;
  readonly priceFromMinor: number;
  readonly leadTimeDays: number | null;
  /** Режим продажи и его поля (этап 2.1); инварианты — CHECK в миграции и домен. */
  readonly availabilityMode: ProductAvailabilityMode;
  readonly productionDaysMin: number | null;
  readonly productionDaysMax: number | null;
  readonly preorderShipDate: Date | null;
  readonly editionSize: number | null;
  readonly editionNumber: number | null;
  /** Отложенная публикация черновика (этап 7 «Кабинеты v1»); в публичных ответах не отдаётся. */
  readonly scheduledPublishAt: Date | null;
  readonly salesCount: number;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface ProductWithVariants extends Product {
  readonly variants: readonly ProductVariant[];
  /**
   * Загруженные файлы (`media`) в порядке галереи: внешние ссылки не входят.
   * Нужны кабинету бренда, чтобы редактировать галерею без потери привязок.
   */
  readonly imageMediaIds: readonly string[];
}

/** Событие модерации товара: причина и сообщение хранятся вместе с действием. */
export interface ProductModerationEvent {
  readonly id: string;
  readonly productId: string;
  readonly action: ProductModerationAction;
  readonly internalReason: string | null;
  readonly publicMessage: string | null;
  /** Код причины из словаря (этап 2.3); у старых решений скрытия — `null`. */
  readonly decisionCode: string | null;
  /** Причины по полям карточки: поле → коды словаря. */
  readonly fieldReasons: Readonly<Record<string, readonly string[]>>;
  /** Область решения: `PRODUCT` — листинг. */
  readonly scope: string;
  /** Версия политики модерации на момент решения. */
  readonly policyVersion: string | null;
  readonly actorUserId: string;
  readonly createdAt: Date;
}

/** Строка листинга: только то, что нужно карточке в сетке. */
export interface ProductListItem {
  readonly id: string;
  readonly shopId: string;
  readonly shopSlug: string;
  readonly shopName: string;
  readonly slug: string;
  readonly title: string;
  readonly priceFromMinor: number;
  /** Облегчённая проекция для сетки: `card`-URL. */
  readonly imageUrls: readonly string[];
  /** Миниатюры того же порядка: для компактных блоков. */
  readonly imageThumbUrls: readonly string[];
  readonly publishedAt: Date;
  /** Срок изготовления: карточка показывает бейдж «под заказ». */
  readonly leadTimeDays: number | null;
  /** Режим продажи (этап 2.1): бейдж «под заказ», «предзаказ», «1 из 1». */
  readonly availabilityMode: ProductAvailabilityMode;
  /** Диапазон изготовления для `MADE_TO_ORDER`; `null` у остальных режимов. */
  readonly productionDaysMin: number | null;
  readonly productionDaysMax: number | null;
  /** Теги товара: по ним строятся коллекции («лимит», «кастом», «ручная работа»). */
  readonly tags: readonly string[];
  readonly category: { readonly slug: string; readonly name: string };
  /** Метка «Выбор редакции» (`CAT-08`, этап 4.5): активная метка со сроком и подборкой. */
  readonly editorialLabel: ProductEditorialBadge | null;
}

/**
 * Строка запроса листинга: `catalog` не джойнит `shops."Shop"` (MVP §4 — чужие таблицы
 * читает только `search`), поэтому данные мастерской добавляются сервисом.
 */
export interface ProductListRow {
  readonly id: string;
  readonly shopId: string;
  readonly slug: string;
  readonly title: string;
  readonly priceFromMinor: number;
  /** `card`-URL из проекции `Product.imageCardUrls`. */
  readonly imageUrls: readonly string[];
  readonly imageThumbUrls: readonly string[];
  readonly publishedAt: Date;
  readonly leadTimeDays: number | null;
  readonly availabilityMode: ProductAvailabilityMode;
  readonly productionDaysMin: number | null;
  readonly productionDaysMax: number | null;
  readonly tags: readonly string[];
  readonly categorySlug: string;
  readonly categoryName: string;
}

export interface ProductListPage {
  readonly rows: readonly ProductListRow[];
  readonly nextCursor: string | null;
}

/** Категория, в которой у бренда есть опубликованные товары (директория, этап 4.5). */
export interface BrandCategoryRow {
  readonly shopId: string;
  readonly slug: string;
  readonly name: string;
}

export interface ProductPage {
  readonly items: readonly ProductListItem[];
  readonly nextCursor: string | null;
}

export interface ProductListQuery {
  readonly categoryPath?: string;
  /** OR-семантика: хотя бы один из тегов (уже нормализован в нижний регистр). */
  readonly tags?: readonly string[];
  readonly sort: ListingSort;
  /** Только эти мастерские: витринные (`listActiveShopIds`) или одна выбранная. */
  readonly shopIds: readonly string[];
  readonly minPriceMinor?: number;
  readonly maxPriceMinor?: number;
  readonly inStock: boolean;
  /** Режимы наличия (этап 4.2, `CAT-03`): OR-семантика, пусто — без фильтра. */
  readonly availabilityModes?: readonly ProductAvailabilityMode[];
  /** «Отправка в течение N дней» (этап 4.2, `CAT-03`): срок отправки не больше N. */
  readonly maxLeadDays?: number;
  /** Фильтры характеристик (этап 1.3): `AND` между кодами, `OR` внутри кода; пусто — без фильтра. */
  readonly attributes: readonly AttributeFilter[];
  /** «Новинки» (`PUB-13`, этап 4.5): только опубликованные не раньше этой даты. */
  readonly publishedSince?: Date;
  readonly cursor?: ListingCursor;
  readonly limit: number;
}

/** Вариант для корзины и checkout: цена и доступное количество на текущий момент. */
export interface SellableVariant {
  readonly variantId: string;
  readonly productId: string;
  readonly shopId: string;
  readonly title: string;
  readonly attributes: Readonly<Record<string, string>>;
  readonly productTitle: string;
  readonly productSlug: string;
  readonly coverUrl: string | null;
  readonly priceMinor: number;
  /** `null` — безлимит. */
  readonly availableQty: number | null;
  readonly isActive: boolean;
  readonly isProductAvailable: boolean;
  /** Режим продажи (этап 2.1): `ONE_OF_A_KIND` ограничивает количество. */
  readonly availabilityMode: ProductAvailabilityMode;
  readonly leadTimeDays: number | null;
  readonly productLeadTimeDays: number | null;
}

import type { ListingCursor, ListingSort } from './listing-cursor.js';
import type { AttributeFilter } from './attribute-filter.js';

export type ProductStatus = 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';

/** Действия модератора по товару (этап 4 «Демо v1»). */
export type ProductModerationAction = 'HIDE' | 'RESTORE';

export interface ProductVariant {
  readonly id: string;
  readonly productId: string;
  readonly title: string;
  readonly attributes: Readonly<Record<string, string>>;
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
  readonly publishedAt: Date | null;
  readonly priceFromMinor: number;
  readonly leadTimeDays: number | null;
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
  /** Теги товара: по ним строятся коллекции («лимит», «кастом», «ручная работа»). */
  readonly tags: readonly string[];
  readonly category: { readonly slug: string; readonly name: string };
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
  readonly tags: readonly string[];
  readonly categorySlug: string;
  readonly categoryName: string;
}

export interface ProductListPage {
  readonly rows: readonly ProductListRow[];
  readonly nextCursor: string | null;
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
  /** Фильтры характеристик (этап 1.3): `AND` между кодами, `OR` внутри кода; пусто — без фильтра. */
  readonly attributes: readonly AttributeFilter[];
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
  readonly leadTimeDays: number | null;
  readonly productLeadTimeDays: number | null;
}

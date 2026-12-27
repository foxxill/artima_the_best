import type { ProductListItem } from '../../catalog/index.js';

/** Пределы персональных подборок: проверяются сервисом (этап 3 «Кабинеты v1»). */
export const USER_COLLECTION_LIMITS = {
  /** Сколько коллекций может создать один покупатель. */
  collections: 30,
  /** Сколько товаров держит одна коллекция. */
  items: 100,
  /** Сколько видимых товаров попадает в превью списка коллекций. */
  preview: 4,
} as const;

/** Элемент состава: `position` = порядок в коллекции (индекс массива при замене). */
export interface UserCollectionItemRef {
  readonly productId: string;
  readonly position: number;
}

/** Строка подборки вместе с составом — то, что отдаёт репозиторий. */
export interface UserCollectionRow {
  readonly id: string;
  readonly userId: string;
  readonly title: string;
  readonly description: string | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
  readonly items: readonly UserCollectionItemRef[];
}

/** Элемент списка кабинета: `itemCount` — весь состав, `preview` — видимые (до 4).
 *  `hasProduct` заполняется только при запросе с `?product=<id>` — для чекбоксов «В коллекцию». */
export interface UserCollectionSummary {
  readonly id: string;
  readonly title: string;
  readonly description: string | null;
  readonly itemCount: number;
  readonly preview: readonly ProductListItem[];
  readonly hasProduct?: boolean;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

/** Карточка подборки: видимые товары в порядке `position`. */
export interface UserCollectionView {
  readonly id: string;
  readonly title: string;
  readonly description: string | null;
  readonly items: readonly ProductListItem[];
  readonly itemCount: number;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

/** Дубли схлопываются, порядок первого вхождения сохраняется (как в `editorial`). */
export function uniqueProductIds(ids: readonly string[]): string[] {
  return [...new Set(ids)];
}

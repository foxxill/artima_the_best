import type { Category } from './category.entity.js';

/** Данные создания категории: `path` и `depth` уже посчитаны доменом. */
export interface CreateCategoryData {
  readonly slug: string;
  readonly name: string;
  readonly parentId: string | null;
  readonly path: string;
  readonly depth: number;
  readonly position: number;
}

/** Новые поля корня при переносе/переименовании/смене порядка. */
export interface UpdateCategoryTreeData {
  readonly name: string;
  readonly parentId: string | null;
  readonly position: number;
  readonly path: string;
  readonly depth: number;
}

/** Пересчёт `path`/`depth` потомков в той же транзакции, что и перенос корня. */
export interface CategorySubtreeUpdate {
  readonly id: string;
  readonly path: string;
  readonly depth: number;
}

export abstract class CategoryRepository {
  abstract findAll(): Promise<Category[]>;
  abstract findById(id: string): Promise<Category | null>;
  abstract findBySlug(slug: string): Promise<Category | null>;

  /** Занятый `slug` — `409 SLUG_TAKEN` (уникальный индекс в БД). */
  abstract create(data: CreateCategoryData): Promise<Category>;

  /**
   * Обновляет корень и `path`/`depth` всего поддерева одной транзакцией.
   * `null` — категории нет.
   */
  abstract updateTree(
    id: string,
    data: UpdateCategoryTreeData,
    subtree: readonly CategorySubtreeUpdate[],
  ): Promise<Category | null>;

  /**
   * Число определений характеристик, привязанных к категории (этап 1.1). Удаление
   * категории со словарём запрещено до переноса/удаления определений.
   */
  abstract countAttributeDefinitions(categoryId: string): Promise<number>;

  /** Удаляет категорию; непустую (дети/товары) не даёт удалить FK `ON DELETE RESTRICT`. */
  abstract delete(id: string): Promise<boolean>;
}

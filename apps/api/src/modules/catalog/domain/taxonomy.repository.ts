import type {
  AttributeOptionRef,
  AttributeValueType,
  JoinedAttributeRow,
  ProductAttributeRow,
  ScopedAttributeDefinition,
} from './product-attributes.js';

export interface TaxonomyOptionRecord extends AttributeOptionRef {
  readonly definitionId: string;
  readonly synonyms: readonly string[];
  readonly position: number;
}

/** Определение словаря для админки и валидации: с названием, порядком и опциями. */
export interface TaxonomyDefinitionRecord extends ScopedAttributeDefinition {
  readonly name: string;
  readonly help: string | null;
  readonly isFilterable: boolean;
  readonly position: number;
  readonly options: readonly TaxonomyOptionRecord[];
}

export interface CreateAttributeOptionData {
  readonly value: string;
  readonly slug: string;
  readonly synonyms: readonly string[];
  readonly position: number;
  readonly isActive: boolean;
}

export interface UpdateAttributeOptionData {
  readonly value?: string;
  readonly synonyms?: readonly string[];
  readonly position?: number;
  readonly isActive?: boolean;
}

export interface CreateAttributeDefinitionData {
  readonly categoryId: string;
  readonly code: string;
  readonly name: string;
  readonly help: string | null;
  readonly type: AttributeValueType;
  readonly unit: string | null;
  readonly isRequired: boolean;
  readonly isFilterable: boolean;
  readonly includeDescendants: boolean;
  readonly position: number;
  readonly isActive: boolean;
  readonly options: readonly CreateAttributeOptionData[];
}

/** `code`, `type` и `categoryId` неизменяемы: на них ссылаются значения товаров и фильтры. */
export interface UpdateAttributeDefinitionData {
  readonly name?: string;
  readonly help?: string | null;
  readonly unit?: string | null;
  readonly isRequired?: boolean;
  readonly isFilterable?: boolean;
  readonly includeDescendants?: boolean;
  readonly position?: number;
  readonly isActive?: boolean;
}

/**
 * Словарь характеристик (этап 1.2, ADR-0006): определения, опции и чтение значений.
 * Запись значений идёт вместе с товаром через `ProductRepository` — отдельного
 * «сохранения атрибутов» в обход товара нет.
 */
export abstract class TaxonomyRepository {
  /** Все определения с опциями и путём категории-владельца; `categoryId` — фильтр админки. */
  abstract listDefinitions(filter?: {
    readonly categoryId?: string;
  }): Promise<TaxonomyDefinitionRecord[]>;

  abstract findDefinitionById(id: string): Promise<TaxonomyDefinitionRecord | null>;
  abstract createDefinition(
    data: CreateAttributeDefinitionData,
  ): Promise<TaxonomyDefinitionRecord>;
  abstract updateDefinition(
    id: string,
    data: UpdateAttributeDefinitionData,
  ): Promise<TaxonomyDefinitionRecord | null>;
  abstract deleteDefinition(id: string): Promise<boolean>;

  abstract createOption(
    definitionId: string,
    data: CreateAttributeOptionData,
  ): Promise<TaxonomyOptionRecord>;
  abstract updateOption(
    definitionId: string,
    optionId: string,
    data: UpdateAttributeOptionData,
  ): Promise<TaxonomyOptionRecord | null>;
  abstract deleteOption(definitionId: string, optionId: string): Promise<boolean>;

  /** Число значений товаров у определений: запрет удаления и счётчики админки. */
  abstract countValuesByDefinition(
    definitionIds: readonly string[],
  ): Promise<ReadonlyMap<string, number>>;
  abstract countValuesByOption(
    optionIds: readonly string[],
  ): Promise<ReadonlyMap<string, number>>;

  /** Опубликованные видимые товары по опциям: счётчики фасетов публичной таксономии. */
  abstract countPublishedProductsByOption(
    optionIds: readonly string[],
  ): Promise<ReadonlyMap<string, number>>;

  /** Строки значений товара без join'ов: копирование товара. */
  abstract findValueRows(productId: string): Promise<ProductAttributeRow[]>;

  /** Значения товаров в форме API (код, тип, slug опции): ответы seller-кабинета. */
  abstract findJoinedRows(
    productIds: readonly string[],
  ): Promise<ReadonlyMap<string, JoinedAttributeRow[]>>;
}

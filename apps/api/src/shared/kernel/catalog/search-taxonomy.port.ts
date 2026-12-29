/**
 * Контракт «словарь характеристик и категории для разбора поискового запроса»
 * (этап 5.1, `AI-F03`/`AI-F04`): `search` извлекает чипы атрибутов из запроса, но
 * импортировать `catalog` не может — `catalog` уже импортирует `search` (цикл через `index.ts`).
 *
 * Реализация — `catalog.SearchTaxonomyService`, регистрация — `CatalogPortsModule`.
 */
export interface SearchTaxonomyOption {
  readonly slug: string;
  /** Отображаемое значение: «Синий», «Керамика». */
  readonly value: string;
  /** Синонимы и словоформы из словаря: «синяя», «керамическая». */
  readonly synonyms: readonly string[];
  readonly productCount: number;
}

export interface SearchTaxonomyDefinition {
  readonly code: string;
  readonly name: string;
  readonly type: string;
  readonly isFilterable: boolean;
  readonly options: readonly SearchTaxonomyOption[];
}

export interface SearchTaxonomyCategory {
  readonly slug: string;
  readonly name: string;
  /** Материализованный путь `/root/sub/` — фильтр поиска по категории. */
  readonly path: string;
}

export interface SearchTaxonomySnapshot {
  readonly categories: readonly SearchTaxonomyCategory[];
  readonly definitions: readonly SearchTaxonomyDefinition[];
}

export abstract class SearchTaxonomyPort {
  /** Только видимые категории и активные определения с активными опциями. */
  abstract snapshot(): Promise<SearchTaxonomySnapshot>;
}

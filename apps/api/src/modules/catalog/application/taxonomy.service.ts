import { Injectable } from '@nestjs/common';
import type { CategoryNode } from '../domain/category.entity.js';
import { buildCategoryTree, visibleCategories } from '../domain/category.entity.js';
import { CategoryRepository } from '../domain/category.repository.js';
import type { AttributeValueType } from '../domain/product-attributes.js';
import { TaxonomyRepository } from '../domain/taxonomy.repository.js';

/** Значение справочника на витрине: стабильный `slug` и счётчик опубликованных товаров. */
export interface PublicTaxonomyOption {
  readonly slug: string;
  readonly value: string;
  readonly position: number;
  readonly productCount: number;
}

/** Определение характеристики в публичной таксономии (активное и в видимой категории). */
export interface PublicTaxonomyDefinition {
  readonly id: string;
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
  readonly options: readonly PublicTaxonomyOption[];
}

/** Ответ `GET /api/taxonomy`: дерево видимых категорий и активный словарь (этап 1.2). */
export interface PublicTaxonomyView {
  readonly categories: readonly CategoryNode[];
  readonly definitions: readonly PublicTaxonomyDefinition[];
}

/**
 * Публичная таксономия (этап 1.2, ADR-0006): витрина строит из неё фильтры и подсказки
 * без деплоя. Скрытые категории/определения/опции не отдаются; счётчики опций считают
 * только опубликованные и видимые товары.
 */
@Injectable()
export class TaxonomyService {
  constructor(
    private readonly categories: CategoryRepository,
    private readonly taxonomy: TaxonomyRepository,
  ) {}

  async getTaxonomy(): Promise<PublicTaxonomyView> {
    const [allCategories, allDefinitions] = await Promise.all([
      this.categories.findAll(),
      this.taxonomy.listDefinitions(),
    ]);

    const visible = visibleCategories(allCategories);
    const visibleIds = new Set(visible.map((category) => category.id));
    const definitions = allDefinitions.filter(
      (definition) => definition.isActive && visibleIds.has(definition.categoryId),
    );

    const optionIds = definitions.flatMap((definition) =>
      definition.options.filter((option) => option.isActive).map((option) => option.id),
    );
    const counts = await this.taxonomy.countPublishedProductsByOption(optionIds);

    return {
      categories: buildCategoryTree(visible),
      definitions: definitions.map((definition) => ({
        id: definition.id,
        categoryId: definition.categoryId,
        code: definition.code,
        name: definition.name,
        help: definition.help,
        type: definition.type,
        unit: definition.unit,
        isRequired: definition.isRequired,
        isFilterable: definition.isFilterable,
        includeDescendants: definition.includeDescendants,
        position: definition.position,
        options: definition.options
          .filter((option) => option.isActive)
          .map((option) => ({
            slug: option.slug,
            value: option.value,
            position: option.position,
            productCount: counts.get(option.id) ?? 0,
          })),
      })),
    };
  }
}

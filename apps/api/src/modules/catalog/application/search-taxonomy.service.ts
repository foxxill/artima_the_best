import { Injectable } from '@nestjs/common';
import {
  SearchTaxonomyPort,
  type SearchTaxonomySnapshot,
} from '../../../shared/kernel/catalog/search-taxonomy.port.js';
import { visibleCategories } from '../domain/category.entity.js';
import { CategoryRepository } from '../domain/category.repository.js';
import { TaxonomyRepository } from '../domain/taxonomy.repository.js';

/**
 * Адаптер kernel-порта `SearchTaxonomyPort` (этап 5.1): `search` извлекает чипы
 * атрибутов из запроса по живому словарю, не импортируя `catalog` (иначе цикл).
 * Отдаёт только видимые категории и активные определения с активными опциями.
 */
@Injectable()
export class SearchTaxonomyService extends SearchTaxonomyPort {
  constructor(
    private readonly categories: CategoryRepository,
    private readonly taxonomy: TaxonomyRepository,
  ) {
    super();
  }

  async snapshot(): Promise<SearchTaxonomySnapshot> {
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
      categories: visible.map((category) => ({
        slug: category.slug,
        name: category.name,
        path: category.path,
      })),
      definitions: definitions.map((definition) => ({
        code: definition.code,
        name: definition.name,
        type: definition.type,
        isFilterable: definition.isFilterable,
        options: definition.options
          .filter((option) => option.isActive)
          .map((option) => ({
            slug: option.slug,
            value: option.value,
            synonyms: option.synonyms,
            productCount: counts.get(option.id) ?? 0,
          })),
      })),
    };
  }
}

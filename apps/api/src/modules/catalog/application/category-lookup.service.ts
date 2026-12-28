import { Inject, Injectable } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../../../shared/kernel/config/index.js';
import {
  CategoryLookupPort,
  type CategoryRef,
} from '../../../shared/kernel/catalog/category-lookup.port.js';
import { CategoryRepository } from '../domain/category.repository.js';
import { isRiskCategory } from '../domain/moderation-queue.js';

/**
 * Адаптер kernel-порта `CategoryLookupPort` (этап 3.2): `shops` хранит только id
 * категорий заявки, а очереди и Brand 360 нужны названия и признак риск-категории.
 */
@Injectable()
export class CategoryLookupService extends CategoryLookupPort {
  constructor(
    private readonly categories: CategoryRepository,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {
    super();
  }

  async resolve(ids: readonly string[]): Promise<CategoryRef[]> {
    if (ids.length === 0) {
      return [];
    }
    const all = await this.categories.findAll();
    const byId = new Map(all.map((category) => [category.id, category]));
    const riskSlugs = this.config.MODERATION_RISK_CATEGORY_SLUGS;
    const result: CategoryRef[] = [];
    for (const id of ids) {
      const category = byId.get(id);
      if (!category) {
        continue;
      }
      result.push({
        id: category.id,
        name: category.name,
        slug: category.slug,
        risky: isRiskCategory(category.path, riskSlugs),
      });
    }
    return result;
  }
}

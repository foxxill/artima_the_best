/**
 * Контракт «категории по id» для очереди заявок и Brand 360 (этап 3.2): `shops` хранит
 * только id категорий заявки, а куратору нужны названия и признак риск-категории.
 * Живёт в kernel, потому что `catalog` уже импортирует `shops` (цикл через `index.ts`).
 *
 * Реализация — `catalog.CategoryLookupService`, регистрация — `CatalogPortsModule`.
 */
export interface CategoryRef {
  readonly id: string;
  readonly name: string;
  readonly slug: string;
  /** Категория или её предок входит в список риск-категорий (`MODERATION_RISK_CATEGORY_SLUGS`). */
  readonly risky: boolean;
}

export abstract class CategoryLookupPort {
  /** Неизвестные id в ответ не попадают: порядок — как во входном списке. */
  abstract resolve(ids: readonly string[]): Promise<CategoryRef[]>;
}

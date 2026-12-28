/**
 * Контракт «метка «Выбор редакции» на товарах» (этап 4.5, `CAT-08`): `catalog` показывает
 * метку в плитке листинга, но импортировать `editorial` не может — `editorial` уже читает
 * `catalog` (цикл через `index.ts`).
 *
 * Реализация — `editorial.EditorialLabelService`, регистрация — глобальный
 * `EditorialPortsModule` (по образцу `CatalogPortsModule`).
 */
export interface ProductEditorialBadge {
  /** Подборка, на которую ведёт метка (`CAT-08`); `null` — метка без ссылки. */
  readonly collectionSlug: string | null;
  readonly collectionTitle: string | null;
  /** Срок действия метки (`D-17`): витрина показывает, до какого числа она действует. */
  readonly expiresAt: Date;
}

export abstract class EditorialLabelPort {
  /** Активные метки «Выбор редакции» по товарам: id товара → метка. */
  abstract productBadges(
    productIds: readonly string[],
    now: Date,
  ): Promise<ReadonlyMap<string, ProductEditorialBadge>>;
}

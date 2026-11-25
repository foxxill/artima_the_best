import type { ProductVariant } from './product.entity.js';

/**
 * `priceFromMinor` — минимум по **активным** вариантам, а не отдельное поле формы:
 * иначе цена в листинге расходится с тем, что можно купить.
 * `null` означает «активных вариантов нет» — публиковать нечего.
 */
export function calculatePriceFrom(
  variants: readonly Pick<ProductVariant, 'priceMinor' | 'isActive'>[],
): number | null {
  let min: number | null = null;
  for (const variant of variants) {
    if (!variant.isActive) {
      continue;
    }
    min = min === null ? variant.priceMinor : Math.min(min, variant.priceMinor);
  }
  return min;
}

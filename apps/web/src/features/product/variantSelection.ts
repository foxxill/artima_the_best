import type { ProductCardVariant } from '../../api/types';

export interface VariantAxis {
  readonly name: string;
  readonly values: readonly string[];
}

/** Оси товара из активных вариантов: порядок — по первому появлению. */
export function variantAxes(variants: readonly ProductCardVariant[]): VariantAxis[] {
  const axes: { name: string; values: string[] }[] = [];
  for (const variant of variants) {
    for (const [name, value] of Object.entries(variant.axisValues)) {
      const axis = axes.find((item) => item.name === name);
      if (axis === undefined) axes.push({ name, values: [value] });
      else if (!axis.values.includes(value)) axis.values.push(value);
    }
  }
  return axes;
}

/** Купить сейчас можно, если остаток не ограничен или он положительный. */
export function isPurchasable(
  variant: ProductCardVariant | undefined,
): variant is ProductCardVariant {
  return variant !== undefined && (variant.availableQty === null || variant.availableQty > 0);
}

/** Вариант, точно совпадающий с выбором по всем осям. */
export function findVariant(
  variants: readonly ProductCardVariant[],
  selection: Readonly<Record<string, string>>,
): ProductCardVariant | undefined {
  return variants.find((variant) =>
    Object.entries(selection).every(([name, value]) => variant.axisValues[name] === value),
  );
}

/** Значение оси неактивно, когда ни один вариант с ним нельзя купить. */
export function optionState(
  variants: readonly ProductCardVariant[],
  axisName: string,
  value: string,
): { readonly disabled: boolean; readonly reason: string | null } {
  const matching = variants.filter((variant) => variant.axisValues[axisName] === value);
  if (matching.length === 0) return { disabled: true, reason: 'нет в продаже' };
  if (!matching.some((variant) => isPurchasable(variant))) {
    return { disabled: true, reason: 'нет в наличии' };
  }
  return { disabled: false, reason: null };
}

/**
 * Вариант после клика по значению оси: точное совпадение с текущим выбором, иначе —
 * ближайший покупаемый вариант с этим значением (остальные оси перенастраиваются).
 */
export function chooseAxisValue(
  variants: readonly ProductCardVariant[],
  current: ProductCardVariant | undefined,
  axisName: string,
  value: string,
): ProductCardVariant | undefined {
  const candidate: Record<string, string> = { ...(current?.axisValues ?? {}), [axisName]: value };
  const exact = findVariant(variants, candidate);
  if (isPurchasable(exact)) return exact;

  const matching = variants.filter(
    (variant) => isPurchasable(variant) && variant.axisValues[axisName] === value,
  );
  let best = matching[0];
  let bestScore = -1;
  for (const variant of matching) {
    const score = Object.entries(candidate).filter(
      ([name, chosen]) => variant.axisValues[name] === chosen,
    ).length;
    if (score > bestScore) {
      best = variant;
      bestScore = score;
    }
  }
  return best;
}

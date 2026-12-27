/** Совпадает с сервером: `MAX_VARIANT_AXES` и `MAX_PRODUCT_VARIANTS = 20` (`apps/api/src/modules/catalog/domain/slug.ts`). */
export const MAX_VARIANT_AXES = 3;
export const MAX_VARIANT_COMBOS = 20;

export interface AxisDraft {
  readonly name: string;
  readonly values: readonly string[];
}

/** Состояние оси в форме: значения — строкой «Белый, Чёрный». */
export interface AxisDraftInput {
  readonly name: string;
  readonly values: string;
}

export interface VariantCombo {
  readonly axisValues: Readonly<Record<string, string>>;
  /** Подпись комбинации «Белый, 130×170» — идёт в `title` варианта. */
  readonly title: string;
}

export interface VariantMatrixRow {
  readonly title: string;
  readonly priceRub: string;
  readonly stockQty: string;
  readonly unlimited: boolean;
  readonly sku: string;
  readonly axisValues: Readonly<Record<string, string>>;
  readonly imageMediaId: string;
}

/** «Белый, Чёрный» → ['Белый','Чёрный'] без пустых и повторов, порядок сохраняется. */
export function parseAxisValues(input: string): string[] {
  const values: string[] = [];
  for (const part of input.split(',')) {
    const value = part.trim();
    if (value.length > 0 && !values.includes(value)) values.push(value);
  }
  return values;
}

/** Оси формы → проверенные оси; ошибки — русским текстом (показывает `ErrorBox`). */
export function toAxisDrafts(inputs: readonly AxisDraftInput[]): AxisDraft[] {
  const drafts: AxisDraft[] = [];
  for (const input of inputs) {
    const name = input.name.trim();
    const values = parseAxisValues(input.values);
    if (name.length === 0) throw new Error('У оси должно быть название');
    if (drafts.some((draft) => draft.name.toLowerCase() === name.toLowerCase())) {
      throw new Error(`Ось «${name}» указана дважды`);
    }
    if (values.length === 0) throw new Error(`У оси «${name}» нет значений`);
    drafts.push({ name, values });
  }
  if (drafts.length > MAX_VARIANT_AXES) throw new Error(`Осей не больше ${MAX_VARIANT_AXES}`);
  return drafts;
}

/** Комбинации (декартово произведение); пустой список осей → пустой список. */
export function buildVariantCombos(axes: readonly AxisDraft[]): VariantCombo[] {
  if (axes.length === 0) return [];
  let combos: Record<string, string>[] = [{}];
  for (const axis of axes) {
    combos = combos.flatMap((combo) =>
      axis.values.map((value) => ({ ...combo, [axis.name]: value })),
    );
  }
  if (combos.length > MAX_VARIANT_COMBOS) {
    throw new Error(`Комбинаций больше ${MAX_VARIANT_COMBOS} — уберите значения осей`);
  }
  return combos.map((axisValues) => ({
    axisValues,
    title: Object.values(axisValues).join(', '),
  }));
}

/** Ключ комбинации: порядок осей не важен. */
export function comboSignature(axisValues: Readonly<Record<string, string>>): string {
  return Object.keys(axisValues)
    .sort()
    .map((name) => `${name}=${axisValues[name]}`)
    .join('|');
}

/** Оси из сохранённых вариантов → поля формы. */
export function toAxisDraftInputs(
  variants: readonly { readonly axisValues: Readonly<Record<string, string>> }[],
): AxisDraftInput[] {
  const byName = new Map<string, string[]>();
  for (const variant of variants) {
    for (const [name, value] of Object.entries(variant.axisValues)) {
      const list = byName.get(name) ?? [];
      if (!list.includes(value)) list.push(value);
      byName.set(name, list);
    }
  }
  return [...byName.entries()].map(([name, values]) => ({ name, values: values.join(', ') }));
}

/** Сливает комбинации с текущими строками: совпавшие сохраняют цену, остаток, SKU и фото. */
export function mergeVariantRows<T extends VariantMatrixRow>(
  rows: readonly T[],
  combos: readonly VariantCombo[],
  makeRow: (combo: VariantCombo, index: number) => T,
): T[] {
  return combos.map((combo, index) => {
    const signature = comboSignature(combo.axisValues);
    const existing = rows.find((row) => comboSignature(row.axisValues) === signature);
    return existing === undefined
      ? makeRow(combo, index)
      : { ...existing, title: combo.title, axisValues: combo.axisValues };
  });
}

/** Проверки перед отправкой: один набор осей, без повторов комбинаций и SKU. */
export function validateVariantDrafts(
  rows: readonly {
    readonly title: string;
    readonly sku: string;
    readonly axisValues: Readonly<Record<string, string>>;
  }[],
): string | null {
  const withAxes = rows.filter((row) => Object.keys(row.axisValues).length > 0);
  if (withAxes.length > 0 && withAxes.length !== rows.length) {
    return 'Оси должны быть у всех вариантов или ни у одного';
  }
  if (withAxes.length > 0) {
    const keys = Object.keys(withAxes[0]?.axisValues ?? {}).sort().join('|');
    for (const row of withAxes) {
      if (Object.keys(row.axisValues).sort().join('|') !== keys) {
        return `У всех вариантов должен быть одинаковый набор осей (проверьте «${row.title}»)`;
      }
    }
    const seen = new Set<string>();
    for (const row of withAxes) {
      const signature = comboSignature(row.axisValues);
      if (seen.has(signature)) return `Комбинация «${row.title}» повторяется`;
      seen.add(signature);
    }
  }
  const skus = new Set<string>();
  for (const row of rows) {
    const sku = row.sku.trim();
    if (sku.length === 0) continue;
    if (skus.has(sku)) return `SKU «${sku}» указан дважды`;
    skus.add(sku);
  }
  return null;
}

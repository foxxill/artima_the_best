const rubles = new Intl.NumberFormat('ru-RU', {
  style: 'currency',
  currency: 'RUB',
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

/** Копейки → «1 234,56 ₽». Деньги в API всегда в минорных единицах. */
export function formatMinor(minor: number): string {
  return rubles.format(minor / 100);
}

/**
 * Строка из формы → копейки. Принимает `1234`, `1234,5`, `1 234.56`.
 * `null` — ввод не является суммой.
 */
export function parseRubles(value: string): number | null {
  const normalized = value.trim().replace(/\s+/g, '').replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) {
    return null;
  }
  return Math.round(Number(normalized) * 100);
}

/** Копейки → значение для `<input>` без символа валюты: `123450` → `1234.5`. */
export function minorToRublesInput(minor: number): string {
  return (minor / 100).toFixed(2).replace(/\.00$/, '').replace(/\.(\d)0$/, '.$1');
}

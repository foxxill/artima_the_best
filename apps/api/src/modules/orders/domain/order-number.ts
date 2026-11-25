/** `HM-2026-000123`: префикс мастерской, год и глобальный номер из sequence. */
export function formatOrderNumber(year: number, sequence: number): string {
  if (!Number.isInteger(sequence) || sequence < 1) {
    throw new Error(`INVALID_ORDER_SEQUENCE: ${sequence}`);
  }
  return `HM-${year}-${String(sequence).padStart(6, '0')}`;
}
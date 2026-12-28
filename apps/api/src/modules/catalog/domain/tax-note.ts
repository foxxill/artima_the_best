/**
 * Пометка о налогах в карточке товара (`PDP-04`).
 *
 * Юридическая модель продаж (`D-01`) не решена: до решения работает гипотеза
 * «оператор — агент, документы от имени бренда» (ADR-0009). Модель — конфиг
 * `PAYMENT_LEGAL_MODEL` (`brand` — продавец бренд, `operator` — продавец оператор);
 * смена решения меняет конфиг, а не домен.
 */
export const PAYMENT_LEGAL_MODELS = ['brand', 'operator'] as const;

export type PaymentLegalModel = (typeof PAYMENT_LEGAL_MODELS)[number];

/** Текст пометки о налогах: бренд-продавец — цена с НДС, оператор-продавец — НДС на оформлении. */
export function describeTaxNote(model: PaymentLegalModel): string {
  return model === 'operator'
    ? 'НДС рассчитывается при оформлении'
    : 'НДС включён в цену';
}

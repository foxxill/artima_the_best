import { DomainError } from './errors/domain-error.js';

/** Деньги — всегда целые копейки. Float в денежных расчётах запрещён. */
export type MoneyMinor = number;

export function assertMinor(value: number, label = 'amount'): MoneyMinor {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new DomainError(
      'INVALID_MONEY',
      `${label} must be a non-negative integer in minor units`,
      { value, label },
    );
  }
  return value;
}

export interface OrderAmounts {
  itemsTotalMinor: MoneyMinor;
  shippingCostMinor: MoneyMinor;
  totalMinor: MoneyMinor;
  platformFeeMinor: MoneyMinor;
  sellerPayoutMinor: MoneyMinor;
}

/**
 * Комиссия берётся только с товаров, не с доставки (решение №10).
 * Остаток уходит мастеру, поэтому platformFeeMinor + sellerPayoutMinor === totalMinor
 * выполняется всегда, а не «почти всегда».
 */
export function splitOrderAmounts(
  itemsTotalMinor: number,
  shippingCostMinor: number,
  commissionRateBps: number,
): OrderAmounts {
  const items = assertMinor(itemsTotalMinor, 'itemsTotalMinor');
  const shipping = assertMinor(shippingCostMinor, 'shippingCostMinor');

  if (!Number.isInteger(commissionRateBps) || commissionRateBps < 0 || commissionRateBps > 10_000) {
    throw new DomainError(
      'INVALID_COMMISSION_RATE',
      'commissionRateBps must be an integer between 0 and 10000',
      { commissionRateBps },
    );
  }

  const totalMinor = items + shipping;
  const platformFeeMinor = Math.floor((items * commissionRateBps) / 10_000);

  return {
    itemsTotalMinor: items,
    shippingCostMinor: shipping,
    totalMinor,
    platformFeeMinor,
    sellerPayoutMinor: totalMinor - platformFeeMinor,
  };
}

export function formatRub(minor: number): string {
  const sign = minor < 0 ? '-' : '';
  const abs = Math.abs(Math.trunc(minor));
  const rubles = Math.floor(abs / 100);
  const kopecks = String(abs % 100).padStart(2, '0');
  return `${sign}${rubles},${kopecks} ₽`;
}

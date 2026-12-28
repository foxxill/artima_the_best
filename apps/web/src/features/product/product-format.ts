import type { DeliveryEstimate, SellerLegalInfo } from '../../api/types';

const ENTITY_TYPE_LABELS: Readonly<Record<string, string>> = {
  SELF_EMPLOYED: 'Самозанятый',
  IP: 'ИП',
  LLC: 'ООО',
  OTHER: 'Продавец',
};

/** Подпись юрлица продавца (`PDP-02`): «ИП · ИНН 770000000000». */
export function formatSeller(seller: SellerLegalInfo): string {
  const type = ENTITY_TYPE_LABELS[seller.entityType] ?? 'Продавец';
  return `${type} · ${seller.registrationData}`;
}

/** Диапазон дат доставки (`PDP-06`): «12 марта — 18 марта» или одна дата. */
export function formatDeliveryRange(estimate: DeliveryEstimate): string {
  const min = new Date(estimate.minDate);
  const max = new Date(estimate.maxDate);
  if (Number.isNaN(min.getTime()) || Number.isNaN(max.getTime())) {
    return `${estimate.minDays}–${estimate.maxDays} дн.`;
  }
  const format = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long' });
  const minText = format.format(min);
  const maxText = format.format(max);
  return minText === maxText ? minText : `${minText} — ${maxText}`;
}

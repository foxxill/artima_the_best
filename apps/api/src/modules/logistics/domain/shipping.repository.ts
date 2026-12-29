import type {
  ShippingProfileInput,
  ShippingProfileRecord,
  TaxRuleRecord,
} from './shipping.entity.js';

/** Профили доставки и налоговые правила (этап 6.2, схема `logistics`). */
export abstract class ShippingRepository {
  abstract findProfilesByShopIds(shopIds: readonly string[]): Promise<ShippingProfileRecord[]>;

  abstract findProfileByShopId(shopId: string): Promise<ShippingProfileRecord | null>;

  /** Полная замена профиля бренда: методы вне запроса удаляются. */
  abstract replaceProfile(
    shopId: string,
    input: ShippingProfileInput,
  ): Promise<ShippingProfileRecord>;

  /** Активное правило с этой ставкой: `null` — ставка не настроена (`ST-04`). */
  abstract findTaxRuleByRate(rateBps: number): Promise<TaxRuleRecord | null>;

  abstract listTaxRules(): Promise<TaxRuleRecord[]>;
}

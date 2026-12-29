import { Inject, Injectable } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../../../shared/kernel/config/index.js';
import { DomainError } from '../../../shared/kernel/errors/domain-error.js';
import {
  calculateTax,
  pickDefaultQuote,
  quoteShippingProfile,
} from '../domain/shipping-calculator.js';
import type {
  ShippingProfileInput,
  ShippingProfileRecord,
  ShippingQuote,
  ShippingQuoteInput,
  TaxCalculation,
  TaxRuleRecord,
} from '../domain/shipping.entity.js';
import { ShippingRepository } from '../domain/shipping.repository.js';

/** Доставка по брендам и налоги (этап 6.2, `CRT-08…CRT-10`, `D-01`). */
@Injectable()
export class LogisticsService {
  constructor(
    private readonly shipping: ShippingRepository,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  /**
   * Расчёт методов доставки по брендам корзины. Бренд без профиля получает
   * один метод «Доставка бренда» по старой цене `Shop.shippingPriceMinor`
   * (`ST-16`): до настройки профиля checkout продолжает работать.
   */
  async quoteForShops(
    inputs: ReadonlyMap<string, ShippingQuoteInput>,
    fallback: ReadonlyMap<string, { shippingPriceMinor: number; pickupAvailable: boolean }>,
  ): Promise<Map<string, ShippingQuote[]>> {
    const shopIds = [...inputs.keys()];
    const profiles = await this.shipping.findProfilesByShopIds(shopIds);
    const byShop = new Map(profiles.map((profile) => [profile.shopId, profile]));
    const result = new Map<string, ShippingQuote[]>();

    for (const shopId of shopIds) {
      const profile = byShop.get(shopId);
      const input = inputs.get(shopId);
      if (profile && input) {
        result.set(shopId, quoteShippingProfile(profile, input));
        continue;
      }
      result.set(shopId, legacyQuotes(shopId, fallback.get(shopId)));
    }
    return result;
  }

  /** Метод по умолчанию для бренда: первый доступный. */
  defaultQuote(quotes: readonly ShippingQuote[]): ShippingQuote | null {
    return pickDefaultQuote(quotes);
  }

  async getProfile(shopId: string): Promise<ShippingProfileRecord | null> {
    return this.shipping.findProfileByShopId(shopId);
  }

  async saveProfile(shopId: string, input: ShippingProfileInput): Promise<ShippingProfileRecord> {
    return this.shipping.replaceProfile(shopId, input);
  }

  /**
   * Налоговое правило по ставке из конфига (`ST-04`). Нет правила — `422
   * TAX_MODEL_UNAVAILABLE`: считать налог «на глаз» нельзя.
   */
  async getTaxRule(): Promise<TaxRuleRecord> {
    const rule = await this.shipping.findTaxRuleByRate(this.config.TAX_RATE_BPS);
    if (!rule) {
      throw DomainError.validation(
        'TAX_MODEL_UNAVAILABLE',
        'Налоговая ставка не настроена',
        { rateBps: this.config.TAX_RATE_BPS },
      );
    }
    return rule;
  }

  async calculateTax(totalMinor: number): Promise<TaxCalculation> {
    return calculateTax(totalMinor, await this.getTaxRule());
  }

  listTaxRules(): Promise<TaxRuleRecord[]> {
    return this.shipping.listTaxRules();
  }
}

/** Методы бренда без профиля доставки: старая цена доставки и самовывоз (`ST-16`). */
function legacyQuotes(
  shopId: string,
  shop: { shippingPriceMinor: number; pickupAvailable: boolean } | undefined,
): ShippingQuote[] {
  const quotes: ShippingQuote[] = [
    {
      methodId: `legacy:${shopId}:shipping`,
      code: 'shipping',
      name: 'Доставка',
      kind: 'COURIER',
      priceMinor: shop?.shippingPriceMinor ?? 0,
      minDays: 0,
      maxDays: 0,
      isPickup: false,
      available: true,
      reason: null,
    },
  ];
  if (shop?.pickupAvailable ?? true) {
    quotes.push({
      methodId: `legacy:${shopId}:pickup`,
      code: 'pickup',
      name: 'Самовывоз',
      kind: 'PICKUP',
      priceMinor: 0,
      minDays: 0,
      maxDays: 0,
      isPickup: true,
      available: true,
      reason: null,
    });
  }
  return quotes;
}

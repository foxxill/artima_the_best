import { Injectable } from '@nestjs/common';
import { ApplicationRepository } from '../domain/application.repository.js';
import { VerificationCaseRepository } from '../domain/verification.repository.js';

/** Юрлицо продавца для карточки товара (`PDP-02`): из одобренной заявки бренда. */
export interface SellerLegalInfo {
  readonly entityType: string;
  readonly registrationData: string;
  readonly country: string | null;
}

/** Публичные сведения о бренде для витрины (`PDP-02`, `PDP-10`, `BRD-12`). */
export interface BrandPublicInfo {
  /** Значок «Бренд проверен ARTIMA»: KYC/KYB пройден (`BRD-12`). */
  readonly verified: boolean;
  /** Страна бренда из одобренной заявки (`PDP-02`, `PDP-10`). */
  readonly country: string | null;
  /** Юрлицо продавца; `null` — одобренной заявки нет или юридический блок не заполнен. */
  readonly seller: SellerLegalInfo | null;
}

/**
 * Публичные сведения о бренде для карточки товара (этап 4.3): `catalog` не читает
 * чужие таблицы, поэтому юрлицо, страну и статус проверки отдаёт `shops`.
 */
@Injectable()
export class BrandPublicService {
  constructor(
    private readonly applications: ApplicationRepository,
    private readonly verification: VerificationCaseRepository,
  ) {}

  async getBrandPublicInfo(shopId: string): Promise<BrandPublicInfo> {
    const [application, verification] = await Promise.all([
      this.applications.findApproved(shopId),
      this.verification.findByShop(shopId),
    ]);
    const payload = application?.submittedPayload ?? null;
    return {
      verified: verification?.status === 'VERIFIED',
      country: readPath(payload, ['brand', 'country']),
      seller: readSeller(payload),
    };
  }
}

/** Юридический блок заявки: тип лица и регистрационные данные обязательны оба. */
function readSeller(payload: Record<string, unknown> | null): SellerLegalInfo | null {
  const entityType = readPath(payload, ['legal', 'entityType']);
  const registrationData = readPath(payload, ['legal', 'registrationData']);
  if (entityType === null || registrationData === null) {
    return null;
  }
  return { entityType, registrationData, country: readPath(payload, ['legal', 'country']) };
}

/** Строковое поле вложенного блока payload: чужая форма отбрасывается. */
function readPath(payload: Record<string, unknown> | null, path: readonly string[]): string | null {
  let current: unknown = payload;
  for (const key of path) {
    if (typeof current !== 'object' || current === null || Array.isArray(current)) {
      return null;
    }
    current = (current as Record<string, unknown>)[key];
  }
  if (typeof current !== 'string') {
    return null;
  }
  const value = current.trim();
  return value.length > 0 ? value : null;
}

import type { SaveVerificationCaseInput, VerificationCase } from './verification.entity.js';

/** Проверка KYC/KYB бренда (этап 3.3, `STF-04`): одна запись на бренд. */
export abstract class VerificationCaseRepository {
  abstract findByShop(shopId: string): Promise<VerificationCase | null>;

  /** Бренды с пройденной проверкой (`BRD-12`): значок в директории и «новых брендах». */
  abstract listVerifiedShopIds(shopIds: readonly string[]): Promise<string[]>;

  /** Повторный старт обновляет статус и документы той же записи. */
  abstract save(input: SaveVerificationCaseInput): Promise<VerificationCase>;
}

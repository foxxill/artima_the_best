import type {
  AcceptAgreementInput,
  AgreementDocument,
  SellerAgreement,
} from './agreement.entity.js';

/** Договор продавца и его принятие брендом (этап 3.3, `STF-05`). */
export abstract class AgreementRepository {
  /** Активные версии договора: новые — первыми. */
  abstract listActiveDocuments(): Promise<AgreementDocument[]>;

  abstract findActiveByVersion(version: string): Promise<AgreementDocument | null>;

  /** Принятые брендом версии: новые — первыми. */
  abstract listAccepted(shopId: string): Promise<SellerAgreement[]>;

  /** Идемпотентно: повторное принятие той же версии возвращает существующую запись. */
  abstract accept(input: AcceptAgreementInput): Promise<SellerAgreement>;
}

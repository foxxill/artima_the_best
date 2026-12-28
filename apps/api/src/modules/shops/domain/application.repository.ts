import type { DbTransaction } from '../../../shared/kernel/persistence/transaction.js';
import type {
  AddApplicationMessageData,
  ApplicationDecisionData,
  ApplicationMessage,
  ApplicationQueueFilter,
  AssignApplicationData,
  BrandApplication,
  CreateApplicationData,
  SubmitApplicationData,
} from './application.entity.js';

/** Заявки бренда: история и переписка (этап 3.1). */
export abstract class ApplicationRepository {
  /** Активная заявка бренда: `DRAFT`, `SUBMITTED`, `IN_REVIEW` или `CHANGES_REQUESTED`. */
  abstract findActive(shopId: string, tx?: DbTransaction): Promise<BrandApplication | null>;

  /** Последняя заявка бренда независимо от стадии: нужна для правил повторной подачи. */
  abstract findLatest(shopId: string): Promise<BrandApplication | null>;

  /** Последняя одобренная заявка: из неё витрина берёт юрлицо и страну бренда (`PDP-02`). */
  abstract findApproved(shopId: string): Promise<BrandApplication | null>;

  abstract findById(id: string, tx?: DbTransaction): Promise<BrandApplication | null>;

  /** Публичный статус по токену из письма: в БД лежит только sha256. */
  abstract findByTokenHash(tokenHash: string): Promise<BrandApplication | null>;

  abstract create(data: CreateApplicationData, tx?: DbTransaction): Promise<BrandApplication>;

  /** Автосохранение черновика: `PUT /api/shops/me/application/draft`. */
  abstract saveDraft(
    applicationId: string,
    payload: Record<string, unknown>,
    tx?: DbTransaction,
  ): Promise<BrandApplication>;

  /** Подача: снимок, стадия, токен публичной ссылки и очистка прошлого решения. */
  abstract submit(data: SubmitApplicationData, tx?: DbTransaction): Promise<BrandApplication>;

  /** Решение куратора: стадия, дата, срок повторной подачи, причина листа ожидания. */
  abstract applyDecision(
    data: ApplicationDecisionData,
    tx?: DbTransaction,
  ): Promise<BrandApplication>;

  abstract withdraw(applicationId: string, tx?: DbTransaction): Promise<BrandApplication>;

  /** Очередь куратора (этап 3.2): заявки в указанных стадиях, старые — первыми. */
  abstract listQueue(filter: ApplicationQueueFilter): Promise<BrandApplication[]>;

  /** Назначение куратора: `curatorUserId` и, при взятии в работу, стадия `IN_REVIEW`. */
  abstract assign(data: AssignApplicationData, tx?: DbTransaction): Promise<BrandApplication>;

  /** Была ли у бренда отклонённая заявка: риск-флаг `REAPPLY` (этап 3.2). */
  abstract hasRejected(shopId: string): Promise<boolean>;

  abstract listMessages(applicationId: string, tx?: DbTransaction): Promise<ApplicationMessage[]>;

  abstract addMessage(
    data: AddApplicationMessageData,
    tx?: DbTransaction,
  ): Promise<ApplicationMessage>;
}

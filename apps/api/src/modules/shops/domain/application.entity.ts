/** Стадии заявки бренда (этап 3.1, PRODUCT_MAP §5.1). */
export const APPLICATION_STAGES = [
  'DRAFT',
  'SUBMITTED',
  'IN_REVIEW',
  'CHANGES_REQUESTED',
  'APPROVED',
  'REJECTED',
  'WAITLISTED',
  'WITHDRAWN',
] as const;

export type ApplicationStage = (typeof APPLICATION_STAGES)[number];

/** Авторы сообщений в переписке по заявке. */
export const APPLICATION_MESSAGE_AUTHORS = ['APPLICANT', 'CURATOR', 'SYSTEM'] as const;

export type ApplicationMessageAuthor = (typeof APPLICATION_MESSAGE_AUTHORS)[number];

/**
 * Заявка бренда на допуск: история сохраняется, активная — одна на бренд.
 * `draftPayload` — автосохранение мастера, `submittedPayload` — снимок поданной заявки.
 */
export interface BrandApplication {
  readonly id: string;
  readonly shopId: string;
  readonly stage: ApplicationStage;
  readonly draftPayload: Record<string, unknown> | null;
  readonly submittedPayload: Record<string, unknown> | null;
  readonly brandName: string | null;
  readonly contactEmail: string | null;
  readonly categoryIds: readonly string[];
  readonly priceFromMinor: number | null;
  readonly priceToMinor: number | null;
  /** sha256 токена публичной ссылки `/for-brands/application/{token}` (PUB-26). */
  readonly publicTokenHash: string | null;
  readonly submittedAt: Date | null;
  readonly decisionAt: Date | null;
  readonly reapplyAfter: Date | null;
  readonly waitlistReason: string | null;
  /** Публичный текст последнего решения: его бренд видит в кабинете. */
  readonly reviewMessage: string | null;
  /** Назначенный куратор (этап 3.2, ADM-02): staff-аккаунт, взявший заявку в работу. */
  readonly curatorUserId: string | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

/** Сообщение переписки по заявке: заявитель, куратор или системная отметка. */
export interface ApplicationMessage {
  readonly id: string;
  readonly applicationId: string;
  readonly authorRole: ApplicationMessageAuthor;
  readonly authorUserId: string | null;
  readonly body: string;
  readonly createdAt: Date;
}

/** Заявка с перепиской: ответ кабинета и публичной страницы статуса. */
export interface BrandApplicationView extends BrandApplication {
  readonly messages: readonly ApplicationMessage[];
}

export interface CreateApplicationData {
  readonly shopId: string;
  readonly draftPayload: Record<string, unknown> | null;
}

/** Снимок поданной заявки: поля, нужные очереди и письмам, вынесены в колонки. */
export interface SubmitApplicationData {
  readonly applicationId: string;
  readonly stage: ApplicationStage;
  readonly submittedPayload: Record<string, unknown>;
  readonly brandName: string;
  readonly contactEmail: string;
  readonly categoryIds: readonly string[];
  readonly priceFromMinor: number;
  readonly priceToMinor: number;
  readonly publicTokenHash: string;
  readonly submittedAt: Date;
}

/** Решение куратора по заявке: стадия, срок повторной подачи и публичный текст. */
export interface ApplicationDecisionData {
  readonly applicationId: string;
  readonly stage: ApplicationStage;
  readonly decisionAt: Date;
  readonly reapplyAfter: Date | null;
  readonly waitlistReason: string | null;
  readonly reviewMessage: string | null;
}

export interface AddApplicationMessageData {
  readonly applicationId: string;
  readonly authorRole: ApplicationMessageAuthor;
  readonly authorUserId: string | null;
  readonly body: string;
}

/** Назначение куратора (этап 3.2): `stage` меняется только при взятии в работу. */
export interface AssignApplicationData {
  readonly applicationId: string;
  readonly curatorUserId: string;
  readonly stage?: ApplicationStage;
}

/** Фильтр очереди заявок: стадии и назначенный куратор. */
export interface ApplicationQueueFilter {
  readonly stages: readonly ApplicationStage[];
  /** `undefined` — любой куратор, `null` — только неназначенные, строка — конкретный staff. */
  readonly curatorUserId?: string | null;
}

/** Публичный статус заявки по токену из письма: без внутренних полей и id. */
export interface PublicApplicationView {
  readonly stage: ApplicationStage;
  readonly brandName: string | null;
  readonly submittedAt: Date | null;
  readonly decisionAt: Date | null;
  readonly reapplyAfter: Date | null;
  readonly waitlistReason: string | null;
  readonly reviewMessage: string | null;
  readonly messages: readonly ApplicationMessage[];
}

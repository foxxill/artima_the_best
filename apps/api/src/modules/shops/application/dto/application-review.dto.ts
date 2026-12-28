import { z } from 'zod';
import { CHECKLIST_RESULTS } from '../../domain/application-checklist.js';
import { APPLICATION_RISKS } from '../../domain/application-risk.js';
import { APPLICATION_STAGES } from '../../domain/application.entity.js';
import { APPLICATION_DECISION_ACTIONS } from '../../domain/application-stage.js';
import { trimmed } from './shop.dto.js';

/** Стадии заявки по умолчанию в очереди куратора: ждут решения (этап 3.2, ADM-02). */
export const QUEUE_DEFAULT_STAGES = ['SUBMITTED', 'IN_REVIEW'] as const;

/**
 * Фильтр очереди заявок: стадия, риск и куратор. `curator=me` — мои заявки,
 * `curator=none` — неназначенные, иначе id сотрудника.
 */
export const applicationQueueQuerySchema = z.object({
  stage: z.enum(APPLICATION_STAGES).optional(),
  risk: z.enum(APPLICATION_RISKS).optional(),
  curator: z.string().trim().min(1).max(64).optional(),
});

export type ApplicationQueueQuery = z.infer<typeof applicationQueueQuerySchema>;

/** Назначение куратора: без `curatorUserId` заявка берётся в работу самим сотрудником. */
export const applicationAssignSchema = z
  .object({
    curatorUserId: z.string().trim().min(1).max(64).optional(),
  })
  .default({});

export type ApplicationAssignBody = z.infer<typeof applicationAssignSchema>;

/**
 * Решение по заявке (этап 3.2, ADM-03): чек-лист и код причины проверяет домен —
 * незаполненный чек-лист даёт `422 CHECKLIST_INCOMPLETE`, а не общий `VALIDATION_ERROR`.
 */
export const applicationDecisionSchema = z.object({
  action: z.enum(APPLICATION_DECISION_ACTIONS),
  reasonCode: z.string().trim().min(1).max(64).optional(),
  internalReason: z.string().trim().max(1000).optional(),
  publicMessage: z.string().trim().max(1000).optional(),
  /** Срок повторной подачи после отказа, дней (по умолчанию 90). */
  reapplyAfterDays: z.number().int().min(1).max(365).optional(),
  checklist: z.record(z.string().trim().min(1).max(40), z.enum(CHECKLIST_RESULTS)).optional(),
});

export type ApplicationDecisionBody = z.infer<typeof applicationDecisionSchema>;

/** Внутренняя заметка staff о бренде (этап 3.2, ADF-03). */
export const brandNoteSchema = z.object({
  body: trimmed(1, 2000),
});

export type BrandNoteBody = z.infer<typeof brandNoteSchema>;

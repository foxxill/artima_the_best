/**
 * Риск заявки для очереди куратора (этап 3.2, `ADM-02`): вычисляется из данных,
 * а не хранится. `HIGH` — есть хотя бы один риск-флаг, `LOW` — флагов нет.
 */
export const APPLICATION_RISKS = ['HIGH', 'LOW'] as const;

export type ApplicationRisk = (typeof APPLICATION_RISKS)[number];

/** Риск-флаги заявки: риск-категория и повторная подача после отказа. */
export const APPLICATION_RISK_FLAGS = ['RISK_CATEGORY', 'REAPPLY'] as const;

export type ApplicationRiskFlag = (typeof APPLICATION_RISK_FLAGS)[number];

export interface ApplicationRiskInput {
  /** Категории заявки. */
  readonly categoryIds: readonly string[];
  /** Подмножество `categoryIds`, попавшее в список риск-категорий (`MODERATION_RISK_CATEGORY_SLUGS`). */
  readonly riskyCategoryIds: readonly string[];
  /** У бренда уже была отклонённая заявка: подача повторная. */
  readonly previousRejected: boolean;
}

export interface ApplicationRiskResult {
  readonly risk: ApplicationRisk;
  readonly flags: readonly ApplicationRiskFlag[];
}

export function applicationRisk(input: ApplicationRiskInput): ApplicationRiskResult {
  const risky = new Set(input.riskyCategoryIds);
  const flags: ApplicationRiskFlag[] = [];
  if (input.categoryIds.some((id) => risky.has(id))) {
    flags.push('RISK_CATEGORY');
  }
  if (input.previousRejected) {
    flags.push('REAPPLY');
  }
  return { risk: flags.length > 0 ? 'HIGH' : 'LOW', flags };
}

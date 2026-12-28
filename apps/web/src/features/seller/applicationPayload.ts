import type { ApplicationPayload, BrandApplication } from '../../api/types';

/** Шаг мастера заявки: блоки PRODUCT_MAP §4.1, которые он закрывает. */
export interface ApplicationStep {
  readonly id: string;
  readonly title: string;
  readonly blocks: readonly string[];
}

export const APPLICATION_STEPS: readonly ApplicationStep[] = [
  { id: 'contact', title: 'Контакт', blocks: ['contact'] },
  { id: 'brand', title: 'Бренд', blocks: ['brand'] },
  { id: 'legal', title: 'Юридические данные', blocks: ['legal'] },
  { id: 'categories', title: 'Категории и цены', blocks: ['categories'] },
  { id: 'portfolio', title: 'Портфолио', blocks: ['portfolio'] },
  { id: 'authorship', title: 'Авторство и права', blocks: ['authorship'] },
  { id: 'production', title: 'Производство', blocks: ['production'] },
  { id: 'logistics', title: 'Логистика', blocks: ['logistics'] },
  { id: 'policies', title: 'Политики и согласия', blocks: ['policies', 'consents'] },
  { id: 'extra', title: 'Дополнительно', blocks: ['extra'] },
];

/** Минимум и максимум работ портфолио (PRODUCT_MAP §4.1). */
export const MIN_PORTFOLIO_WORKS = 5;
export const MAX_PORTFOLIO_WORKS = 15;

/** Черновик мастера: сохранённый payload или пустой объект. */
export function initialPayload(application: BrandApplication | null): ApplicationPayload {
  return application?.draftPayload ?? application?.submittedPayload ?? {};
}

/** Шаг мастера, к которому относится путь из `422 APPLICATION_INCOMPLETE`. */
export function stepForMissing(path: string): number {
  const block = path.split('.')[0] ?? '';
  const index = APPLICATION_STEPS.findIndex((step) => step.blocks.includes(block));
  return index >= 0 ? index : 0;
}

/** Путь поля или его блок помечены сервером как незаполненные. */
export function isMissing(missing: readonly string[], path: string): boolean {
  return missing.some((item) => item === path || path.startsWith(`${item}.`));
}

/** Строки из textarea: по одной ссылке/значению на строку. */
export function linesToList(value: string): string[] {
  return value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

/** Суммы в форме вводятся в рублях, API принимает целые копейки. */
export function rublesToMinor(value: string): number | undefined {
  const normalized = value.replace(',', '.').trim();
  if (normalized.length === 0) {
    return undefined;
  }
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? Math.round(parsed * 100) : undefined;
}

export function minorToRubles(value: number | undefined): string {
  return value === undefined ? '' : String(value / 100);
}

/**
 * Можно ли открыть мастер: черновик, уточнения, отзыв и отказ после срока
 * повторной подачи. Поданная и рассмотренная заявка редактированию не подлежит.
 */
export function canEditApplication(
  application: BrandApplication | null,
  now: Date = new Date(),
): boolean {
  if (!application) {
    return true;
  }
  if (
    application.stage === 'DRAFT' ||
    application.stage === 'CHANGES_REQUESTED' ||
    application.stage === 'WITHDRAWN'
  ) {
    return true;
  }
  if (application.stage === 'REJECTED') {
    return (
      !application.reapplyAfter ||
      now.getTime() >= new Date(application.reapplyAfter).getTime()
    );
  }
  return false;
}

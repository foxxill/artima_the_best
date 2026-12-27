import type { NotificationChannel } from './notification-event.entity.js';

/** Плейсхолдер шаблона: `{{name}}`, пробелы внутри скобок допустимы. */
const PLACEHOLDER_PATTERN = /\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g;

/** Шаблон письма: одна активная версия на пару `(code, channel)` (ADR-0010). */
export interface NotificationTemplateRecord {
  readonly id: string;
  readonly code: string;
  readonly channel: NotificationChannel;
  readonly version: number;
  readonly subject: string;
  readonly body: string;
  readonly variables: readonly string[];
  readonly isActive: boolean;
}

/** Готовое письмо: тема и текст после подстановки переменных. */
export interface RenderedNotification {
  readonly subject: string;
  readonly text: string;
}

/**
 * Рендер — простая подстановка с явным списком переменных (ADR-0010):
 * - плейсхолдер, которого нет в `variables`, — ошибка шаблона (опубликовать нельзя);
 * - переменная из `variables`, которой нет в данных, — ошибка вызова, а не пустая строка:
 *   иначе письмо уйдёт с «Здравствуйте, !».
 * Лишние ключи в данных игнорируются: шаблон решает, что ему нужно.
 */
export function renderNotification(
  template: NotificationTemplateRecord,
  data: Readonly<Record<string, string>>,
): RenderedNotification {
  const declared = new Set(template.variables);
  for (const source of [template.subject, template.body]) {
    for (const name of placeholderNames(source)) {
      if (!declared.has(name)) {
        throw new Error(`TEMPLATE_VARIABLE_UNDECLARED: ${name}`);
      }
    }
  }

  const missing = template.variables.filter((name) => !(name in data));
  if (missing.length > 0) {
    throw new Error(`TEMPLATE_VARIABLE_MISSING: ${missing.join(', ')}`);
  }

  const fill = (source: string): string =>
    source.replace(PLACEHOLDER_PATTERN, (_match, name: string) => data[name] ?? '');

  return { subject: fill(template.subject), text: fill(template.body) };
}

/** Имена плейсхолдеров в тексте: нужны для проверки объявленных переменных. */
export function placeholderNames(source: string): string[] {
  return [...source.matchAll(PLACEHOLDER_PATTERN)].map((match) => match[1] ?? '');
}

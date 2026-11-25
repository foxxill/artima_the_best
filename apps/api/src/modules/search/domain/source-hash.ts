import { createHash } from 'node:crypto';

/**
 * `model` входит в хеш: смена модели инвалидирует все векторы автоматически,
 * без отдельной миграции флага (MVP §7.2).
 */
export function hashDocument(document: string, model: string): string {
  return createHash('sha256').update(`${model}\n${document}`).digest('hex');
}

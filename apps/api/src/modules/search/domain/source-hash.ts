import { createHash } from 'node:crypto';

/**
 * `model` и `dimensions` входят в хеш: смена модели или размерности инвалидирует
 * все векторы автоматически, без отдельной миграции флага (MVP §7.2).
 */
export function hashDocument(document: string, model: string, dimensions: number): string {
  return createHash('sha256').update(`${model}:${dimensions}\n${document}`).digest('hex');
}

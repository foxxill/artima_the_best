/**
 * Нарушение уникального индекса. Проверка по коду, а не по классу ошибки:
 * так репозитории не тянут типы из сгенерированного клиента.
 */
export function uniqueViolationTargets(error: unknown): string[] | null {
  if (typeof error !== 'object' || error === null || !('code' in error)) {
    return null;
  }
  if ((error as { code?: unknown }).code !== 'P2002') {
    return null;
  }

  const target = (error as { meta?: { target?: unknown } }).meta?.target;
  if (Array.isArray(target)) {
    return target.filter((item): item is string => typeof item === 'string');
  }
  if (typeof target === 'string') {
    return [target];
  }
  return [];
}

export function isUniqueViolation(error: unknown): boolean {
  return uniqueViolationTargets(error) !== null;
}

/**
 * Уникальность конкретного поля. Prisma с драйвер-адаптером называет цель по-разному:
 * список колонок, имя индекса (`Product_shopId_slug_key`) или только текст в `message`.
 * Поэтому проверяем и `meta.target`, и сообщение.
 */
export function isUniqueViolationOn(error: unknown, field: string): boolean {
  const targets = uniqueViolationTargets(error);
  if (!targets) {
    return false;
  }
  if (targets.some((target) => target.includes(field))) {
    return true;
  }

  const message = (error as { message?: unknown }).message;
  return typeof message === 'string' && message.includes(field);
}

/**
 * Нарушение CHECK-ограничения. Prisma с драйвер-адаптером кладёт текст ошибки Postgres
 * в `message` (иногда в `meta.message`), поэтому ищем имя ограничения в обоих местах.
 */
export function violatesConstraint(error: unknown, constraint: string): boolean {
  if (typeof error !== 'object' || error === null) {
    return false;
  }

  const meta = (error as { meta?: unknown }).meta;
  if (meta && typeof meta === 'object') {
    const metaMessage = (meta as { message?: unknown }).message;
    if (typeof metaMessage === 'string' && metaMessage.includes(constraint)) {
      return true;
    }
  }

  const message = (error as { message?: unknown }).message;
  return typeof message === 'string' && message.includes(constraint);
}


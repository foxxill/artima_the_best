export type EmbeddingJobStatus = 'PENDING' | 'RUNNING' | 'DONE' | 'FAILED';

export const MAX_EMBEDDING_ATTEMPTS = 5;

/** База экспоненциальной паузы между попытками (MVP §7.3). */
export const EMBEDDING_RETRY_BASE_MS = 30_000;

/**
 * `runAfter = now + 30s * 2^attempts`. `attempts` уже увеличен при захвате задачи,
 * поэтому первая пауза — 60 с.
 */
export function nextRunAfter(attempts: number, now: Date = new Date()): Date {
  const safeAttempts = Math.max(1, Math.trunc(attempts));
  return new Date(now.getTime() + EMBEDDING_RETRY_BASE_MS * 2 ** safeAttempts);
}

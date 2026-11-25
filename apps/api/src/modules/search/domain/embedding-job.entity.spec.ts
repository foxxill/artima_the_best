import { describe, expect, it } from 'vitest';
import { EMBEDDING_RETRY_BASE_MS, nextRunAfter } from './embedding-job.entity.js';

describe('nextRunAfter', () => {
  const now = new Date('2026-01-01T00:00:00.000Z');

  it('растёт экспоненциально от числа попыток', () => {
    expect(nextRunAfter(1, now).getTime() - now.getTime()).toBe(2 * EMBEDDING_RETRY_BASE_MS);
    expect(nextRunAfter(3, now).getTime() - now.getTime()).toBe(8 * EMBEDDING_RETRY_BASE_MS);
  });

  it('не уходит в прошлое при нуле и мусоре', () => {
    expect(nextRunAfter(0, now).getTime()).toBeGreaterThan(now.getTime());
    expect(nextRunAfter(-5, now).getTime()).toBe(now.getTime() + 2 * EMBEDDING_RETRY_BASE_MS);
  });
});

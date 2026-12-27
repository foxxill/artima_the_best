import { apiRequest } from './client';
import type { SystemStatus } from './types';

/**
 * Системный статус витрины (этап 0.3 программы): флаги, баннер, обслуживание и время
 * сервера. Публичный маршрут — нужен до входа.
 */
export function getSystemStatus(): Promise<SystemStatus> {
  return apiRequest<SystemStatus>('/system/status');
}

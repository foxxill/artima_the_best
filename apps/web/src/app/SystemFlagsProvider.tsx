import { useQuery } from '@tanstack/react-query';
import { createContext, useContext, type ReactNode } from 'react';
import { getSystemStatus } from '../api/system';
import type { SystemStatus } from '../api/types';

const STATUS_KEY = ['system', 'status'] as const;

/**
 * Флаги витрины (этап 0.3 программы): один запрос `GET /api/system/status` на всё
 * приложение. Пока ответа нет, блоки считаются включёнными — витрина не «прыгает»
 * при медленной сети, а выключенный флаг всё равно скрывает блок после загрузки.
 */
const SystemStatusContext = createContext<SystemStatus | null>(null);

export function useSystemStatus(): SystemStatus | null {
  return useContext(SystemStatusContext);
}

/** Значение флага: неизвестный или ещё не загруженный флаг — `true`. */
export function useFlag(key: string): boolean {
  const status = useSystemStatus();
  if (!status) {
    return true;
  }
  return status.flags[key] ?? true;
}

export function SystemFlagsProvider({ children }: { readonly children: ReactNode }) {
  const { data } = useQuery({
    queryKey: STATUS_KEY,
    queryFn: getSystemStatus,
    staleTime: 60_000,
    retry: false,
  });

  return <SystemStatusContext value={data ?? null}>{children}</SystemStatusContext>;
}

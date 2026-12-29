import { useSystemStatus } from '../app/SystemFlagsProvider';
import type { BannerLevel } from '../api/types';

const LEVEL_CLASS: Record<BannerLevel, string> = {
  info: 'bg-ink text-paper',
  warning: 'bg-signal-strong text-paper',
  critical: 'bg-signal-strong text-paper',
};

/**
 * Системный баннер в шапке (этап 0.3 программы): текст и уровень приходят из
 * `GET /api/system/status`, поэтому объявление появляется без релиза.
 */
export function SystemBanner() {
  const status = useSystemStatus();
  if (!status?.banner) {
    return null;
  }
  const { text, level } = status.banner;

  return (
    <div role="status" className={`px-4 py-2 text-center text-sm ${LEVEL_CLASS[level]}`}>
      {text}
    </div>
  );
}

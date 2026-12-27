/** Уровни системного баннера (этап 0.3 программы): строка в БД, набор — в коде. */
export const BANNER_LEVELS = ['info', 'warning', 'critical'] as const;
export type BannerLevel = (typeof BANNER_LEVELS)[number];

/** Области действия флага: где его читают. */
export const FLAG_SCOPES = ['web', 'api', 'both'] as const;
export type FlagScope = (typeof FLAG_SCOPES)[number];

export interface FeatureFlagView {
  readonly key: string;
  readonly enabled: boolean;
  readonly scope: FlagScope;
  readonly version: number;
  readonly comment: string | null;
  readonly updatedAt: Date;
}

export interface BannerRecord {
  readonly text: string;
  readonly level: BannerLevel;
  readonly startsAt: Date;
  readonly endsAt: Date | null;
  readonly updatedAt: Date;
}

export interface MaintenanceWindowRecord {
  readonly id: string;
  readonly startsAt: Date;
  readonly endsAt: Date;
  readonly message: string;
}

/** Баннер, который нужно показать прямо сейчас. */
export interface ActiveBanner {
  readonly text: string;
  readonly level: BannerLevel;
  readonly startsAt: Date;
  readonly endsAt: Date | null;
}

/** Действующее окно обслуживания: `endsAt` всегда есть — окно не бесконечно. */
export interface ActiveMaintenance {
  readonly id: string;
  readonly startsAt: Date;
  readonly endsAt: Date;
  readonly message: string;
}

/** Всё, что нужно витрине одним запросом: `GET /api/system/status`. */
export interface SystemStatus {
  readonly flags: Readonly<Record<string, boolean>>;
  readonly banner: ActiveBanner | null;
  readonly maintenance: ActiveMaintenance | null;
  readonly serverTime: Date;
}

export function isBannerActive(banner: BannerRecord, now: Date): boolean {
  return banner.startsAt.getTime() <= now.getTime() &&
    (banner.endsAt === null || banner.endsAt.getTime() > now.getTime());
}

export function isMaintenanceActive(
  window: MaintenanceWindowRecord,
  now: Date,
): boolean {
  return window.startsAt.getTime() <= now.getTime() && window.endsAt.getTime() > now.getTime();
}

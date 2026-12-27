import type {
  BannerRecord,
  FeatureFlagView,
  MaintenanceWindowRecord,
} from './system-state.entity.js';

export interface FeatureFlagPatch {
  readonly enabled?: boolean;
  readonly comment?: string | null;
}

export interface BannerInput {
  readonly text: string;
  readonly level: string;
  readonly startsAt: Date;
  readonly endsAt: Date | null;
}

export interface MaintenanceInput {
  readonly startsAt: Date;
  readonly endsAt: Date;
  readonly message: string;
}

/**
 * Состояние платформы для витрины и админки (этап 0.3 программы): флаги, баннер, окна
 * обслуживания. Владелец схемы `platform` — этот модуль, наружу отдаётся только чтение
 * через сервис.
 */
export abstract class SystemStateRepository {
  abstract listFlags(): Promise<FeatureFlagView[]>;
  abstract findFlag(key: string): Promise<FeatureFlagView | null>;
  /** Обновление флага: `null` — флага нет (`404 FLAG_NOT_FOUND`). */
  abstract updateFlag(key: string, patch: FeatureFlagPatch): Promise<FeatureFlagView | null>;

  abstract findBanner(): Promise<BannerRecord | null>;
  abstract upsertBanner(input: BannerInput): Promise<BannerRecord>;
  abstract deleteBanner(): Promise<boolean>;

  /** Все окна, которые ещё не закончились: действующие и запланированные. */
  abstract listUpcomingMaintenance(now: Date): Promise<MaintenanceWindowRecord[]>;
  abstract createMaintenance(input: MaintenanceInput): Promise<MaintenanceWindowRecord>;
  /** Удаление окон, закончившихся раньше `before`: housekeeping воркера. */
  abstract deleteMaintenanceEndedBefore(before: Date): Promise<number>;
}

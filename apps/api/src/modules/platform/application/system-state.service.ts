import { Injectable, Logger } from '@nestjs/common';
import { DomainError } from '../../../shared/kernel/errors/domain-error.js';
import type {
  ActiveBanner,
  ActiveMaintenance,
  FeatureFlagView,
  SystemStatus,
} from '../domain/system-state.entity.js';
import { isBannerActive } from '../domain/system-state.entity.js';
import {
  SystemStateRepository,
  type FeatureFlagPatch,
} from '../domain/system-state.repository.js';
import type {
  BannerBody,
  FeatureFlagPatchBody,
  MaintenanceWindowBody,
} from './dto/system.dto.js';

/** Кэш проверки обслуживания: интерсептор спрашивает её на каждый изменяющий запрос. */
const MAINTENANCE_CACHE_MS = 5_000;
/** Сколько хранить закончившиеся окна: аудит и разбор инцидентов. */
const MAINTENANCE_RETENTION_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Публичный API `platform` для системных поверхностей (этап 0.3 программы): флаги, баннер,
 * окна обслуживания. Чтение статуса отдаётся витрине одним запросом, проверка обслуживания
 * кэшируется на несколько секунд, чтобы не бить БД на каждый запрос.
 */
@Injectable()
export class SystemStateService {
  private readonly logger = new Logger(SystemStateService.name);
  private maintenanceCache: {
    readonly active: ActiveMaintenance | null;
    readonly at: number;
  } | null = null;
  /** Последнее известное состояние для воркера: логируем только переходы. */
  private lastMaintenanceKey: string | null = null;

  constructor(private readonly state: SystemStateRepository) {}

  async status(now: Date = new Date()): Promise<SystemStatus> {
    const [flags, banner, maintenance] = await Promise.all([
      this.statusFlags(),
      this.activeBanner(now),
      this.activeMaintenance(now),
    ]);
    return { flags, banner, maintenance, serverTime: now };
  }

  async listFlags(): Promise<FeatureFlagView[]> {
    return this.state.listFlags();
  }

  /** `404 FLAG_NOT_FOUND`: новые флаги появляются миграцией/сидом, а не админкой. */
  async setFlag(key: string, patch: FeatureFlagPatchBody): Promise<FeatureFlagView> {
    const normalized: FeatureFlagPatch = {
      ...(patch.enabled !== undefined ? { enabled: patch.enabled } : {}),
      ...(patch.comment !== undefined ? { comment: patch.comment } : {}),
    };
    const updated = await this.state.updateFlag(key, normalized);
    if (!updated) {
      throw DomainError.notFound('FLAG_NOT_FOUND', `Флаг ${key} не найден`);
    }
    return updated;
  }

  /** Баннер: возвращается только если он действует прямо сейчас. */
  async setBanner(body: BannerBody): Promise<ActiveBanner | null> {
    const record = await this.state.upsertBanner({
      text: body.text,
      level: body.level,
      startsAt: new Date(body.startsAt),
      endsAt: body.endsAt === null ? null : new Date(body.endsAt),
    });
    return isBannerActive(record, new Date())
      ? {
          text: record.text,
          level: record.level,
          startsAt: record.startsAt,
          endsAt: record.endsAt,
        }
      : null;
  }

  async clearBanner(): Promise<void> {
    await this.state.deleteBanner();
  }

  /** Действующий баннер для админской формы: то же, что видит витрина. */
  async getBanner(): Promise<ActiveBanner | null> {
    return this.activeBanner(new Date());
  }

  /** Создание окна обслуживания: пересечения допускаются — действует самое раннее. */
  async scheduleMaintenance(body: MaintenanceWindowBody): Promise<ActiveMaintenance> {
    const startsAt = new Date(body.startsAt);
    const endsAt = new Date(body.endsAt);
    if (endsAt.getTime() <= Date.now()) {
      throw DomainError.validation(
        'VALIDATION_ERROR',
        'Окно обслуживания должно заканчиваться в будущем',
      );
    }
    const created = await this.state.createMaintenance({
      startsAt,
      endsAt,
      message: body.message,
    });
    this.invalidateMaintenanceCache();
    return {
      id: created.id,
      startsAt: created.startsAt,
      endsAt: created.endsAt,
      message: created.message,
    };
  }

  /**
   * Действующее окно обслуживания или `null`. Результат кэшируется на
   * `MAINTENANCE_CACHE_MS`; админские изменения сбрасывают кэш явно.
   */
  async activeMaintenance(now: Date = new Date()): Promise<ActiveMaintenance | null> {
    if (this.maintenanceCache && now.getTime() - this.maintenanceCache.at < MAINTENANCE_CACHE_MS) {
      return this.maintenanceCache.active;
    }
    const windows = await this.state.listUpcomingMaintenance(now);
    const current = windows.find(
      (window) =>
        window.startsAt.getTime() <= now.getTime() && window.endsAt.getTime() > now.getTime(),
    );
    const active = current
      ? {
          id: current.id,
          startsAt: current.startsAt,
          endsAt: current.endsAt,
          message: current.message,
        }
      : null;
    this.maintenanceCache = { active, at: now.getTime() };
    return active;
  }

  async isMaintenanceActive(now: Date = new Date()): Promise<boolean> {
    return (await this.activeMaintenance(now)) !== null;
  }

  invalidateMaintenanceCache(): void {
    this.maintenanceCache = null;
  }

  /**
   * Тик воркера: логирует переходы состояния и чистит старые окна. Само переключение
   * режима не требует записи — окно действует по времени, поэтому «включение» и
   * «выключение» обслуживания происходят без деплоя и без мутации данных.
   */
  async syncMaintenance(now: Date = new Date()): Promise<{
    readonly started: boolean;
    readonly ended: boolean;
    readonly cleaned: number;
  }> {
    this.invalidateMaintenanceCache();
    const active = await this.activeMaintenance(now);
    const key = active ? `${active.startsAt.toISOString()}..${active.endsAt.toISOString()}` : null;
    const started = key !== null && key !== this.lastMaintenanceKey;
    const ended = key === null && this.lastMaintenanceKey !== null;
    if (started) {
      this.logger.warn(`Режим обслуживания включён до ${active?.endsAt.toISOString() ?? ''}`);
    }
    if (ended) {
      this.logger.log('Режим обслуживания выключен');
    }
    this.lastMaintenanceKey = key;

    const cleaned = await this.state.deleteMaintenanceEndedBefore(
      new Date(now.getTime() - MAINTENANCE_RETENTION_DAYS * DAY_MS),
    );
    if (cleaned > 0) {
      this.logger.log(`Удалено завершённых окон обслуживания: ${cleaned}`);
    }
    return { started, ended, cleaned };
  }

  private async statusFlags(): Promise<Readonly<Record<string, boolean>>> {
    const flags = await this.state.listFlags();
    return Object.fromEntries(flags.map((flag) => [flag.key, flag.enabled]));
  }

  private async activeBanner(now: Date): Promise<ActiveBanner | null> {
    const banner = await this.state.findBanner();
    if (!banner || !isBannerActive(banner, now)) {
      return null;
    }
    return {
      text: banner.text,
      level: banner.level,
      startsAt: banner.startsAt,
      endsAt: banner.endsAt,
    };
  }
}

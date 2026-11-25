import { Injectable, Logger } from '@nestjs/common';
import { PlatformSettingRepository } from '../domain/platform-setting.repository.js';

/**
 * Публичный API `platform`: настройки, которые меняются без релиза (MVP §7.5).
 * До появления админки значения задаются seed-ом миграции.
 */
@Injectable()
export class PlatformSettingsService {
  private readonly logger = new Logger(PlatformSettingsService.name);

  constructor(private readonly settings: PlatformSettingRepository) {}

  /**
   * Числовая настройка с запасным значением: отсутствие или мусор в JSON
   * не должны ломать выдачу. `fallback` возвращается и при невалидном типе.
   */
  async getNumber(key: string, fallback: number): Promise<number> {
    const raw = await this.settings.find(key);
    if (raw === null) {
      return fallback;
    }
    if (typeof raw === 'number' && Number.isFinite(raw)) {
      return raw;
    }
    this.logger.warn(`настройка ${key} не число: ${JSON.stringify(raw)} — используется ${fallback}`);
    return fallback;
  }

  async setNumber(key: string, value: number): Promise<void> {
    if (!Number.isFinite(value)) {
      throw new Error(`PLATFORM_SETTING_INVALID: ${key} должно быть конечным числом`);
    }
    await this.settings.upsert(key, value);
  }
}

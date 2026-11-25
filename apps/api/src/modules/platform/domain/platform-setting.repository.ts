/**
 * Хранилище настроек платформы. Значение — сырой JSON: тип проверяет сервис,
 * а не БД (MVP §7.5).
 */
export abstract class PlatformSettingRepository {
  /** `null` — настройки нет; невалидный JSON вернётся как есть. */
  abstract find(key: string): Promise<unknown | null>;

  abstract upsert(key: string, value: unknown): Promise<void>;
}

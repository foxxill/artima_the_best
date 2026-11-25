import { describe, expect, it, vi } from 'vitest';
import type { PlatformSettingRepository } from '../domain/platform-setting.repository.js';
import { PlatformSettingsService } from './platform-settings.service.js';

function create(raw: unknown | null) {
  const repository = {
    find: vi.fn(async () => raw),
    upsert: vi.fn(async () => undefined),
  };
  const service = new PlatformSettingsService(
    repository as unknown as PlatformSettingRepository,
  );
  return { repository, service };
}

describe('PlatformSettingsService', () => {
  it('возвращает сохранённое число', async () => {
    const { service } = create(0.82);
    await expect(service.getNumber('similar_threshold', 0.75)).resolves.toBe(0.82);
  });

  it('отсутствие настройки — запасное значение', async () => {
    const { service } = create(null);
    await expect(service.getNumber('similar_threshold', 0.75)).resolves.toBe(0.75);
  });

  it('мусор в JSON не ломает выдачу: строка или объект дают fallback', async () => {
    await expect(create('0.9').service.getNumber('k', 0.75)).resolves.toBe(0.75);
    await expect(create({ value: 0.9 }).service.getNumber('k', 0.75)).resolves.toBe(0.75);
    await expect(create(Number.NaN).service.getNumber('k', 0.75)).resolves.toBe(0.75);
  });

  it('setNumber пишет число и отвергает NaN', async () => {
    const { repository, service } = create(null);

    await service.setNumber('similar_threshold', 0.7);
    expect(repository.upsert).toHaveBeenCalledWith('similar_threshold', 0.7);

    await expect(service.setNumber('similar_threshold', Number.POSITIVE_INFINITY)).rejects.toThrow(
      'PLATFORM_SETTING_INVALID',
    );
  });
});

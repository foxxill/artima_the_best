import { describe, expect, it, vi } from 'vitest';
import type {
  BannerRecord,
  FeatureFlagView,
  MaintenanceWindowRecord,
} from '../domain/system-state.entity.js';
import type {
  BannerInput,
  FeatureFlagPatch,
  MaintenanceInput,
  SystemStateRepository,
} from '../domain/system-state.repository.js';
import { SystemStateService } from './system-state.service.js';

const flag = (patch: Partial<FeatureFlagView> = {}): FeatureFlagView => ({
  key: 'web.home.promo',
  enabled: true,
  scope: 'web',
  version: 1,
  comment: null,
  updatedAt: new Date('2026-12-01T00:00:00.000Z'),
  ...patch,
});

interface Stubs {
  readonly flags?: FeatureFlagView[];
  readonly banner?: BannerRecord | null;
  readonly windows?: MaintenanceWindowRecord[];
  readonly updateFlagResult?: FeatureFlagView | null;
  readonly cleaned?: number;
}

function build(stubs: Stubs = {}) {
  const repository = {
    listFlags: vi.fn(async () => stubs.flags ?? [flag()]),
    findFlag: vi.fn(async () => flag()),
    updateFlag: vi.fn(async (_key: string, _patch: FeatureFlagPatch) =>
      stubs.updateFlagResult === undefined ? flag({ enabled: false, version: 2 }) : stubs.updateFlagResult,
    ),
    findBanner: vi.fn(async () => stubs.banner ?? null),
    upsertBanner: vi.fn(async (input: BannerInput) => ({
      text: input.text,
      level: input.level as BannerRecord['level'],
      startsAt: input.startsAt,
      endsAt: input.endsAt,
      updatedAt: new Date('2026-12-01T00:00:00.000Z'),
    })),
    deleteBanner: vi.fn(async () => true),
    listUpcomingMaintenance: vi.fn(async () => stubs.windows ?? []),
    createMaintenance: vi.fn(async (input: MaintenanceInput) => ({ id: 'm1', ...input })),
    deleteMaintenanceEndedBefore: vi.fn(async () => stubs.cleaned ?? 0),
  };
  const service = new SystemStateService(repository as unknown as SystemStateRepository);
  return { service, repository };
}

const now = new Date('2026-12-27T12:00:00.000Z');
const window = (patch: Partial<MaintenanceWindowRecord> = {}): MaintenanceWindowRecord => ({
  id: 'w1',
  startsAt: new Date('2026-12-27T11:00:00.000Z'),
  endsAt: new Date('2026-12-27T13:00:00.000Z'),
  message: 'Обновляем витрину',
  ...patch,
});

describe('SystemStateService.status', () => {
  it('отдаёт флаги словарём и время сервера', async () => {
    const { service } = build();

    const status = await service.status(now);

    expect(status.flags).toEqual({ 'web.home.promo': true });
    expect(status.serverTime).toEqual(now);
    expect(status.banner).toBeNull();
    expect(status.maintenance).toBeNull();
  });

  it('показывает баннер только внутри периода', async () => {
    const active = build({
      banner: {
        text: 'Техработы в ночь',
        level: 'warning',
        startsAt: new Date('2026-12-27T00:00:00.000Z'),
        endsAt: new Date('2026-12-28T00:00:00.000Z'),
        updatedAt: now,
      },
    });
    expect((await active.service.status(now)).banner).toMatchObject({ level: 'warning' });

    const expired = build({
      banner: {
        text: 'Техработы в ночь',
        level: 'warning',
        startsAt: new Date('2026-12-20T00:00:00.000Z'),
        endsAt: new Date('2026-12-21T00:00:00.000Z'),
        updatedAt: now,
      },
    });
    expect((await expired.service.status(now)).banner).toBeNull();
  });

  it('действующее окно обслуживания попадает в статус', async () => {
    const { service } = build({ windows: [window()] });

    expect((await service.status(now)).maintenance).toMatchObject({
      message: 'Обновляем витрину',
    });
  });
});

describe('SystemStateService.setFlag', () => {
  it('неизвестный ключ — 404 FLAG_NOT_FOUND', async () => {
    const { service } = build({ updateFlagResult: null });

    await expect(service.setFlag('nope', { enabled: true })).rejects.toMatchObject({
      code: 'FLAG_NOT_FOUND',
      httpStatus: 404,
    });
  });

  it('передаёт только переданные поля', async () => {
    const { service, repository } = build();

    await service.setFlag('web.home.promo', { enabled: false });

    expect(repository.updateFlag).toHaveBeenCalledWith('web.home.promo', { enabled: false });
  });
});

describe('SystemStateService.maintenance', () => {
  it('кэширует проверку обслуживания', async () => {
    const { service, repository } = build({ windows: [window()] });

    await service.isMaintenanceActive(now);
    await service.isMaintenanceActive(new Date(now.getTime() + 1_000));

    expect(repository.listUpcomingMaintenance).toHaveBeenCalledTimes(1);
  });

  it('будущее окно сдвигает границу активации', async () => {
    const { service } = build({
      windows: [window({ startsAt: new Date('2026-12-28T00:00:00.000Z'), endsAt: new Date('2026-12-28T02:00:00.000Z') })],
    });

    expect(await service.isMaintenanceActive(now)).toBe(false);
    expect(
      await service.isMaintenanceActive(new Date('2026-12-28T01:00:00.000Z')),
    ).toBe(true);
  });

  it('прошедшее окно обслуживания отклоняется — 422', async () => {
    const { service } = build();

    await expect(
      service.scheduleMaintenance({
        startsAt: '2026-12-01T10:00:00.000Z',
        endsAt: '2026-12-01T12:00:00.000Z',
        message: 'Старое окно',
      }),
    ).rejects.toMatchObject({ code: 'VALIDATION_ERROR', httpStatus: 422 });
  });

  it('syncMaintenance логирует переходы и чистит старые окна', async () => {
    const { service } = build({ cleaned: 3 });

    const first = await service.syncMaintenance(now);
    expect(first).toMatchObject({ started: false, ended: false, cleaned: 3 });

    const second = await service.syncMaintenance(new Date(now.getTime() + 60_000));
    expect(second.cleaned).toBe(3);
  });
});

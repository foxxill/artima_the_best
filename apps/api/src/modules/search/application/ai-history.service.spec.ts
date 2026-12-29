import { describe, expect, it, vi } from 'vitest';
import type { AppConfig } from '../../../shared/kernel/config/index.js';
import type { AuthService } from '../../identity/index.js';
import type { MediaService } from '../../media/index.js';
import type { ImageReferenceRecord } from '../domain/image-reference.entity.js';
import type { SearchRepository } from '../domain/search.repository.js';
import { AiHistoryService } from './ai-history.service.js';

const NOW = new Date('2026-12-29T10:00:00.000Z');
const LATER = new Date('2026-12-29T11:00:00.000Z');

function setup(options: { optIn?: boolean; referenceUserId?: string } = {}) {
  const repository = {
    findUserSearchQueries: vi.fn(async () => [
      {
        id: 'q1',
        raw: 'синяя ваза',
        normalized: 'синяя ваза',
        intent: 'PRODUCT' as const,
        createdAt: NOW,
        expiresAt: new Date('2027-06-27T10:00:00.000Z'),
      },
    ]),
    findUserImageReferences: vi.fn(async () => [
      {
        id: 'ref-1',
        mediaId: 'media-1',
        features: [{ code: 'color', name: 'Цвет', value: 'Синий' }],
        status: 'READY',
        createdAt: LATER,
        expiresAt: new Date('2027-06-27T11:00:00.000Z'),
      },
    ]),
    deleteUserSearchQueries: vi.fn(async () => 1),
    deleteUserSearchQuery: vi.fn(async () => false),
    findImageReference: vi.fn(async (): Promise<ImageReferenceRecord | null> => ({
      id: 'ref-1',
      userId: options.referenceUserId ?? 'u1',
      guestSessionId: null,
      mediaId: 'media-1',
      model: 'fake-model',
      features: [],
      status: 'READY',
      expiresAt: new Date('2027-06-27T11:00:00.000Z'),
      vector: [1, 0],
    })),
    deleteImageReference: vi.fn(async () => undefined),
  };
  const media = {
    detachReferenceMedia: vi.fn(async () => undefined),
    deleteReference: vi.fn(async () => undefined),
  };
  const identity = {
    getAiTrainingOptIn: vi.fn(async () => options.optIn ?? false),
    setAiTrainingOptIn: vi.fn(async (_id: string, optIn: boolean) => optIn),
  };
  const config = {
    AI_HISTORY_TTL_DAYS: 180,
    AI_IMAGE_REFERENCE_TTL_DAYS: 30,
  } as unknown as AppConfig;

  const service = new AiHistoryService(
    repository as unknown as SearchRepository,
    media as unknown as MediaService,
    identity as unknown as AuthService,
    config,
  );
  return { service, repository, media, identity };
}

describe('AiHistoryService.getHistory', () => {
  it('отдаёт запросы и референсы, свежие первыми, и состояние согласия', async () => {
    const { service } = setup();

    const view = await service.getHistory('u1');

    expect(view.items.map((item) => item.kind)).toEqual(['IMAGE', 'QUERY']);
    expect(view.items[0]).toMatchObject({ id: 'ref-1', refId: 'ref-1' });
    expect(view.items[1]).toMatchObject({ id: 'q1', query: 'синяя ваза' });
    expect(view.aiTrainingOptIn).toBe(false);
    expect(view.retentionDays).toEqual({ queries: 180, images: 180 });
  });

  it('opt-in по умолчанию выключен', async () => {
    const { service } = setup({ optIn: false });

    const view = await service.getHistory('u1');

    expect(view.aiTrainingOptIn).toBe(false);
  });
});

describe('AiHistoryService.deleteAll', () => {
  it('удаляет запросы, референсы, файлы и векторы', async () => {
    const { service, repository, media } = setup();

    await service.deleteAll('u1');

    expect(repository.deleteUserSearchQueries).toHaveBeenCalledWith('u1');
    expect(repository.deleteImageReference).toHaveBeenCalledWith('ref-1');
    expect(media.detachReferenceMedia).toHaveBeenCalledWith('ref-1');
    expect(media.deleteReference).toHaveBeenCalledWith('media-1');
  });
});

describe('AiHistoryService.deleteItem', () => {
  it('удаляет свой референс вместе с файлом', async () => {
    const { service, repository, media } = setup();

    await service.deleteItem('u1', 'ref-1');

    expect(repository.deleteImageReference).toHaveBeenCalledWith('ref-1');
    expect(media.deleteReference).toHaveBeenCalledWith('media-1');
  });

  it('чужой референс — 404 AI_HISTORY_NOT_FOUND', async () => {
    const { service, repository, media } = setup({ referenceUserId: 'other' });

    await expect(service.deleteItem('u1', 'ref-1')).rejects.toMatchObject({
      code: 'AI_HISTORY_NOT_FOUND',
      httpStatus: 404,
    });
    expect(repository.deleteImageReference).not.toHaveBeenCalled();
    expect(media.deleteReference).not.toHaveBeenCalled();
  });

  it('неизвестный id — 404', async () => {
    const { service, repository } = setup();
    repository.findImageReference.mockResolvedValueOnce(null);

    await expect(service.deleteItem('u1', 'nope')).rejects.toMatchObject({
      code: 'AI_HISTORY_NOT_FOUND',
    });
  });
});

describe('AiHistoryService.setTrainingOptIn', () => {
  it('сохраняет явный выбор согласия', async () => {
    const { service, identity } = setup();

    const result = await service.setTrainingOptIn('u1', true);

    expect(identity.setAiTrainingOptIn).toHaveBeenCalledWith('u1', true);
    expect(result).toEqual({ aiTrainingOptIn: true });
  });
});

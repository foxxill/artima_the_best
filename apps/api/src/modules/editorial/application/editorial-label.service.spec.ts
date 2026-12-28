import { describe, expect, it, vi } from 'vitest';
import type { CollectionWithItems } from '../domain/collection.entity.js';
import type { CollectionRepository } from '../domain/collection.repository.js';
import type { EditorialSelection } from '../domain/selection.entity.js';
import type { SelectionRepository } from '../domain/selection.repository.js';
import { EditorialLabelService } from './editorial-label.service.js';

const NOW = new Date('2026-01-01T00:00:00.000Z');
const DAY = 24 * 60 * 60 * 1000;

function selection(overrides: Partial<EditorialSelection> = {}): EditorialSelection {
  return {
    id: 'sel-1',
    targetType: 'PRODUCT',
    targetId: 'p1',
    collectionId: 'col-1',
    status: 'ACTIVE',
    expiresAt: new Date(NOW.getTime() + 10 * DAY),
    createdByUserId: 'editor-1',
    revokedAt: null,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

function collection(overrides: Partial<CollectionWithItems> = {}): CollectionWithItems {
  return {
    id: 'col-1',
    slug: 'limit',
    title: 'Лимит',
    description: '',
    status: 'PUBLISHED',
    isSponsored: false,
    position: 0,
    publishedAt: NOW,
    curatorName: null,
    createdByUserId: 'editor-1',
    createdAt: NOW,
    updatedAt: NOW,
    items: [],
    ...overrides,
  };
}

function build(stubs: {
  selections?: EditorialSelection[];
  collection?: CollectionWithItems | null;
} = {}) {
  const selections = {
    findActiveByTargets: vi.fn(async () => stubs.selections ?? [selection()]),
  };
  const collections = {
    findById: vi.fn(async () => (stubs.collection === undefined ? collection() : stubs.collection)),
  };
  const service = new EditorialLabelService(
    selections as unknown as SelectionRepository,
    collections as unknown as CollectionRepository,
  );
  return { service, selections, collections };
}

describe('EditorialLabelService (CAT-08, этап 4.5)', () => {
  it('отдаёт метку со ссылкой на опубликованную подборку', async () => {
    const { service } = build();

    const badges = await service.productBadges(['p1'], NOW);

    expect(badges.get('p1')).toEqual({
      collectionSlug: 'limit',
      collectionTitle: 'Лимит',
      expiresAt: new Date(NOW.getTime() + 10 * DAY),
    });
  });

  it('истёкшая метка в плитку не попадает', async () => {
    const { service } = build({
      selections: [selection({ expiresAt: new Date(NOW.getTime() - DAY) })],
    });

    const badges = await service.productBadges(['p1'], NOW);

    expect(badges.size).toBe(0);
  });

  it('черновик подборки не даёт ссылку, но метка остаётся', async () => {
    const { service } = build({ collection: collection({ status: 'DRAFT' }) });

    const badges = await service.productBadges(['p1'], NOW);

    expect(badges.get('p1')).toMatchObject({ collectionSlug: null, collectionTitle: null });
  });

  it('без активных меток репозиторий подборок не читается', async () => {
    const { service, collections } = build({ selections: [] });

    const badges = await service.productBadges(['p1'], NOW);

    expect(badges.size).toBe(0);
    expect(collections.findById).not.toHaveBeenCalled();
  });
});

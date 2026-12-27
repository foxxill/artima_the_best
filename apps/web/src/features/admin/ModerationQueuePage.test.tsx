import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { listModerationQueue } from '../../api/admin';
import type { ModerationQueueItem } from '../../api/types';
import { ModerationQueuePage } from './ModerationQueuePage';

vi.mock('../../api/admin', () => ({
  listModerationQueue: vi.fn(),
}));

const queueMock = vi.mocked(listModerationQueue);

const item: ModerationQueueItem = {
  risk: 'HIGH',
  shop: { id: 's1', slug: 'anna-shop', name: 'Бренд Анны' },
  product: {
    id: 'p1',
    shopId: 's1',
    categoryId: 'c1',
    slug: 'sergi',
    title: 'Серьги ручной работы',
    description: 'Серебро 925',
    materials: ['серебро'],
    tags: [],
    attributes: {},
    imageUrls: [],
    imageMediaIds: [],
    status: 'DRAFT',
    isHidden: false,
    moderationHiddenAt: null,
    moderationNote: null,
    publishedAt: null,
    priceFromMinor: 300_000,
    leadTimeDays: null,
    availabilityMode: 'IN_STOCK',
    productionDaysMin: null,
    productionDaysMax: null,
    preorderShipDate: null,
    editionSize: null,
    editionNumber: null,
    scheduledPublishAt: null,
    salesCount: 0,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    variants: [],
    reviewState: 'PENDING',
    submittedAt: '2026-01-02T00:00:00.000Z',
  },
};

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <ModerationQueuePage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('ModerationQueuePage', () => {
  beforeEach(() => {
    queueMock.mockReset();
  });

  it('показывает очередь с риском и ссылкой на карточку', async () => {
    queueMock.mockResolvedValue([item]);
    renderPage();

    expect(await screen.findByText('Серьги ручной работы')).toBeInTheDocument();
    expect(screen.getByText('риск-категория')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Проверить' })).toHaveAttribute(
      'href',
      '/admin/moderation/products/p1',
    );
  });

  it('фильтры по состоянию и риску уходят в запрос', async () => {
    queueMock.mockResolvedValue([]);
    renderPage();

    expect(await screen.findByText(/Очередь пуста/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Состояние проверки'), { target: { value: 'IN_REVIEW' } });
    fireEvent.change(screen.getByLabelText('Риск листинга'), { target: { value: 'HIGH' } });

    await waitFor(() =>
      expect(queueMock).toHaveBeenLastCalledWith({ state: 'IN_REVIEW', risk: 'HIGH' }),
    );
  });
});

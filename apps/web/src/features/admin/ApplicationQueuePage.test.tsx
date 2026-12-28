import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { assignApplication, listApplicationQueue } from '../../api/admin';
import type { ApplicationQueueItem, Shop } from '../../api/types';
import { ApplicationQueuePage } from './ApplicationQueuePage';

vi.mock('../../api/admin', () => ({
  listApplicationQueue: vi.fn(),
  assignApplication: vi.fn(),
}));

const queueMock = vi.mocked(listApplicationQueue);
const assignMock = vi.mocked(assignApplication);

const shop: Shop = {
  id: 's1',
  ownerUserId: 'u1',
  slug: 'anna-shop',
  name: 'Мастерская Анны',
  description: null,
  story: null,
  specialization: null,
  productionInfo: null,
  productionTerms: null,
  websiteUrl: null,
  coverUrl: null,
  logoMediaId: null,
  coverMediaId: null,
  socialLinks: [],
  city: 'Тверь',
  logoUrl: null,
  contactPhone: null,
  pickupAddress: null,
  returnPolicy: null,
  status: 'PENDING_REVIEW',
  isHidden: false,
  shippingPriceMinor: 0,
  pickupAvailable: true,
  vacationFrom: null,
  vacationTo: null,
  vacationMode: null,
  vacationMessage: null,
  closeRequestedAt: null,
  closedAt: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

const item: ApplicationQueueItem = {
  application: {
    id: 'app-1',
    shopId: 's1',
    stage: 'SUBMITTED',
    draftPayload: null,
    submittedPayload: null,
    brandName: 'Мастерская Анны',
    contactEmail: 'anna@example.com',
    categoryIds: ['c1'],
    priceFromMinor: 100_000,
    priceToMinor: 900_000,
    publicTokenHash: null,
    submittedAt: '2026-01-02T00:00:00.000Z',
    decisionAt: null,
    reapplyAfter: null,
    waitlistReason: null,
    reviewMessage: null,
    curatorUserId: null,
    createdAt: '2026-01-02T00:00:00.000Z',
    updatedAt: '2026-01-02T00:00:00.000Z',
  },
  shop,
  owner: { userId: 'u1', email: 'anna@example.com' },
  curator: null,
  risk: 'HIGH',
  riskFlags: ['RISK_CATEGORY'],
  categories: [{ id: 'c1', name: 'Украшения', slug: 'ukrasheniya', risky: true }],
};

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <ApplicationQueuePage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('ApplicationQueuePage', () => {
  beforeEach(() => {
    queueMock.mockReset();
    assignMock.mockReset();
  });

  it('показывает заявку с риском, категорией и ссылкой на рассмотрение', async () => {
    queueMock.mockResolvedValue([item]);
    renderPage();

    expect(await screen.findByText('Мастерская Анны')).toBeInTheDocument();
    expect(screen.getByText('риск-категория')).toBeInTheDocument();
    expect(screen.getByText(/Украшения/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Проверить' })).toHaveAttribute(
      'href',
      '/admin/applications/app-1',
    );
  });

  it('фильтры этапа, риска и куратора уходят в запрос', async () => {
    queueMock.mockResolvedValue([]);
    renderPage();

    expect(await screen.findByText('Заявок в очереди нет.')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Этап заявки'), { target: { value: 'REJECTED' } });
    fireEvent.change(screen.getByLabelText('Риск заявки'), { target: { value: 'HIGH' } });
    fireEvent.change(screen.getByLabelText('Куратор заявки'), { target: { value: 'me' } });

    await waitFor(() =>
      expect(queueMock).toHaveBeenLastCalledWith({ stage: 'REJECTED', risk: 'HIGH', curator: 'me' }),
    );
  });

  it('«Взять в работу» назначает куратора', async () => {
    queueMock.mockResolvedValue([item]);
    assignMock.mockResolvedValue({} as never);
    renderPage();

    fireEvent.click(await screen.findByRole('button', { name: 'Взять в работу' }));
    await waitFor(() => expect(assignMock).toHaveBeenCalledWith('app-1'));
  });
});

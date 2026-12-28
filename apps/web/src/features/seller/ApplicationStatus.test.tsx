import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { sendApplicationMessage, withdrawBrandApplication } from '../../api/shops';
import type { BrandApplication } from '../../api/types';
import { ApplicationStatus } from './ApplicationStatus';

vi.mock('../../api/shops', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/shops')>();
  return {
    ...actual,
    sendApplicationMessage: vi.fn(),
    withdrawBrandApplication: vi.fn(),
  };
});

const sendMessageMock = vi.mocked(sendApplicationMessage);
const withdrawMock = vi.mocked(withdrawBrandApplication);

const application: BrandApplication = {
  id: 'app-1',
  shopId: 'shop-1',
  stage: 'IN_REVIEW',
  draftPayload: null,
  submittedPayload: null,
  brandName: 'Мастерская Анны',
  contactEmail: 'anna@example.com',
  categoryIds: [],
  priceFromMinor: null,
  priceToMinor: null,
  publicTokenHash: null,
  submittedAt: '2026-03-01T10:00:00.000Z',
  decisionAt: null,
  reapplyAfter: null,
  waitlistReason: null,
  reviewMessage: null,
  curatorUserId: null,
  createdAt: '2026-03-01T10:00:00.000Z',
  updatedAt: '2026-03-01T10:00:00.000Z',
  messages: [
    {
      id: 'm1',
      applicationId: 'app-1',
      authorRole: 'CURATOR',
      authorUserId: 'admin-1',
      body: 'Уточните, пожалуйста, производство',
      createdAt: '2026-03-02T10:00:00.000Z',
    },
  ],
};

function renderStatus(value: BrandApplication = application) {
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <ApplicationStatus application={value} />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  sendMessageMock.mockResolvedValue({
    id: 'm2',
    applicationId: 'app-1',
    authorRole: 'APPLICANT',
    authorUserId: 'u1',
    body: 'Готово',
    createdAt: '2026-03-03T10:00:00.000Z',
  });
  withdrawMock.mockResolvedValue({ ...application, stage: 'WITHDRAWN' });
});

describe('ApplicationStatus', () => {
  it('показывает стадию и переписку', () => {
    renderStatus();

    expect(screen.getByText('на рассмотрении')).toBeInTheDocument();
    expect(screen.getByText('Уточните, пожалуйста, производство')).toBeInTheDocument();
  });

  it('отправляет сообщение куратору', async () => {
    renderStatus();

    await userEvent.type(screen.getByLabelText('Сообщение куратору'), 'Готово');
    await userEvent.click(screen.getByRole('button', { name: 'Отправить сообщение' }));

    await waitFor(() => expect(sendMessageMock).toHaveBeenCalledTimes(1));
    expect(sendMessageMock.mock.calls[0]?.[0]).toBe('Готово');
  });

  it('отзывает заявку', async () => {
    renderStatus();

    await userEvent.click(screen.getByRole('button', { name: 'Отозвать заявку' }));

    await waitFor(() => expect(withdrawMock).toHaveBeenCalledTimes(1));
  });

  it('в терминальной стадии переписка недоступна', () => {
    renderStatus({ ...application, stage: 'REJECTED', reapplyAfter: '2026-06-01T10:00:00.000Z' });

    expect(screen.getByText('отклонена')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Отправить сообщение' })).not.toBeInTheDocument();
    expect(screen.getByText(/Повторная подача доступна с/)).toBeInTheDocument();
  });
});

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getOnboarding, refreshVerification, startVerification } from '../../api/studio';
import type { OnboardingVerification, OnboardingView } from '../../api/types';
import { VerificationPage } from './VerificationPage';

vi.mock('../../api/studio', () => ({
  getOnboarding: vi.fn(),
  acceptAgreement: vi.fn(),
  startVerification: vi.fn(),
  refreshVerification: vi.fn(),
  requestGoLive: vi.fn(),
}));

const getMock = vi.mocked(getOnboarding);
const startMock = vi.mocked(startVerification);
const refreshMock = vi.mocked(refreshVerification);

const verification: OnboardingVerification = {
  status: 'PENDING',
  provider: 'fake',
  mode: 'manual',
  providerReference: 'fake-verification-shop-1',
  documents: [
    { code: 'IDENTITY', title: 'Документ, удостоверяющий личность', status: 'REQUIRED' },
    { code: 'BUSINESS', title: 'Регистрационные данные (ИНН/ОГРН)', status: 'REQUIRED' },
  ],
  startedAt: '2026-12-28T09:00:00.000Z',
  reviewedAt: null,
};

function onboarding(value: OnboardingVerification | null): OnboardingView {
  return {
    shopId: 'shop-1',
    status: 'ACTIVE',
    steps: [],
    progress: { done: 0, total: 9, percent: 0 },
    blockers: ['AGREEMENT', 'VERIFICATION'],
    canGoLive: false,
    goLiveRequestedAt: null,
    agreement: { currentVersion: 'v1', acceptedVersion: null, acceptedAt: null },
    verification: value,
    documents: [],
  };
}

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <VerificationPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('VerificationPage', () => {
  beforeEach(() => {
    getMock.mockReset();
    startMock.mockReset();
    refreshMock.mockReset();
  });

  it('без проверки предлагает начать KYC/KYB', async () => {
    getMock.mockResolvedValue(onboarding(null));
    startMock.mockResolvedValue(onboarding(verification));
    renderPage();

    fireEvent.click(await screen.findByRole('button', { name: 'Начать проверку' }));

    await waitFor(() => expect(startMock).toHaveBeenCalledTimes(1));
    expect(await screen.findByText('на проверке')).toBeInTheDocument();
  });

  it('в ручном режиме показывает тестовое решение провайдера', async () => {
    getMock.mockResolvedValue(onboarding(verification));
    refreshMock.mockResolvedValue(
      onboarding({ ...verification, status: 'VERIFIED', reviewedAt: '2026-12-28T09:30:00.000Z' }),
    );
    renderPage();

    expect(await screen.findByText('тестовый режим')).toBeInTheDocument();
    expect(screen.getByText(/документы не проверяются/)).toBeInTheDocument();
    expect(screen.getAllByText('нужен документ')).toHaveLength(2);

    fireEvent.click(screen.getByRole('button', { name: 'Подтвердить (тест)' }));

    await waitFor(() => expect(refreshMock).toHaveBeenCalledWith('approve'));
    expect(await screen.findByText('подтверждена')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'К чек-листу запуска' })).toBeInTheDocument();
  });

  it('обновление статуса опрашивает провайдера без решения', async () => {
    getMock.mockResolvedValue(onboarding(verification));
    refreshMock.mockResolvedValue(onboarding(verification));
    renderPage();

    fireEvent.click(await screen.findByRole('button', { name: 'Обновить статус' }));

    await waitFor(() => expect(refreshMock).toHaveBeenCalledWith(undefined));
  });
});

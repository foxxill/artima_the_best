import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getOnboarding, requestGoLive } from '../../api/studio';
import type { OnboardingView } from '../../api/types';
import { OnboardingPage } from './OnboardingPage';

vi.mock('../../api/studio', () => ({
  getOnboarding: vi.fn(),
  acceptAgreement: vi.fn(),
  startVerification: vi.fn(),
  refreshVerification: vi.fn(),
  requestGoLive: vi.fn(),
}));

const getMock = vi.mocked(getOnboarding);
const goLiveMock = vi.mocked(requestGoLive);

const STEPS = [
  { code: 'AGREEMENT', title: 'Принять договор продавца' },
  { code: 'VERIFICATION', title: 'Пройти KYC/KYB' },
  { code: 'BRAND_SPACE', title: 'Заполнить Brand Space: лого, обложка, история' },
  { code: 'DELIVERY', title: 'Настроить доставку' },
  { code: 'POLICIES', title: 'Задать политики возврата и изготовления' },
  { code: 'PRODUCTS', title: 'Добавить минимум 3 товара и пройти модерацию' },
  { code: 'PAYOUTS', title: 'Подключить выплаты' },
  { code: 'TWO_FACTOR', title: 'Включить 2FA' },
  { code: 'GO_LIVE', title: 'Отправить на go-live review' },
] as const;

function onboarding(overrides: Partial<OnboardingView> = {}): OnboardingView {
  const done = overrides.steps?.filter((step) => step.status === 'DONE').length ?? 0;
  return {
    shopId: 'shop-1',
    status: 'ACTIVE',
    steps: STEPS.map((step) => ({ ...step, status: 'PENDING' as const })),
    progress: { done, total: 9, percent: Math.round((done / 9) * 100) },
    blockers: ['AGREEMENT', 'VERIFICATION'],
    canGoLive: false,
    goLiveRequestedAt: null,
    agreement: { currentVersion: 'v1', acceptedVersion: null, acceptedAt: null },
    verification: null,
    documents: [],
    ...overrides,
  };
}

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <OnboardingPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('OnboardingPage', () => {
  beforeEach(() => {
    getMock.mockReset();
    goLiveMock.mockReset();
  });

  it('показывает прогресс, блокеры и закрытую кнопку запуска', async () => {
    getMock.mockResolvedValue(onboarding());
    renderPage();

    expect(await screen.findByText('0 из 9 · 0%')).toBeInTheDocument();
    expect(
      screen.getByText(/Для запуска осталось: Принять договор продавца, Пройти KYC\/KYB/),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Отправить на запуск' })).toBeDisabled();
    expect(screen.getByText(/выплаты подключатся вместе с финансовым кабинетом/)).toBeInTheDocument();
  });

  it('отправляет на запуск, когда обязательные шаги закрыты', async () => {
    const ready = onboarding({
      steps: STEPS.map((step) => ({
        ...step,
        status: step.code === 'AGREEMENT' || step.code === 'VERIFICATION' ? 'DONE' : 'PENDING',
      })),
      blockers: [],
      canGoLive: true,
    });
    getMock.mockResolvedValue(ready);
    goLiveMock.mockResolvedValue({
      ...ready,
      canGoLive: false,
      goLiveRequestedAt: '2026-12-28T10:00:00.000Z',
    });
    renderPage();

    const button = await screen.findByRole('button', { name: 'Отправить на запуск' });
    expect(button).toBeEnabled();
    fireEvent.click(button);

    await waitFor(() => expect(goLiveMock).toHaveBeenCalledTimes(1));
    expect(await screen.findByText(/Заявка на запуск отправлена/)).toBeInTheDocument();
  });

  it('после отправки показывает дату заявки вместо кнопки', async () => {
    getMock.mockResolvedValue(
      onboarding({ blockers: [], canGoLive: false, goLiveRequestedAt: '2026-12-28T10:00:00.000Z' }),
    );
    renderPage();

    expect(await screen.findByText(/Заявка на запуск отправлена/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Отправить на запуск' })).not.toBeInTheDocument();
  });
});

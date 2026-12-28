import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { acceptAgreement, getOnboarding } from '../../api/studio';
import type { AgreementDocumentView, OnboardingView } from '../../api/types';
import { DocumentsPage } from './DocumentsPage';

vi.mock('../../api/studio', () => ({
  getOnboarding: vi.fn(),
  acceptAgreement: vi.fn(),
  startVerification: vi.fn(),
  refreshVerification: vi.fn(),
  requestGoLive: vi.fn(),
}));

const getMock = vi.mocked(getOnboarding);
const acceptMock = vi.mocked(acceptAgreement);

const document: AgreementDocumentView = {
  id: 'agreement-doc-v1',
  version: 'v1',
  title: 'Договор продавца ARTIMA',
  body: 'ПРОЕКТ, ТРЕБУЕТ ЮРИДИЧЕСКОГО УТВЕРЖДЕНИЯ (D-03).',
  isDraft: true,
  isActive: true,
  publishedAt: '2026-12-28T00:00:00.000Z',
  acceptedAt: null,
};

function onboarding(value: AgreementDocumentView): OnboardingView {
  return {
    shopId: 'shop-1',
    status: 'ACTIVE',
    steps: [],
    progress: { done: 0, total: 9, percent: 0 },
    blockers: ['AGREEMENT', 'VERIFICATION'],
    canGoLive: false,
    goLiveRequestedAt: null,
    agreement: {
      currentVersion: value.version,
      acceptedVersion: value.acceptedAt ? value.version : null,
      acceptedAt: value.acceptedAt,
    },
    verification: null,
    documents: [value],
  };
}

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <DocumentsPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('DocumentsPage', () => {
  beforeEach(() => {
    getMock.mockReset();
    acceptMock.mockReset();
  });

  it('показывает версию договора, пометку «проект» и принимает её', async () => {
    getMock.mockResolvedValue(onboarding(document));
    acceptMock.mockResolvedValue(
      onboarding({ ...document, acceptedAt: '2026-12-28T11:00:00.000Z' }),
    );
    renderPage();

    expect(await screen.findByText('Договор продавца ARTIMA')).toBeInTheDocument();
    expect(screen.getByText('версия v1')).toBeInTheDocument();
    expect(screen.getByText('проект')).toBeInTheDocument();
    expect(screen.getByText(/Текст — проект до юридического утверждения/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Принять версию' }));

    await waitFor(() => expect(acceptMock).toHaveBeenCalledWith('v1'));
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Принять версию' })).not.toBeInTheDocument(),
    );
  });

  it('принятая версия показывает дату и не предлагает повторное принятие', async () => {
    getMock.mockResolvedValue(
      onboarding({ ...document, acceptedAt: '2026-12-28T11:00:00.000Z' }),
    );
    renderPage();

    expect(await screen.findByText(/принята/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Принять версию' })).not.toBeInTheDocument();
  });
});

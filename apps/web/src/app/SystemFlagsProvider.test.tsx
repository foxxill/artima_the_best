import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getSystemStatus } from '../api/system';
import { SystemFlagsProvider, useFlag } from './SystemFlagsProvider';
import { SystemBanner } from '../ui/SystemBanner';

vi.mock('../api/system', () => ({
  getSystemStatus: vi.fn(),
}));

const getSystemStatusMock = vi.mocked(getSystemStatus);

function Probe() {
  const promo = useFlag('web.home.promo');
  const unknown = useFlag('web.unknown.flag');
  return (
    <div>
      <span data-testid="promo">{String(promo)}</span>
      <span data-testid="unknown">{String(unknown)}</span>
    </div>
  );
}

function renderWithProvider(children: React.ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <SystemFlagsProvider>{children}</SystemFlagsProvider>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  getSystemStatusMock.mockResolvedValue({
    flags: { 'web.home.promo': false },
    banner: null,
    maintenance: null,
    serverTime: '2026-12-27T12:00:00.000Z',
  });
});

describe('SystemFlagsProvider', () => {
  it('читает флаги из статуса: выключенный — false, неизвестный — true', async () => {
    renderWithProvider(<Probe />);

    await waitFor(() => expect(screen.getByTestId('promo')).toHaveTextContent('false'));
    expect(screen.getByTestId('unknown')).toHaveTextContent('true');
  });

  it('до загрузки и при ошибке всё включено', async () => {
    getSystemStatusMock.mockRejectedValue(new Error('network'));
    renderWithProvider(<Probe />);

    expect(screen.getByTestId('promo')).toHaveTextContent('true');
    await waitFor(() => expect(getSystemStatusMock).toHaveBeenCalled());
    expect(screen.getByTestId('promo')).toHaveTextContent('true');
  });
});

describe('SystemBanner', () => {
  it('показывает текст и уровень баннера из статуса', async () => {
    getSystemStatusMock.mockResolvedValue({
      flags: {},
      banner: {
        text: 'Ночные работы с 2:00 до 4:00',
        level: 'warning',
        startsAt: '2026-12-27T00:00:00.000Z',
        endsAt: null,
      },
      maintenance: null,
      serverTime: '2026-12-27T12:00:00.000Z',
    });

    renderWithProvider(<SystemBanner />);

    expect(
      await screen.findByText('Ночные работы с 2:00 до 4:00'),
    ).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Ночные работы');
  });

  it('без баннера в статусе ничего не рендерит', async () => {
    const { container } = renderWithProvider(<SystemBanner />);

    await waitFor(() => expect(getSystemStatusMock).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });
});

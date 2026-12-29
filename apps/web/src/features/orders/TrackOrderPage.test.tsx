import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getTrackedOrders, guestOrderAction, requestTrackLink } from '../../api/orders';
import type { TrackedOrders } from '../../api/orders-types';
import { TrackOrderPage } from './TrackOrderPage';

vi.mock('../../api/orders', () => ({
  requestTrackLink: vi.fn(),
  getTrackedOrders: vi.fn(),
  guestOrderAction: vi.fn(),
}));

const requestMock = vi.mocked(requestTrackLink);
const trackedMock = vi.mocked(getTrackedOrders);
const actionMock = vi.mocked(guestOrderAction);

const token = 'a'.repeat(43);

const tracked: TrackedOrders = {
  email: 'guest@example.com',
  expiresAt: '2027-01-12T00:00:00.000Z',
  orders: [
    {
      id: 'o1',
      number: 'ART-2026-000001',
      status: 'PENDING_PAYMENT',
      shopId: 'shop-1',
      shopName: 'Мастерская керамики',
      currency: 'RUB',
      itemsTotalMinor: 100_000,
      shippingCostMinor: 0,
      totalMinor: 100_000,
      createdAt: '2026-12-29T10:00:00.000Z',
      paidAt: null,
      shippedAt: null,
      completedAt: null,
      cancelledAt: null,
      cancelReason: null,
      isPickup: true,
      shippingMethodName: 'Самовывоз',
      carrierName: null,
      trackingNumber: null,
      items: [
        {
          title: 'Ваза',
          variantTitle: 'Основной',
          qty: 1,
          unitPriceMinor: 100_000,
          lineTotalMinor: 100_000,
          coverUrl: null,
        },
      ],
      timeline: [
        { status: 'PENDING_PAYMENT', at: '2026-12-29T10:00:00.000Z', reason: 'checkout' },
      ],
      actions: { canCancel: true, canReportProblem: true },
    },
  ],
};

function renderAt(path: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/track" element={<TrackOrderPage />} />
          <Route path="/track/:token" element={<TrackOrderPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  requestMock.mockResolvedValue({ sent: true, expiresAt: '2027-01-12T00:00:00.000Z' });
  trackedMock.mockResolvedValue(tracked);
  actionMock.mockResolvedValue({ ok: true, status: 'CANCELLED' });
});

describe('TrackOrderPage (PUB-28)', () => {
  it('форма запрашивает ссылку по email и номеру заказа', async () => {
    renderAt('/track');

    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'guest@example.com' } });
    fireEvent.change(screen.getByLabelText('Номер заказа'), {
      target: { value: 'ART-2026-000001' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Прислать ссылку' }));

    await waitFor(() => expect(requestMock).toHaveBeenCalledTimes(1));
    expect(requestMock).toHaveBeenCalledWith('guest@example.com', 'ART-2026-000001');
    expect(await screen.findByRole('status')).toHaveTextContent('Письмо отправлено');
  });

  it('ссылка из письма показывает заказ и отменяет его по действию гостя', async () => {
    renderAt(`/track/${token}`);

    expect(await screen.findByText('ART-2026-000001')).toBeInTheDocument();
    expect(screen.getByText(/Мастерская керамики/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Отменить заказ' }));

    await waitFor(() => expect(actionMock).toHaveBeenCalledTimes(1));
    expect(actionMock).toHaveBeenCalledWith('o1', {
      token,
      action: 'cancel',
      reason: 'Отменено покупателем',
    });
  });

  it('проблема отправляется только с описанием', async () => {
    renderAt(`/track/${token}`);

    const button = await screen.findByRole('button', { name: 'Сообщить о проблеме' });
    expect(button).toBeDisabled();

    fireEvent.change(screen.getByLabelText('Проблема с заказом'), {
      target: { value: 'Не пришёл трек' },
    });
    fireEvent.click(button);

    await waitFor(() => expect(actionMock).toHaveBeenCalledTimes(1));
    expect(actionMock).toHaveBeenCalledWith('o1', {
      token,
      action: 'problem',
      reason: 'Не пришёл трек',
    });
  });
});

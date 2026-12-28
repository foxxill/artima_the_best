import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getMyShop } from '../../api/shops';
import {
  cancelVacation,
  getShopAccess,
  requestShopClose,
  setVacation,
} from '../../api/studio';
import type { Shop, ShopAccessView } from '../../api/types';
import { VacationPage } from './VacationPage';

vi.mock('../../api/shops', () => ({ getMyShop: vi.fn() }));

vi.mock('../../api/studio', () => ({
  getShopAccess: vi.fn(),
  setVacation: vi.fn(),
  cancelVacation: vi.fn(),
  requestShopClose: vi.fn(),
}));

const myShopMock = vi.mocked(getMyShop);
const accessMock = vi.mocked(getShopAccess);
const setVacationMock = vi.mocked(setVacation);
const cancelVacationMock = vi.mocked(cancelVacation);
const requestCloseMock = vi.mocked(requestShopClose);

const DAY_MS = 24 * 60 * 60 * 1000;

function shop(overrides: Partial<Shop> = {}): Shop {
  const now = new Date().toISOString();
  return {
    id: 'shop-1',
    ownerUserId: 'owner-1',
    slug: 'anna',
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
    city: 'Москва',
    logoUrl: null,
    contactPhone: null,
    pickupAddress: null,
    returnPolicy: null,
    status: 'ACTIVE',
    isHidden: false,
    vacationFrom: null,
    vacationTo: null,
    vacationMode: null,
    vacationMessage: null,
    closeRequestedAt: null,
    closedAt: null,
    shippingPriceMinor: 0,
    pickupAvailable: true,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function access(permissions: Partial<ShopAccessView['permissions']> = {}): ShopAccessView {
  return {
    shopId: 'shop-1',
    role: 'SHOP_OWNER',
    roleLabel: 'Владелец',
    permissions: {
      BRAND_SPACE: 'FULL',
      CATALOG: 'FULL',
      ORDERS: 'FULL',
      RETURNS: 'FULL',
      PAYOUTS: 'FULL',
      REQUISITES: 'FULL',
      ANALYTICS: 'FULL',
      TEAM: 'FULL',
      AGREEMENT: 'FULL',
      ...permissions,
    },
  };
}

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <VacationPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}
describe('VacationPage', () => {
  beforeEach(() => {
    myShopMock.mockReset();
    accessMock.mockReset();
    setVacationMock.mockReset();
    cancelVacationMock.mockReset();
    requestCloseMock.mockReset();
    accessMock.mockResolvedValue(access());
  });

  it('показывает идущий отпуск и выключает его', async () => {
    const now = Date.now();
    myShopMock.mockResolvedValue(
      shop({
        status: 'ON_VACATION',
        vacationFrom: new Date(now - DAY_MS).toISOString(),
        vacationTo: new Date(now + 5 * DAY_MS).toISOString(),
        vacationMode: 'HIDE_BUY',
        vacationMessage: 'Вернёмся через неделю',
      }),
    );
    cancelVacationMock.mockResolvedValue({ status: 'ACTIVE', vacation: null });
    renderPage();

    expect(await screen.findByText(/Бренд в отпуске/)).toBeInTheDocument();
    expect(screen.getByText('Вернёмся через неделю')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('скрыть кнопку покупки');

    fireEvent.click(screen.getByRole('button', { name: 'Выключить отпуск' }));

    await waitFor(() => expect(cancelVacationMock).toHaveBeenCalledTimes(1));
  });

  it('включает отпуск с датами, режимом и сообщением покупателям', async () => {
    myShopMock.mockResolvedValue(shop());
    setVacationMock.mockResolvedValue({ status: 'ACTIVE', vacation: null });
    renderPage();

    fireEvent.change(await screen.findByLabelText('Дата начала'), {
      target: { value: '2026-07-01' },
    });
    fireEvent.change(screen.getByLabelText('Дата окончания'), {
      target: { value: '2026-07-10' },
    });
    fireEvent.change(screen.getByLabelText('Режим отпуска'), {
      target: { value: 'EXTEND_LEAD_TIME' },
    });
    fireEvent.change(screen.getByLabelText('Сообщение покупателям'), {
      target: { value: '  Отвечаем с задержкой  ' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Включить отпуск' }));

    await waitFor(() =>
      expect(setVacationMock).toHaveBeenCalledWith({
        from: new Date('2026-07-01T00:00:00').toISOString(),
        // «По 10 июля» означает окончание не включительно: 11 июля 00:00.
        to: new Date('2026-07-11T00:00:00').toISOString(),
        mode: 'EXTEND_LEAD_TIME',
        message: 'Отвечаем с задержкой',
      }),
    );
  });

  it('просит указать даты, если они не заполнены', async () => {
    myShopMock.mockResolvedValue(shop());
    renderPage();

    fireEvent.click(await screen.findByRole('button', { name: 'Включить отпуск' }));

    expect(
      await screen.findByText('Укажите даты начала и окончания отпуска'),
    ).toBeInTheDocument();
    expect(setVacationMock).not.toHaveBeenCalled();
  });

  it('запрос закрытия показывает число открытых заказов', async () => {
    myShopMock.mockResolvedValue(shop());
    requestCloseMock.mockResolvedValue({
      status: 'ACTIVE',
      closeRequestedAt: new Date().toISOString(),
      closedAt: null,
      openOrders: 2,
    });
    renderPage();

    fireEvent.click(await screen.findByRole('button', { name: 'Запросить закрытие' }));

    expect(await screen.findByText(/Открытых заказов: 2/)).toBeInTheDocument();
  });

  it('без права AGREEMENT блок закрытия скрыт', async () => {
    myShopMock.mockResolvedValue(shop());
    accessMock.mockResolvedValue(access({ AGREEMENT: 'NONE' }));
    renderPage();

    expect(await screen.findByRole('button', { name: 'Включить отпуск' })).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Запросить закрытие' })).not.toBeInTheDocument(),
    );
  });

  it('закрытый бренд показывает статус вместо формы', async () => {
    myShopMock.mockResolvedValue(
      shop({
        status: 'CLOSED',
        closeRequestedAt: new Date().toISOString(),
        closedAt: new Date().toISOString(),
      }),
    );
    renderPage();

    expect(await screen.findByText(/Бренд закрыт/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Включить отпуск' })).not.toBeInTheDocument();
  });
});
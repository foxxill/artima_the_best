import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  getNotifications,
  markNotificationsSeen,
  updateNotificationPreferences,
} from '../../api/notifications';
import type { NotificationFeed } from '../../api/types';
import { NotificationsPage } from './NotificationsPage';

let sessionRoles: string[] = ['BUYER'];

vi.mock('../../app/session', () => ({
  useSession: () => ({ data: { userId: 'u1', email: 'a@example.com', roles: sessionRoles } }),
}));

vi.mock('../../api/notifications', () => ({
  getNotifications: vi.fn(),
  markNotificationsSeen: vi.fn(),
  updateNotificationPreferences: vi.fn(),
}));

const getNotificationsMock = vi.mocked(getNotifications);
const markSeenMock = vi.mocked(markNotificationsSeen);
const updateMock = vi.mocked(updateNotificationPreferences);

const createdAt = '2026-01-01T00:00:00.000Z';

function feed(overrides: Partial<NotificationFeed> = {}): NotificationFeed {
  return {
    items: [
      {
        id: 'product:p1',
        type: 'newProduct',
        title: 'Новинка: Ваза',
        body: 'Бренд',
        link: '/shops/brand/products/vase',
        createdAt,
      },
      {
        id: 'order:o1:2026-01-01',
        type: 'orderStatus',
        title: 'Заказ 2026-000001: отправлен',
        link: '/orders/o1',
        createdAt,
      },
    ],
    unseenCount: 2,
    preferences: {
      newProduct: true,
      orderStatus: true,
      backInStock: true,
      newOrder: true,
    },
    ...overrides,
  };
}

function renderPage() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <NotificationsPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  sessionRoles = ['BUYER'];
  getNotificationsMock.mockResolvedValue(feed());
  markSeenMock.mockResolvedValue(undefined);
  updateMock.mockResolvedValue({
    newProduct: true,
    orderStatus: true,
    backInStock: true,
    newOrder: true,
    lastSeenAt: createdAt,
  });
});

describe('NotificationsPage', () => {
  it('показывает ленту и отмечает просмотр', async () => {
    renderPage();

    expect(await screen.findByText('Новинка: Ваза')).toBeInTheDocument();
    expect(screen.getByText('Заказ 2026-000001: отправлен')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Новинка: Ваза' })).toHaveAttribute(
      'href',
      '/shops/brand/products/vase',
    );
    await waitFor(() => expect(markSeenMock).toHaveBeenCalledTimes(1));
  });

  it('пустая лента показывает подсказку', async () => {
    getNotificationsMock.mockResolvedValue(feed({ items: [], unseenCount: 0 }));
    renderPage();

    expect(await screen.findByText(/Пока событий нет/)).toBeInTheDocument();
  });

  it('переключатель выключает тип уведомлений', async () => {
    renderPage();

    const toggle = await screen.findByLabelText('Возврат в наличие товаров из избранного');
    await userEvent.click(toggle);

    await waitFor(() =>
      expect(updateMock).toHaveBeenCalledWith({ backInStock: false }),
    );
  });

  it('покупатель не видит настройку заказов мастерской, продавец — видит', async () => {
    renderPage();
    await screen.findByText('Новинка: Ваза');
    expect(
      screen.queryByLabelText('Оплаченные заказы моей мастерской'),
    ).not.toBeInTheDocument();

    sessionRoles = ['BUYER', 'SELLER'];
    renderPage();
    expect(
      await screen.findByLabelText('Оплаченные заказы моей мастерской'),
    ).toBeInTheDocument();
  });
});

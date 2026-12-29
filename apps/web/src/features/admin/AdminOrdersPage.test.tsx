import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  getAdminOrder,
  getBrandReview,
  listAdminOrders,
  listBrandQueue,
} from '../../api/admin';
import type { Order } from '../../api/orders-types';
import type { AdminOrderSummary, BrandQueueItem, BrandReview } from '../../api/types';
import { AdminOrdersPage } from './AdminOrdersPage';

vi.mock('../../api/admin', () => ({
  listAdminOrders: vi.fn(),
  getAdminOrder: vi.fn(),
  getBrandReview: vi.fn(),
  listBrandQueue: vi.fn(),
}));

const listMock = vi.mocked(listAdminOrders);
const detailMock = vi.mocked(getAdminOrder);
const brandMock = vi.mocked(getBrandReview);
const queueMock = vi.mocked(listBrandQueue);

const shippedSummary: AdminOrderSummary = {
  id: 'o1',
  number: 'ART-2026-000123',
  status: 'SHIPPED',
  totalMinor: 120_000,
  shopId: 'shop-1',
  shopName: 'Мастерская керамики',
  shopSlug: 'keramika',
  buyerUserId: 'buyer-1',
  buyerContacts: { name: 'Анна Покупатель', phone: '+7 900 111-22-33' },
  createdAt: '2026-12-20T10:00:00.000Z',
  paidAt: '2026-12-20T10:01:00.000Z',
  shippedAt: '2026-12-21T10:00:00.000Z',
  completedAt: null,
};

const paidSummary: AdminOrderSummary = {
  ...shippedSummary,
  id: 'o2',
  number: 'ART-2026-000124',
  status: 'PAID',
  buyerUserId: 'buyer-2',
  buyerContacts: { name: 'Борис Покупатель', phone: '+7 900 444-55-66' },
  shippedAt: null,
};

const detail: Order = {
  id: shippedSummary.id,
  number: shippedSummary.number,
  checkoutId: 'checkout-1',
  buyerUserId: shippedSummary.buyerUserId,
  buyerEmailSnapshot: 'buyer@example.com',
  shopId: shippedSummary.shopId,
  status: 'SHIPPED',
  currency: 'RUB',
  itemsTotalMinor: 120_000,
  shippingCostMinor: 0,
  totalMinor: 120_000,
  commissionRateBps: 1000,
  platformFeeMinor: 12_000,
  sellerPayoutMinor: 108_000,
  shippingMethodName: 'Самовывоз',
  isPickupSnapshot: true,
  shippingAddress: null,
  shippingNotes: null,
  buyerContacts: shippedSummary.buyerContacts,
  sellerContacts: { name: 'Мастерская керамики', phone: null, city: 'Москва', address: null },
  carrierName: 'Почта России',
  trackingNumber: 'TRACK-1',
  paidAt: shippedSummary.paidAt,
  shippedAt: shippedSummary.shippedAt,
  completedAt: null,
  cancelledAt: null,
  cancelReason: null,
  createdAt: shippedSummary.createdAt,
  items: [
    {
      id: 'item-1',
      productId: 'product-1',
      variantId: 'variant-1',
      titleSnapshot: 'Ваза ручной работы',
      variantTitleSnapshot: 'Большая',
      variantAttributes: {},
      coverUrlSnapshot: null,
      unitPriceMinor: 120_000,
      qty: 1,
      lineTotalMinor: 120_000,
      leadTimeDays: 3,
    },
  ],
  history: [
    {
      id: 'h1',
      fromStatus: 'PAID',
      toStatus: 'SHIPPED',
      actorType: 'SELLER',
      reason: 'Отправлено',
      createdAt: '2026-12-21T10:00:00.000Z',
    },
  ],
};

function renderPage(initialEntry = '/admin/orders') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <QueryClientProvider client={client}>
        <AdminOrdersPage />
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  listMock.mockResolvedValue({ items: [shippedSummary, paidSummary], nextCursor: null });
  detailMock.mockResolvedValue(detail);
  brandMock.mockResolvedValue({
    shop: { id: 'shop-1', name: 'Мастерская керамики', slug: 'keramika' },
  } as unknown as BrandReview);
  queueMock.mockResolvedValue([
    { shop: { id: 'shop-1', name: 'Мастерская керамики', slug: 'keramika' } },
  ] as unknown as BrandQueueItem[]);
});

describe('AdminOrdersPage', () => {
  it('показывает список: номер, статусы, покупателя, бренд и сумму', async () => {
    renderPage();

    expect(await screen.findByText('ART-2026-000123')).toBeInTheDocument();
    const list = screen.getByRole('list');
    expect(within(list).getByText('ART-2026-000124')).toBeInTheDocument();
    expect(within(list).getByText('Отправлен')).toBeInTheDocument();
    expect(within(list).getByText('Оплачен')).toBeInTheDocument();
    expect(within(list).getByText('Анна Покупатель · +7 900 111-22-33')).toBeInTheDocument();
    expect(within(list).getAllByRole('link', { name: 'Мастерская керамики' })).toHaveLength(2);
  });

  it('фильтры по номеру, статусу и бренду уходят в запрос', async () => {
    renderPage();
    await screen.findByText('ART-2026-000123');
    await screen.findByRole('option', { name: 'Мастерская керамики' });

    fireEvent.change(screen.getByLabelText('Номер заказа'), { target: { value: ' 000123 ' } });
    fireEvent.change(screen.getByLabelText('Статус'), { target: { value: 'SHIPPED' } });
    fireEvent.change(screen.getByLabelText('Бренд'), { target: { value: 'shop-1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Найти' }));

    await waitFor(() =>
      expect(listMock).toHaveBeenLastCalledWith({
        q: '000123',
        status: 'SHIPPED',
        shopId: 'shop-1',
        limit: 20,
      }),
    );
  });

  it('buyerUserId из URL фильтрует список и снимается кнопкой', async () => {
    renderPage('/admin/orders?buyerUserId=buyer-1');

    expect(await screen.findByText('buyer-1')).toBeInTheDocument();
    await waitFor(() =>
      expect(listMock).toHaveBeenLastCalledWith({ buyerUserId: 'buyer-1', limit: 20 }),
    );

    fireEvent.click(screen.getByRole('button', { name: 'Убрать фильтр покупателя' }));

    await waitFor(() => expect(listMock).toHaveBeenLastCalledWith({ limit: 20 }));
  });

  it('«Показать ещё» запрашивает следующую страницу с курсором', async () => {
    listMock.mockImplementation(async (query) =>
      query?.cursor === 'cursor-1'
        ? { items: [paidSummary], nextCursor: null }
        : { items: [shippedSummary], nextCursor: 'cursor-1' },
    );
    renderPage();
    await screen.findByText('ART-2026-000123');

    fireEvent.click(screen.getByRole('button', { name: 'Показать ещё' }));

    await waitFor(() =>
      expect(listMock).toHaveBeenLastCalledWith({ limit: 20, cursor: 'cursor-1' }),
    );
    expect(await screen.findByText('ART-2026-000124')).toBeInTheDocument();
  });

  it('карточка показывает позиции, историю, трек, бренд и режим чтения', async () => {
    renderPage();
    fireEvent.click(
      await screen.findByRole('button', { name: 'Открыть заказ ART-2026-000123' }),
    );

    await waitFor(() => expect(detailMock).toHaveBeenCalledWith('o1'));
    const region = await screen.findByRole('region', {
      name: 'Карточка заказа ART-2026-000123',
    });
    expect(await within(region).findByText('Ваза ручной работы')).toBeInTheDocument();
    expect(within(region).getByText(/Почта России · TRACK-1/)).toBeInTheDocument();
    expect(within(region).getByText(/Отправлено/)).toBeInTheDocument();
    expect(within(region).getByText(/Режим чтения/)).toBeInTheDocument();

    const brandLink = await within(region).findByRole('link', {
      name: 'Мастерская керамики',
    });
    expect(brandLink).toHaveAttribute('href', '/admin/brands/shop-1');
    expect(
      within(region).getByRole('link', { name: 'Заказы покупателя →' }),
    ).toHaveAttribute('href', '/admin/orders?buyerUserId=buyer-1');
    expect(within(region).getByRole('link', { name: 'Покупатели →' })).toHaveAttribute(
      'href',
      '/admin/buyers',
    );
  });

  it('пустой результат показывает подсказку', async () => {
    listMock.mockResolvedValue({ items: [], nextCursor: null });
    renderPage();

    expect(
      await screen.findByText('Заказы не найдены — измените запрос или фильтры.'),
    ).toBeInTheDocument();
  });

  it('ошибка загрузки списка показывается сообщением', async () => {
    listMock.mockRejectedValue(new Error('Сервер недоступен'));
    renderPage();

    expect(await screen.findByRole('alert')).toHaveTextContent('Сервер недоступен');
  });
});
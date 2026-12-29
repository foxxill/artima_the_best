import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getCart } from '../../api/cart';
import type { CartView } from '../../api/cart-types';
import { createCheckout } from '../../api/orders';
import { GuestCheckout } from './GuestCheckout';

vi.mock('../../api/cart', () => ({
  getCart: vi.fn(),
  addToCart: vi.fn(),
  updateCartQty: vi.fn(),
  removeCartItem: vi.fn(),
  clearCart: vi.fn(),
  mergeCart: vi.fn(),
  confirmCartPrices: vi.fn(),
}));

vi.mock('../../api/orders', () => ({
  createCheckout: vi.fn(),
  listOrders: vi.fn(),
  getOrder: vi.fn(),
  payOrder: vi.fn(),
  completeOrder: vi.fn(),
  cancelOrder: vi.fn(),
  listSellerOrders: vi.fn(),
  shipOrder: vi.fn(),
}));

const cartMock = vi.mocked(getCart);
const checkoutMock = vi.mocked(createCheckout);

const cart: CartView = {
  currency: 'RUB',
  items: [],
  groups: [
    {
      shopId: 'shop-1',
      shopSlug: 'keramika',
      shopName: 'Мастерская керамики',
      items: [],
      itemsTotalMinor: 100_000,
      shippingPriceMinor: 0,
      pickupAvailable: true,
      leadTimeDays: null,
      isAvailable: true,
      unavailableReason: null,
    },
  ],
  itemsTotalMinor: 100_000,
  hasUnavailable: false,
  ordersCount: 1,
  ordersWarning: null,
  changes: [],
  requiresPriceConfirmation: false,
};

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/checkout']}>
        <Routes>
          <Route path="/checkout" element={<GuestCheckout />} />
          <Route path="/checkout/success/:groupId" element={<div>заказ оформлен</div>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  cartMock.mockResolvedValue(cart);
  checkoutMock.mockResolvedValue({
    checkoutId: 'group-1',
    status: 'COMPLETED',
    totalMinor: 100_000,
    orders: [],
  });
});

describe('GuestCheckout (CRT-06)', () => {
  it('отправляет гостевой checkout с email и ведёт на подтверждение', async () => {
    renderPage();

    fireEvent.change(await screen.findByLabelText('Email для отслеживания заказа'), {
      target: { value: 'guest@example.com' },
    });
    fireEvent.change(screen.getByLabelText('Имя и фамилия'), { target: { value: 'Гость' } });
    fireEvent.change(screen.getByLabelText('Телефон'), { target: { value: '+7 900 000-00-00' } });
    fireEvent.click(screen.getByRole('button', { name: 'Подтвердить и оплатить' }));

    await waitFor(() => expect(checkoutMock).toHaveBeenCalledTimes(1));
    expect(checkoutMock.mock.calls[0]?.[0]).toMatchObject({
      buyerEmail: 'guest@example.com',
      contactName: 'Гость',
      contactPhone: '+7 900 000-00-00',
      delivery: [{ shopId: 'shop-1', method: 'pickup' }],
    });
    expect(await screen.findByText('заказ оформлен')).toBeInTheDocument();
  });

  it('пустая корзина не даёт оформить заказ', async () => {
    cartMock.mockResolvedValue({ ...cart, groups: [], items: [], itemsTotalMinor: 0 });
    renderPage();

    expect(await screen.findByText(/Корзина пуста/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Подтвердить и оплатить' })).toBeNull();
  });
});

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getMe } from '../../api/auth';
import { confirmCartPrices, getCart } from '../../api/cart';
import type { CartItemView, CartView } from '../../api/cart-types';
import { CartPage } from './CartPage';

vi.mock('../../api/auth', () => ({
  getMe: vi.fn(),
  login: vi.fn(),
  register: vi.fn(),
  logout: vi.fn(),
}));

vi.mock('../../api/cart', () => ({
  getCart: vi.fn(),
  addCartItem: vi.fn(),
  updateCartItemQty: vi.fn(),
  removeCartItem: vi.fn(),
  clearCart: vi.fn(),
  mergeCart: vi.fn(),
  confirmCartPrices: vi.fn(),
}));

const getMeMock = vi.mocked(getMe);
const getCartMock = vi.mocked(getCart);
const confirmCartPricesMock = vi.mocked(confirmCartPrices);

const emptyCart: CartView = {
  currency: 'RUB',
  items: [],
  groups: [],
  itemsTotalMinor: 0,
  hasUnavailable: false,
  ordersCount: 0,
  ordersWarning: null,
  changes: [],
  requiresPriceConfirmation: false,
};

function item(overrides: Partial<CartItemView> = {}): CartItemView {
  return {
    id: 'i1',
    productId: 'p1',
    variantId: 'v1',
    shopId: 's1',
    productSlug: 'pled',
    shopSlug: 'anna',
    shopName: 'Мастерская Анны',
    shopShippingPriceMinor: 50_000,
    shopPickupAvailable: true,
    leadTimeDays: null,
    shopReturnPolicy: null,
    title: 'Плед крупной вязки',
    variantTitle: 'Серый 130x170',
    priceMinorSnapshot: 450_000,
    priceMinorAdded: 450_000,
    priceMinorCurrent: 450_000,
    priceChanged: false,
    qty: 2,
    coverUrl: null,
    availableQty: 5,
    isAvailable: true,
    change: null,
    ...overrides,
  };
}

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <CartPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  getMeMock.mockResolvedValue(null);
  getCartMock.mockResolvedValue(emptyCart);
});

describe('CartPage', () => {
  it('показывает пустое состояние', async () => {
    renderPage();

    expect(await screen.findByText(/Корзина пуста/)).toBeInTheDocument();
  });

  it('группирует позиции по брендам и помечает недоступный товар', async () => {
    const gone = item({ isAvailable: false, change: 'PRODUCT_GONE', availableQty: 1 });
    const scarf = item({
      id: 'i2',
      productId: 'p2',
      variantId: 'v2',
      shopId: 's2',
      productSlug: 'sharf',
      shopSlug: 'boris',
      shopName: 'Мастерская Бориса',
      shopShippingPriceMinor: 0,
      shopPickupAvailable: false,
      title: 'Шарф',
      variantTitle: 'Синий',
      priceMinorSnapshot: 200_000,
      priceMinorAdded: 200_000,
      priceMinorCurrent: 200_000,
      qty: 1,
      availableQty: 3,
    });
    getCartMock.mockResolvedValue({
      currency: 'RUB',
      items: [gone, scarf],
      groups: [
        {
          shopId: 's1',
          shopSlug: 'anna',
          shopName: 'Мастерская Анны',
          items: [gone],
          itemsTotalMinor: 900_000,
          shippingPriceMinor: 50_000,
          pickupAvailable: true,
          leadTimeDays: null,
          isAvailable: false,
          unavailableReason: null,
        },
        {
          shopId: 's2',
          shopSlug: 'boris',
          shopName: 'Мастерская Бориса',
          items: [scarf],
          itemsTotalMinor: 200_000,
          shippingPriceMinor: 0,
          pickupAvailable: false,
          leadTimeDays: null,
          isAvailable: true,
          unavailableReason: null,
        },
      ],
      itemsTotalMinor: 1_100_000,
      hasUnavailable: true,
      ordersCount: 2,
      ordersWarning:
        'Заказ будет разделён на 2 заказа от 2 брендов: отдельные отправки, сроки и возвраты.',
      changes: [
        {
          itemId: 'i1',
          variantId: 'v1',
          title: 'Плед крупной вязки',
          kind: 'PRODUCT_GONE',
          priceMinorAdded: null,
          priceMinorCurrent: null,
        },
      ],
      requiresPriceConfirmation: false,
    });

    renderPage();

    expect(await screen.findByText('Мастерская Анны')).toBeInTheDocument();
    expect(screen.getByText('Мастерская Бориса')).toBeInTheDocument();
    expect(screen.getAllByText('Плед крупной вязки').length).toBeGreaterThan(0);
    expect(screen.getByText(/Заказ будет разделён на 2 заказа/)).toBeInTheDocument();
    expect(screen.getAllByText(/больше не продаётся/).length).toBeGreaterThan(0);
    expect(screen.queryByRole('link', { name: 'Оформить заказ' })).not.toBeInTheDocument();
  });

  it('показывает старую и новую цену и требует подтверждения (E-04)', async () => {
    const changed = item({
      priceMinorAdded: 400_000,
      priceMinorSnapshot: 450_000,
      priceMinorCurrent: 450_000,
      priceChanged: true,
      change: 'PRICE_CHANGED',
    });
    getCartMock.mockResolvedValue({
      currency: 'RUB',
      items: [changed],
      groups: [
        {
          shopId: 's1',
          shopSlug: 'anna',
          shopName: 'Мастерская Анны',
          items: [changed],
          itemsTotalMinor: 900_000,
          shippingPriceMinor: 50_000,
          pickupAvailable: true,
          leadTimeDays: null,
          isAvailable: true,
          unavailableReason: null,
        },
      ],
      itemsTotalMinor: 900_000,
      hasUnavailable: false,
      ordersCount: 1,
      ordersWarning: null,
      changes: [
        {
          itemId: 'i1',
          variantId: 'v1',
          title: 'Плед крупной вязки',
          kind: 'PRICE_CHANGED',
          priceMinorAdded: 400_000,
          priceMinorCurrent: 450_000,
        },
      ],
      requiresPriceConfirmation: true,
    });
    confirmCartPricesMock.mockResolvedValue({ ...emptyCart });

    renderPage();

    expect(await screen.findByText(/цена изменилась/)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Оформить заказ' })).not.toBeInTheDocument();

    await userEvent.setup().click(screen.getByRole('button', { name: 'Подтвердить новые цены' }));
    await waitFor(() => expect(confirmCartPricesMock).toHaveBeenCalled());
  });
});

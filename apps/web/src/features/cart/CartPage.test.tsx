import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getCart } from '../../api/cart';
import type { CartView } from '../../api/cart-types';
import { CartPage } from './CartPage';

vi.mock('../../api/cart', () => ({
  getCart: vi.fn(),
  addCartItem: vi.fn(),
  updateCartItemQty: vi.fn(),
  removeCartItem: vi.fn(),
  clearCart: vi.fn(),
}));

const getCartMock = vi.mocked(getCart);

const emptyCart: CartView = {
  currency: 'RUB',
  items: [],
  itemsTotalMinor: 0,
  hasUnavailable: false,
};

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
  getCartMock.mockResolvedValue(emptyCart);
});

describe('CartPage', () => {
  it('показывает пустое состояние', async () => {
    renderPage();

    expect(await screen.findByText(/Корзина пуста/)).toBeInTheDocument();
  });

  it('группирует позиции по мастерским и помечает недоступный товар', async () => {
    getCartMock.mockResolvedValue({
      currency: 'RUB',
      items: [
        {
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
          qty: 2,
          coverUrl: null,
          availableQty: 1,
          isAvailable: false,
        },
        {
          id: 'i2',
          productId: 'p2',
          variantId: 'v2',
          shopId: 's2',
          productSlug: 'sharf',
          shopSlug: 'boris',
          shopName: 'Мастерская Бориса',
          shopShippingPriceMinor: 0,
          shopPickupAvailable: false,
          leadTimeDays: null,
          shopReturnPolicy: null,
          title: 'Шарф',
          variantTitle: 'Синий',
          priceMinorSnapshot: 200_000,
          qty: 1,
          coverUrl: null,
          availableQty: 3,
          isAvailable: true,
        },
      ],
      itemsTotalMinor: 1_100_000,
      hasUnavailable: true,
    });

    renderPage();

    expect(await screen.findByText('Мастерская Анны')).toBeInTheDocument();
    expect(screen.getByText('Мастерская Бориса')).toBeInTheDocument();
    expect(screen.getAllByText('Плед крупной вязки').length).toBeGreaterThan(0);
    expect(screen.getByText(/Некоторые товары стали недоступны/)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Оформить заказ' })).not.toBeInTheDocument();
  });
});
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getCart } from '../../api/cart';
import type { CartItemView, CartView } from '../../api/cart-types';
import { MiniCartDrawer } from './MiniCartDrawer';

vi.mock('../../api/cart', () => ({
  getCart: vi.fn(),
  addCartItem: vi.fn(),
  updateCartItemQty: vi.fn(),
  removeCartItem: vi.fn(),
  clearCart: vi.fn(),
  mergeCart: vi.fn(),
  confirmCartPrices: vi.fn(),
}));

const getCartMock = vi.mocked(getCart);

function item(overrides: Partial<CartItemView> = {}): CartItemView {
  return {
    id: 'i1',
    productId: 'p1',
    variantId: 'v1',
    shopId: 's1',
    productSlug: 'pled',
    shopSlug: 'anna',
    shopName: 'Мастерская Анны',
    shopShippingPriceMinor: 0,
    shopPickupAvailable: true,
    leadTimeDays: null,
    shopReturnPolicy: null,
    title: 'Плед крупной вязки',
    variantTitle: 'Серый',
    priceMinorSnapshot: 450_000,
    priceMinorAdded: 450_000,
    priceMinorCurrent: 450_000,
    priceChanged: false,
    qty: 1,
    coverUrl: null,
    availableQty: 5,
    isAvailable: true,
    change: null,
    ...overrides,
  };
}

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

function renderDrawer(open: boolean, onClose = vi.fn()) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <MiniCartDrawer open={open} onClose={onClose} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return { onClose };
}

beforeEach(() => {
  vi.clearAllMocks();
  getCartMock.mockResolvedValue(emptyCart);
});

describe('MiniCartDrawer (NAV-04)', () => {
  it('закрытая панель ничего не рендерит', () => {
    renderDrawer(false);

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('показывает группы по брендам, предупреждение и итог', async () => {
    const first = item();
    const second = item({
      id: 'i2',
      productId: 'p2',
      variantId: 'v2',
      shopId: 's2',
      productSlug: 'sharf',
      shopSlug: 'boris',
      shopName: 'Мастерская Бориса',
      title: 'Шарф',
      priceMinorSnapshot: 200_000,
      priceMinorAdded: 200_000,
      priceMinorCurrent: 200_000,
    });
    getCartMock.mockResolvedValue({
      currency: 'RUB',
      items: [first, second],
      groups: [
        {
          shopId: 's1',
          shopSlug: 'anna',
          shopName: 'Мастерская Анны',
          items: [first],
          itemsTotalMinor: 450_000,
          shippingPriceMinor: 0,
          pickupAvailable: true,
          leadTimeDays: null,
          isAvailable: true,
          unavailableReason: null,
        },
        {
          shopId: 's2',
          shopSlug: 'boris',
          shopName: 'Мастерская Бориса',
          items: [second],
          itemsTotalMinor: 200_000,
          shippingPriceMinor: 0,
          pickupAvailable: false,
          leadTimeDays: null,
          isAvailable: true,
          unavailableReason: null,
        },
      ],
      itemsTotalMinor: 650_000,
      hasUnavailable: false,
      ordersCount: 2,
      ordersWarning:
        'Заказ будет разделён на 2 заказа от 2 брендов: отдельные отправки, сроки и возвраты.',
      changes: [],
      requiresPriceConfirmation: false,
    });

    renderDrawer(true);

    expect(await screen.findByRole('dialog', { name: 'Корзина' })).toBeInTheDocument();
    expect(await screen.findByText('Мастерская Анны')).toBeInTheDocument();
    expect(screen.getByText('Мастерская Бориса')).toBeInTheDocument();
    expect(screen.getByText(/Заказ будет разделён на 2 заказа/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Перейти в корзину' })).toHaveAttribute(
      'href',
      '/cart',
    );
    expect(screen.getByRole('link', { name: 'Оформить заказ' })).toHaveAttribute(
      'href',
      '/checkout',
    );
  });

  it('пустая корзина предлагает перейти в каталог', async () => {
    renderDrawer(true);

    expect(await screen.findByText('Корзина пуста.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Перейти в каталог' })).toBeInTheDocument();
  });

  it('Escape закрывает панель', async () => {
    const { onClose } = renderDrawer(true);

    await userEvent.setup().keyboard('{Escape}');

    expect(onClose).toHaveBeenCalled();
  });
});

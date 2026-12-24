import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getCart } from '../../api/cart';
import type { CartView } from '../../api/cart-types';
import { createCheckout } from '../../api/orders';
import { getProfile } from '../../api/profile';
import { CheckoutPage } from './CheckoutPage';

vi.mock('../../api/cart', () => ({
  getCart: vi.fn(),
  addCartItem: vi.fn(),
  updateCartItemQty: vi.fn(),
  removeCartItem: vi.fn(),
  clearCart: vi.fn(),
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

vi.mock('../../api/profile', () => ({
  getProfile: vi.fn(),
  updateProfile: vi.fn(),
}));

const getCartMock = vi.mocked(getCart);
const getProfileMock = vi.mocked(getProfile);
const createCheckoutMock = vi.mocked(createCheckout);

const cart: CartView = {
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
      leadTimeDays: 3,
      shopReturnPolicy: 'Возврат в течение 14 дней после получения.',
      title: 'Плед крупной вязки',
      variantTitle: 'Серый',
      priceMinorSnapshot: 100_000,
      qty: 2,
      coverUrl: null,
      availableQty: 5,
      isAvailable: true,
    },
  ],
  itemsTotalMinor: 200_000,
  hasUnavailable: false,
};

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <CheckoutPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  getCartMock.mockResolvedValue(cart);
  getProfileMock.mockResolvedValue({
    id: 'profile-1',
    accountId: 'u1',
    displayName: 'Иван Петров',
    phone: '+7 900 111-22-33',
    avatarUrl: null,
  });
  createCheckoutMock.mockResolvedValue({
    checkoutId: 'c1',
    status: 'COMPLETED',
    totalMinor: 200_000,
    orders: [
      {
        id: 'o1',
        number: 'HM-2026-000001',
        shopId: 's1',
        shopName: 'Мастерская Анны',
        status: 'PAID',
        isPickup: true,
        itemsTotalMinor: 200_000,
        shippingCostMinor: 0,
        totalMinor: 200_000,
        platformFeeMinor: 20_000,
        sellerPayoutMinor: 180_000,
        paymentStatus: 'SUCCEEDED',
        confirmationUrl: null,
      },
    ],
  });
});

describe('CheckoutPage', () => {
  it('показывает бренд и самовывоз по умолчанию', async () => {
    renderPage();

    expect(await screen.findByText('Мастерская Анны')).toBeInTheDocument();
    expect(screen.getByText('Самовывоз')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Иван Петров')).toBeInTheDocument();
  });

  it('показывает срок изготовления и условия возврата бренда до оплаты', async () => {
    renderPage();

    expect(await screen.findByText('Срок изготовления: до 3 дн.')).toBeInTheDocument();
    expect(
      screen.getByText('Возврат в течение 14 дней после получения.'),
    ).toBeInTheDocument();
  });

  it('отправляет контакты и способ получения с Idempotency-Key', async () => {
    renderPage();

    fireEvent.click(await screen.findByRole('button', { name: 'Подтвердить и оплатить' }));

    await waitFor(() => expect(createCheckoutMock).toHaveBeenCalledTimes(1));
    const [body, key] = createCheckoutMock.mock.calls[0] ?? [];
    expect(body).toMatchObject({
      contactName: 'Иван Петров',
      contactPhone: '+7 900 111-22-33',
      delivery: [{ shopId: 's1', method: 'pickup' }],
    });
    expect(key).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('показывает ошибку рядом с полем и не отправляет форму без имени', async () => {
    renderPage();
    const nameInput = await screen.findByDisplayValue('Иван Петров');
    expect(nameInput).toHaveAttribute('autocomplete', 'name');

    fireEvent.change(nameInput, { target: { value: 'А' } });
    fireEvent.click(screen.getByRole('button', { name: 'Подтвердить и оплатить' }));

    expect(await screen.findByText('Укажите имя')).toBeInTheDocument();
    expect(nameInput).toHaveAttribute('aria-invalid', 'true');
    expect(nameInput).toHaveFocus();
    expect(createCheckoutMock).not.toHaveBeenCalled();
  });
});
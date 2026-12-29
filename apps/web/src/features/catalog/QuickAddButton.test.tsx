import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getMe } from '../../api/auth';
import { addCartItem } from '../../api/cart';
import { getProductCard } from '../../api/catalog';
import { ApiError } from '../../api/client';
import type { MeResponse, ProductCard, ProductCardVariant } from '../../api/types';
import { QuickAddButton } from './QuickAddButton';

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

vi.mock('../../api/catalog', () => ({
  listCategories: vi.fn(),
  listProducts: vi.fn(),
  getProductCard: vi.fn(),
}));

const getMeMock = vi.mocked(getMe);
const getProductCardMock = vi.mocked(getProductCard);
const addCartItemMock = vi.mocked(addCartItem);

const user: MeResponse = {
  userId: 'u1',
  email: 'anna@example.com',
  roles: ['BUYER'],
  status: 'ACTIVE',
  mfa: { enabled: false, required: false, recoveryCodesLeft: 0, requiredAt: null },
};

function variant(overrides: Partial<ProductCardVariant> = {}): ProductCardVariant {
  return {
    id: 'v1',
    title: 'M',
    attributes: {},
    axisValues: {},
    sku: null,
    imageUrl: null,
    priceMinor: 690_000,
    stockQty: 3,
    availableQty: 3,
    isDefault: true,
    leadTimeDays: null,
    ...overrides,
  };
}

function card(variants: readonly ProductCardVariant[]): ProductCard {
  return {
    id: 'p1',
    slug: 'hudi-tishe',
    title: 'Худи «Тише»',
    description: '',
    materials: [],
    tags: [],
    attributes: [],
    imageUrls: [],
    priceFromMinor: 690_000,
    leadTimeDays: null,
    availability: {
      mode: 'IN_STOCK',
      canBuyNow: true,
      shipDate: null,
      stockLeft: 2,
      editionLeft: null,
      label: 'В наличии · осталось 2',
      badge: null,
    },
    publishedAt: null,
    category: { slug: 'futbolki-i-hudi', name: 'Футболки и худи', path: '/odezhda/futbolki-i-hudi/' },
    delivery: {
      shippingPriceMinor: 0,
      pickupAvailable: false,
      estimate: {
        minDate: '2026-01-05T00:00:00.000Z',
        maxDate: '2026-01-09T00:00:00.000Z',
        minDays: 4,
        maxDays: 8,
      },
    },
    returns: { policy: null },
    brand: { verified: false, country: null, seller: null },
    taxNote: 'НДС включён в цену',
    shop: {
      slug: 'shum-i-bukvy',
      name: 'Шум и буквы',
      city: null,
      logoUrl: null,
      returnPolicy: null,
      productionTerms: null,
      productionInfo: null,
      shippingPriceMinor: 0,
      pickupAvailable: false,
      vacation: null,
      acceptingOrders: true,
    },
    variants,
  };
}

function renderButton() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/catalog']}>
        <Routes>
          <Route
            path="/catalog"
            element={<QuickAddButton shopSlug="shum-i-bukvy" productSlug="hudi-tishe" />}
          />
          <Route path="/login" element={<p>страница входа</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

async function clickEnabled() {
  const button = await screen.findByRole('button', { name: 'В корзину' });
  await waitFor(() => expect(button).toBeEnabled());
  await userEvent.setup().click(button);
}

beforeEach(() => {
  vi.clearAllMocks();
  getMeMock.mockResolvedValue(user);
  getProductCardMock.mockResolvedValue(card([variant()]));
  addCartItemMock.mockResolvedValue({
    currency: 'RUB',
    items: [],
    groups: [],
    itemsTotalMinor: 0,
    hasUnavailable: false,
    ordersCount: 0,
    ordersWarning: null,
    changes: [],
    requiresPriceConfirmation: false,
  });
});

describe('QuickAddButton', () => {
  it('гость тоже добавляет товар в корзину без входа (этап 6.1)', async () => {
    getMeMock.mockResolvedValue(null);
    renderButton();

    await clickEnabled();

    expect(await screen.findByText('Добавлено ✓')).toBeInTheDocument();
    expect(addCartItemMock).toHaveBeenCalledWith('v1', 1);
    expect(screen.queryByText('страница входа')).not.toBeInTheDocument();
  });

  it('добавляет вариант по умолчанию и показывает подтверждение', async () => {
    renderButton();

    await clickEnabled();

    expect(await screen.findByText('Добавлено ✓')).toBeInTheDocument();
    expect(addCartItemMock).toHaveBeenCalledWith('v1', 1);
  });

  it('пропускает недоступный вариант и берёт следующий', async () => {
    getProductCardMock.mockResolvedValue(
      card([
        variant({ id: 'v1', availableQty: 0, isDefault: true }),
        variant({ id: 'v2', isDefault: false }),
      ]),
    );
    renderButton();

    await clickEnabled();

    await waitFor(() => expect(addCartItemMock).toHaveBeenCalledWith('v2', 1));
  });

  it('сообщает, если доступных вариантов нет', async () => {
    getProductCardMock.mockResolvedValue(card([variant({ availableQty: 0 })]));
    renderButton();

    await clickEnabled();

    expect(await screen.findByText('Нет в наличии')).toBeInTheDocument();
    expect(addCartItemMock).not.toHaveBeenCalled();
  });

  it('объясняет отказ покупать у своего бренда', async () => {
    addCartItemMock.mockRejectedValue(
      new ApiError(403, 'OWN_SHOP_CHECKOUT', 'Нельзя купить у своего бренда'),
    );
    renderButton();

    await clickEnabled();

    expect(await screen.findByText('Это ваш собственный товар')).toBeInTheDocument();
  });
});

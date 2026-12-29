import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { listAddresses } from '../../api/addresses';
import {
  openCheckoutSession,
  updateCheckoutContact,
  updateCheckoutShipping,
} from '../../api/checkout';
import type { CheckoutSession } from '../../api/checkout-types';
import { createCheckout } from '../../api/orders';
import { getProfile } from '../../api/profile';
import type { Address } from '../../api/types';
import { CheckoutPage } from './CheckoutPage';

vi.mock('../../api/checkout', () => ({
  openCheckoutSession: vi.fn(),
  updateCheckoutContact: vi.fn(),
  updateCheckoutShipping: vi.fn(),
  updateCheckoutPayment: vi.fn(),
  getCheckoutReview: vi.fn(),
  reserveCheckoutSession: vi.fn(),
  cancelCheckoutSession: vi.fn(),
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

vi.mock('../../api/addresses', () => ({
  listAddresses: vi.fn(),
  createAddress: vi.fn(),
  updateAddress: vi.fn(),
  deleteAddress: vi.fn(),
}));

// Оформление на сессии доступно вошедшему (этап 6.5): гостю — своя форма.
vi.mock('../../app/session', () => ({
  useSession: () => ({
    isPending: false,
    data: { userId: 'u1', email: 'buyer@example.com', roles: ['BUYER'] },
  }),
}));

const openSessionMock = vi.mocked(openCheckoutSession);
const updateContactMock = vi.mocked(updateCheckoutContact);
const updateShippingMock = vi.mocked(updateCheckoutShipping);
const getProfileMock = vi.mocked(getProfile);
const createCheckoutMock = vi.mocked(createCheckout);
const listAddressesMock = vi.mocked(listAddresses);

const defaultAddress: Address = {
  id: 'a1',
  accountId: 'u1',
  recipientName: 'Иван Петров',
  phone: '+7 900 000-00-00',
  city: 'Москва',
  street: 'Тверская',
  building: '1',
  apartment: '12',
  postalCode: '125009',
  comment: null,
  isDefault: true,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

const secondAddress: Address = {
  ...defaultAddress,
  id: 'a2',
  city: 'Тверь',
  street: 'Советская',
  building: '5',
  apartment: null,
  postalCode: null,
  isDefault: false,
};

function sessionFixture(overrides: Partial<CheckoutSession> = {}): CheckoutSession {
  return {
    id: 'sess-1',
    status: 'OPEN',
    step: 'CONTACT',
    expiresAt: '2026-12-29T23:00:00.000Z',
    contact: { name: null, phone: null, notes: null },
    address: null,
    paymentMethod: null,
    consents: { offer: false, privacy: false },
    groups: [
      {
        shopId: 's1',
        shopName: 'Мастерская Анны',
        seller: {
          name: 'Мастерская Анны',
          phone: '+7 900 000-00-00',
          city: 'Москва',
          address: null,
        },
        items: [
          {
            itemId: 'i1',
            productId: 'p1',
            variantId: 'v1',
            title: 'Плед крупной вязки',
            variantTitle: 'Серый',
            qty: 2,
            unitPriceMinor: 100_000,
            lineTotalMinor: 200_000,
            coverUrl: null,
            leadTimeDays: 3,
            isAvailable: true,
          },
        ],
        itemsTotalMinor: 200_000,
        deliveryOptions: [
          {
            methodId: 'legacy:s1:shipping',
            code: 'shipping',
            name: 'Доставка',
            kind: 'COURIER',
            priceMinor: 50_000,
            minDays: 0,
            maxDays: 0,
            isPickup: false,
            available: true,
            reason: null,
          },
          {
            methodId: 'legacy:s1:pickup',
            code: 'pickup',
            name: 'Самовывоз',
            kind: 'PICKUP',
            priceMinor: 0,
            minDays: 0,
            maxDays: 0,
            isPickup: true,
            available: true,
            reason: null,
          },
        ],
        selectedMethodId: 'legacy:s1:pickup',
        deliveryAvailable: true,
        deliveryError: null,
        shippingCostMinor: 0,
        minOrderMinor: null,
        minOrderShortfallMinor: 0,
        leadTimeDays: 3,
        reservation: { status: 'NONE', expiresAt: null, conflicts: [] },
        totalMinor: 200_000,
      },
    ],
    totals: { itemsMinor: 200_000, shippingMinor: 0, taxMinor: 33_333, totalMinor: 200_000 },
    tax: {
      code: 'VAT_20',
      name: 'НДС 20 %',
      rateBps: 2000,
      isIncluded: true,
      taxMinor: 33_333,
      note: 'НДС включён в цену',
    },
    blockers: ['CONTACT_REQUIRED', 'CONSENT_REQUIRED'],
    canSubmit: false,
    ...overrides,
  };
}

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
  openSessionMock.mockResolvedValue(sessionFixture());
  updateContactMock.mockResolvedValue(sessionFixture({ step: 'SHIPPING' }));
  updateShippingMock.mockResolvedValue(sessionFixture({ step: 'PAYMENT' }));
  listAddressesMock.mockResolvedValue([]);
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
    orders: [],
  });
});

describe('CheckoutPage', () => {
  it('открывает сессию и показывает шаг контакта с данными профиля', async () => {
    renderPage();

    expect(await screen.findByDisplayValue('Иван Петров')).toBeInTheDocument();
    expect(screen.getByDisplayValue('+7 900 111-22-33')).toBeInTheDocument();
    expect(openSessionMock).toHaveBeenCalledTimes(1);
  });

  it('отправляет контакт на шаг сессии', async () => {
    renderPage();

    fireEvent.click(await screen.findByRole('button', { name: 'Далее: доставка' }));

    await waitFor(() => expect(updateContactMock).toHaveBeenCalledTimes(1));
    expect(updateContactMock.mock.calls[0]?.[0]).toMatchObject({
      contactName: 'Иван Петров',
      contactPhone: '+7 900 111-22-33',
    });
  });

  it('показывает ошибку рядом с полем и не отправляет форму без имени', async () => {
    renderPage();
    const nameInput = await screen.findByDisplayValue('Иван Петров');
    expect(nameInput).toHaveAttribute('autocomplete', 'name');

    fireEvent.change(nameInput, { target: { value: 'А' } });
    fireEvent.click(screen.getByRole('button', { name: 'Далее: доставка' }));

    expect(await screen.findByText('Укажите имя')).toBeInTheDocument();
    expect(nameInput).toHaveAttribute('aria-invalid', 'true');
    expect(nameInput).toHaveFocus();
    expect(updateContactMock).not.toHaveBeenCalled();
  });

  it('на шаге доставки показывает бренд, методы и срок изготовления', async () => {
    openSessionMock.mockResolvedValue(sessionFixture({ step: 'SHIPPING' }));
    renderPage();

    expect(await screen.findByText('Мастерская Анны')).toBeInTheDocument();
    expect(screen.getByText('Срок изготовления: до 3 дн.')).toBeInTheDocument();
    expect(screen.getByLabelText('Получение')).toHaveValue('legacy:s1:pickup');
  });

  it('подставляет основной адрес из адресной книги при выборе доставки', async () => {
    listAddressesMock.mockResolvedValue([defaultAddress, secondAddress]);
    openSessionMock.mockResolvedValue(sessionFixture({ step: 'SHIPPING' }));
    renderPage();

    const method = await screen.findByLabelText('Получение');
    fireEvent.change(method, { target: { value: 'legacy:s1:shipping' } });

    const address = await screen.findByLabelText(/^Адрес$/);
    await waitFor(() =>
      expect(address).toHaveValue('Москва, Тверская, д. 1, кв. 12, 125009'),
    );
  });

  it('выбор сохранённого адреса заполняет поле адреса', async () => {
    listAddressesMock.mockResolvedValue([defaultAddress, secondAddress]);
    openSessionMock.mockResolvedValue(sessionFixture({ step: 'SHIPPING' }));
    renderPage();

    fireEvent.change(await screen.findByLabelText('Получение'), {
      target: { value: 'legacy:s1:shipping' },
    });

    const picker = await screen.findByLabelText('Сохранённый адрес');
    fireEvent.change(picker, { target: { value: 'a2' } });

    await waitFor(() =>
      expect(screen.getByLabelText(/^Адрес$/)).toHaveValue('Тверь, Советская, д. 5'),
    );
  });
});



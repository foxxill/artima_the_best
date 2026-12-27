import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { hideProduct, listAdminProducts } from '../../api/admin';
import type { AdminProductItem } from '../../api/types';
import { AdminProductsPage } from './AdminProductsPage';

vi.mock('../../api/admin', () => ({
  listAdminProducts: vi.fn(),
  getAdminProduct: vi.fn(),
  hideProduct: vi.fn(),
  restoreProduct: vi.fn(),
}));

const listMock = vi.mocked(listAdminProducts);
const hideMock = vi.mocked(hideProduct);

const item: AdminProductItem = {
  shop: { id: 's1', slug: 'anna-shop', name: 'Бренд Анны' },
  product: {
    id: 'p1',
    shopId: 's1',
    categoryId: 'c1',
    slug: 'pled',
    title: 'Плед',
    description: 'Тёплый плед',
    materials: ['шерсть'],
    tags: [],
    attributes: {},
    imageUrls: [],
    imageMediaIds: [],
    status: 'PUBLISHED',
    isHidden: false,
    moderationHiddenAt: null,
    moderationNote: null,
    publishedAt: '2026-01-01T00:00:00.000Z',
    priceFromMinor: 450_000,
    leadTimeDays: null,
    availabilityMode: 'IN_STOCK',
    productionDaysMin: null,
    productionDaysMax: null,
    preorderShipDate: null,
    editionSize: null,
    editionNumber: null,
    scheduledPublishAt: null,
    salesCount: 0,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    variants: [],
  },
};

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <AdminProductsPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  listMock.mockResolvedValue([item]);
  hideMock.mockResolvedValue({
    ...item,
    product: {
      ...item.product,
      moderationHiddenAt: '2026-01-02T00:00:00.000Z',
      moderationNote: 'Фото не соответствуют',
    },
    events: [],
  });
});

describe('AdminProductsPage', () => {
  it('показывает бренд товара и скрывает товар с причиной и сообщением', async () => {
    renderPage();

    expect(await screen.findByText('Плед')).toBeInTheDocument();
    expect(screen.getByText('Бренд Анны')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Скрыть' }));
    fireEvent.change(screen.getByPlaceholderText('Видна только команде; обязательна'), {
      target: { value: 'фото не соответствуют' },
    });
    fireEvent.change(
      screen.getByPlaceholderText('Обязательно при скрытии; бренд увидит его в кабинете'),
      { target: { value: 'Фото не соответствуют товару' } },
    );
    fireEvent.click(screen.getByRole('button', { name: 'Скрыть товар' }));

    await waitFor(() =>
      expect(hideMock).toHaveBeenCalledWith('p1', {
        internalReason: 'фото не соответствуют',
        publicMessage: 'Фото не соответствуют товару',
      }),
    );
  });

  it('скрытый товар помечен и предлагает вернуть', async () => {
    listMock.mockResolvedValue([
      {
        ...item,
        product: {
          ...item.product,
          moderationHiddenAt: '2026-01-02T00:00:00.000Z',
          moderationNote: 'Фото не соответствуют',
        },
      },
    ]);
    renderPage();

    expect(await screen.findByText('скрыт модератором')).toBeInTheDocument();
    expect(screen.getByText('Сообщение бренду: Фото не соответствуют')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Вернуть' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Скрыть' })).not.toBeInTheDocument();
  });

  it('поиск применяется по кнопке «Найти»', async () => {
    renderPage();
    await screen.findByText('Плед');

    fireEvent.change(screen.getByLabelText('Поиск товаров'), { target: { value: '  плед ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Найти' }));

    await waitFor(() => expect(listMock).toHaveBeenCalledWith({ q: 'плед' }));
  });
});

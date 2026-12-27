import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getMe } from '../../api/auth';
import { getProductCard } from '../../api/catalog';
import { getSimilarProducts } from '../../api/search';
import type { ProductCard } from '../../api/types';
import { ProductPage } from './ProductPage';

vi.mock('../../api/catalog', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/catalog')>();
  return { ...actual, getProductCard: vi.fn() };
});

vi.mock('../../api/search', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/search')>();
  return { ...actual, getSimilarProducts: vi.fn() };
});

vi.mock('../../api/auth', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/auth')>();
  return { ...actual, getMe: vi.fn() };
});

vi.mock('../../api/community', () => ({
  listFavorites: vi.fn(async () => []),
  addFavorite: vi.fn(async () => undefined),
  removeFavorite: vi.fn(async () => undefined),
  getFollows: vi.fn(async () => ({ shops: [], newProducts: [] })),
  followShop: vi.fn(async () => undefined),
  unfollowShop: vi.fn(async () => undefined),
}));

vi.mock('../../api/reviews', () => ({
  listReviews: vi.fn(async () => ({ items: [], count: 0, average: null })),
  getReviewEligibility: vi.fn(async () => ({ canReview: false, review: null })),
  upsertReview: vi.fn(),
  hideReview: vi.fn(),
}));

const getProductCardMock = vi.mocked(getProductCard);
const getSimilarProductsMock = vi.mocked(getSimilarProducts);
const getMeMock = vi.mocked(getMe);

const card: ProductCard = {
  id: 'p1',
  slug: 'pled-krupnoy-vyazki',
  title: 'Плед крупной вязки',
  description: 'Тёплый плед ручной вязки',
  materials: ['шерсть'],
  tags: ['ручная работа'],
  imageUrls: ['https://cdn.example.com/pled-1.jpg', 'https://cdn.example.com/pled-2.jpg'],
  priceFromMinor: 450_000,
  leadTimeDays: 5,
  availability: {
    mode: 'IN_STOCK',
    canBuyNow: true,
    shipDate: null,
    stockLeft: 3,
    editionLeft: null,
    label: 'В наличии · осталось 3',
    badge: null,
  },
  publishedAt: '2026-01-01T00:00:00.000Z',
  category: { slug: 'tekstil', name: 'Текстиль', path: '/dom/tekstil/' },
  attributes: [
    {
      code: 'material',
      name: 'Материал',
      type: 'MULTISELECT',
      unit: null,
      value: ['Шерсть мериноса', 'Акрил'],
    },
    { code: 'god', name: 'Год', type: 'NUMBER', unit: 'год', value: 2024 },
    {
      code: 'gabarity',
      name: 'Габариты',
      type: 'DIMENSIONS',
      unit: 'см',
      value: { length: 180, width: 120, height: 5 },
    },
    { code: 'ruchnaya', name: 'Ручная работа', type: 'BOOL', unit: null, value: true },
  ],
  shop: {
    slug: 'anna',
    name: 'Мастерская Анны',
    city: 'Санкт-Петербург',
    logoUrl: null,
    returnPolicy: 'Возврат в течение 14 дней после получения.',
    productionTerms: 'Изготовление на заказ — 5 дней.',
    shippingPriceMinor: 50_000,
    pickupAvailable: true,
  },
  variants: [
    {
      id: 'v1',
      title: 'Серый',
      attributes: { цвет: 'серый' },
      priceMinor: 450_000,
      stockQty: 3,
      availableQty: 3,
      isDefault: true,
      leadTimeDays: null,
    },
    {
      id: 'v2',
      title: 'Срочный',
      attributes: {},
      priceMinor: 500_000,
      stockQty: 1,
      availableQty: 1,
      isDefault: false,
      leadTimeDays: 2,
    },
  ],
};

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/shops/anna/products/pled-krupnoy-vyazki']}>
        <Routes>
          <Route
            path="/shops/:shopSlug/products/:productSlug"
            element={<ProductPage />}
          />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  getProductCardMock.mockResolvedValue(card);
  getSimilarProductsMock.mockResolvedValue({ items: [] });
  getMeMock.mockResolvedValue(null);
});

describe('ProductPage', () => {
  it('показывает главное фото товара и переключает его по клику на миниатюру', async () => {
    renderPage();

    const mainImage = await screen.findByRole('img', { name: 'Плед крупной вязки' });
    expect(mainImage).toHaveAttribute('src', 'https://cdn.example.com/pled-1.jpg');

    const second = screen.getByRole('button', { name: 'Фото 2' });
    expect(screen.getByRole('button', { name: 'Фото 1' })).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(second);

    expect(mainImage).toHaveAttribute('src', 'https://cdn.example.com/pled-2.jpg');
    expect(second).toHaveAttribute('aria-pressed', 'true');
  });

  it('показывает срок изготовления выбранного варианта', async () => {
    renderPage();

    expect(await screen.findByText(/изготовление 5 дн\./)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('radio', { name: /Срочный/ }));

    expect(await screen.findByText(/изготовление 2 дн\./)).toBeInTheDocument();
  });

  it('показывает условия возврата и производства бренда', async () => {
    renderPage();

    expect(
      await screen.findByText('Возврат в течение 14 дней после получения.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Условия производства')).toBeInTheDocument();
  });

  it('показывает пустое состояние, когда похожих товаров нет', async () => {
    getSimilarProductsMock.mockResolvedValue({ items: [] });
    renderPage();

    expect(await screen.findByText('Похожих товаров пока нет.')).toBeInTheDocument();
  });

  it('показывает ошибку похожих товаров, не ломая карточку', async () => {
    getSimilarProductsMock.mockRejectedValueOnce(new Error('Поиск недоступен'));
    renderPage();

    expect(await screen.findByText('Поиск недоступен')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Плед крупной вязки' })).toBeInTheDocument();
  });

  it('показывает характеристики с единицами, габаритами и «Да/Нет»', async () => {
    renderPage();

    expect(await screen.findByRole('heading', { name: 'Характеристики' })).toBeInTheDocument();
    expect(screen.getByText('Шерсть мериноса, Акрил')).toBeInTheDocument();
    expect(screen.getByText('2024 год')).toBeInTheDocument();
    expect(screen.getByText('180 × 120 × 5 см')).toBeInTheDocument();
    expect(screen.getByText('Да')).toBeInTheDocument();
  });

  it('скрывает секцию характеристик, когда значений нет', async () => {
    getProductCardMock.mockResolvedValue({ ...card, attributes: [] });
    renderPage();

    await screen.findByRole('heading', { name: 'Плед крупной вязки' });
    expect(screen.queryByRole('heading', { name: 'Характеристики' })).not.toBeInTheDocument();
  });

  it('показывает подпись наличия из карточки', async () => {
    renderPage();

    expect(await screen.findByText('В наличии · осталось 3')).toBeInTheDocument();
  });

  it('блокирует покупку, когда сервер говорит «продано»', async () => {
    getProductCardMock.mockResolvedValue({
      ...card,
      availability: {
        mode: 'ONE_OF_A_KIND',
        canBuyNow: false,
        shipDate: null,
        stockLeft: 0,
        editionLeft: null,
        label: 'Продано',
        badge: '1 из 1',
      },
    });
    renderPage();

    expect(await screen.findByText('Продано')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'В корзину' })).toBeDisabled();
  });
});

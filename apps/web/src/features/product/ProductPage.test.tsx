import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getMe } from '../../api/auth';
import { ApiError } from '../../api/client';
import { getProductCardById } from '../../api/catalog';
import { getSimilarProducts } from '../../api/search';
import type { ProductCard } from '../../api/types';
import { ProductPage } from './ProductPage';

vi.mock('../../api/catalog', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/catalog')>();
  return { ...actual, getProductCardById: vi.fn() };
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

const getProductCardByIdMock = vi.mocked(getProductCardById);
const getSimilarProductsMock = vi.mocked(getSimilarProducts);
const getMeMock = vi.mocked(getMe);

const PRODUCT_ID = '0193a5b2-0000-7000-8000-000000000001';

const card: ProductCard = {
  id: PRODUCT_ID,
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
    vacation: null,
    acceptingOrders: true,
  },
  variants: [
    {
      id: 'v1',
      title: 'Серый',
      attributes: { цвет: 'серый' },
      axisValues: {},
      sku: null,
      imageUrl: null,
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
      axisValues: {},
      sku: null,
      imageUrl: null,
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
      <MemoryRouter initialEntries={[`/p/pled-krupnoy-vyazki-${PRODUCT_ID}`]}>
        <Routes>
          <Route path="/p/:slugAndId" element={<ProductPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  getProductCardByIdMock.mockResolvedValue(card);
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
    getProductCardByIdMock.mockResolvedValue({ ...card, attributes: [] });
    renderPage();

    await screen.findByRole('heading', { name: 'Плед крупной вязки' });
    expect(screen.queryByRole('heading', { name: 'Характеристики' })).not.toBeInTheDocument();
  });

  it('показывает подпись наличия из карточки', async () => {
    renderPage();

    expect(await screen.findByText('В наличии · осталось 3')).toBeInTheDocument();
  });

  it('блокирует покупку, когда сервер говорит «продано»', async () => {
    getProductCardByIdMock.mockResolvedValue({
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

  it('недоступная комбинация неактивна с причиной', async () => {
    getProductCardByIdMock.mockResolvedValue({
      ...card,
      variants: [
        {
          id: 'v1',
          title: 'Белый S',
          attributes: {},
          axisValues: { Цвет: 'Белый', Размер: 'S' },
          sku: 'SKU-1',
          imageUrl: null,
          priceMinor: 450_000,
          stockQty: 3,
          availableQty: 3,
          isDefault: true,
          leadTimeDays: null,
        },
        {
          id: 'v2',
          title: 'Белый M',
          attributes: {},
          axisValues: { Цвет: 'Белый', Размер: 'M' },
          sku: 'SKU-2',
          imageUrl: null,
          priceMinor: 450_000,
          stockQty: 0,
          availableQty: 0,
          isDefault: false,
          leadTimeDays: null,
        },
      ],
    });
    renderPage();

    expect(await screen.findByRole('button', { name: 'Белый' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByRole('button', { name: 'M — нет в наличии' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'S' })).toBeEnabled();
  });

  it('выбор варианта переключает галерею, цену и срок', async () => {
    getProductCardByIdMock.mockResolvedValue({
      ...card,
      variants: [
        {
          id: 'v1',
          title: 'Белый',
          attributes: {},
          axisValues: { Цвет: 'Белый' },
          sku: null,
          imageUrl: null,
          priceMinor: 450_000,
          stockQty: 3,
          availableQty: 3,
          isDefault: true,
          leadTimeDays: null,
        },
        {
          id: 'v2',
          title: 'Чёрный',
          attributes: {},
          axisValues: { Цвет: 'Чёрный' },
          sku: null,
          imageUrl: 'https://cdn.example.com/black.jpg',
          priceMinor: 500_000,
          stockQty: 1,
          availableQty: 1,
          isDefault: false,
          leadTimeDays: 2,
        },
      ],
    });
    renderPage();

    const mainImage = await screen.findByRole('img', { name: 'Плед крупной вязки' });
    expect(mainImage).toHaveAttribute('src', 'https://cdn.example.com/pled-1.jpg');

    fireEvent.click(screen.getByRole('button', { name: 'Чёрный' }));

    expect(mainImage).toHaveAttribute('src', 'https://cdn.example.com/black.jpg');
    expect(screen.getByText(/изготовление 2 дн\./)).toBeInTheDocument();
    expect(screen.getByText(/5\s*000/)).toBeInTheDocument();
  });

  it('недоступный товар (410) показывает SYS-02 со ссылкой на архив и бренд', async () => {
    getProductCardByIdMock.mockRejectedValue(
      new ApiError(410, 'PRODUCT_GONE', 'Товар больше не продаётся', {
        productId: 'p1',
        reason: 'ARCHIVED',
        archiveUrl: '/archive/pled-krupnoy-vyazki-p1',
        shop: { slug: 'anna', name: 'Мастерская Анны' },
      }),
    );
    renderPage();

    expect(await screen.findByText('Товар больше не продаётся')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Архивная страница/ })).toHaveAttribute(
      'href',
      '/archive/pled-krupnoy-vyazki-p1',
    );
    expect(screen.getByRole('link', { name: /Мастерская Анны/ })).toHaveAttribute(
      'href',
      '/b/anna',
    );
    await waitFor(() => expect(getSimilarProductsMock).toHaveBeenCalledWith('p1'));
  });

  it('410 без ссылки на архив показывает только каталог и похожие', async () => {
    getProductCardByIdMock.mockRejectedValue(
      new ApiError(410, 'PRODUCT_GONE', 'Товар больше не продаётся', {
        productId: 'p1',
        reason: 'UNAVAILABLE',
      }),
    );
    renderPage();

    expect(await screen.findByText('Товар больше не продаётся')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Архивная страница/ })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Все категории/ })).toHaveAttribute(
      'href',
      '/categories',
    );
  });

  it('отпуск бренда HIDE_BUY (этап 3.6): плашка и недоступная покупка', async () => {
    getProductCardByIdMock.mockResolvedValue({
      ...card,
      availability: { ...card.availability, canBuyNow: false },
      shop: {
        ...card.shop,
        vacation: {
          state: 'ACTIVE',
          from: '2026-06-10T00:00:00.000Z',
          to: '2026-06-20T00:00:00.000Z',
          mode: 'HIDE_BUY',
          message: 'Вернёмся 20 июня',
          hidesBuy: true,
        },
        acceptingOrders: false,
      },
    });
    renderPage();

    expect(await screen.findByText(/Бренд в отпуске/)).toBeInTheDocument();
    expect(screen.getByText('Оформление заказов временно недоступно.')).toBeInTheDocument();
    expect(screen.getByText('Вернёмся 20 июня')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'В корзину' })).toBeDisabled();
  });

  it('приостановленный бренд: карточка показывает SYS-10', async () => {
    getProductCardByIdMock.mockRejectedValue(
      new ApiError(410, 'SHOP_SUSPENDED', 'Бренд временно не принимает заказы', {
        shopId: 'shop-1',
        slug: 'anna',
        name: 'Мастерская Анны',
      }),
    );
    renderPage();

    expect(
      await screen.findByRole('heading', { name: 'Бренд временно не принимает заказы' }),
    ).toBeInTheDocument();
    expect(screen.getByText(/«Мастерская Анны»/)).toBeInTheDocument();
  });
});

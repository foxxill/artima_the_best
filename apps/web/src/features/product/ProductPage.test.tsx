import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getMe } from '../../api/auth';
import { ApiError } from '../../api/client';
import { getProductCardById, listProducts } from '../../api/catalog';
import { getProductEditorialLabel } from '../../api/collections';
import { getSimilarProducts } from '../../api/search';
import type { ProductCard, ProductListItem } from '../../api/types';
import { ProductPage } from './ProductPage';

vi.mock('../../api/catalog', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/catalog')>();
  return { ...actual, getProductCardById: vi.fn(), listProducts: vi.fn() };
});

vi.mock('../../api/collections', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/collections')>();
  return { ...actual, getProductEditorialLabel: vi.fn(async () => ({ collection: null })) };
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
const listProductsMock = vi.mocked(listProducts);
const getProductEditorialLabelMock = vi.mocked(getProductEditorialLabel);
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
  delivery: {
    shippingPriceMinor: 50_000,
    pickupAvailable: true,
    estimate: {
      minDate: '2026-01-05T00:00:00.000Z',
      maxDate: '2026-01-09T00:00:00.000Z',
      minDays: 4,
      maxDays: 8,
    },
  },
  returns: { policy: 'Возврат в течение 14 дней после получения.' },
  brand: { verified: false, country: null, seller: null },
  taxNote: 'НДС включён в цену',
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
    productionInfo: null,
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

function listItem(id: string, title: string): ProductListItem {
  return {
    id,
    shopId: 'shop-1',
    shopSlug: 'anna',
    shopName: 'Мастерская Анны',
    slug: `product-${id}`,
    title,
    priceFromMinor: 100_000,
    imageUrls: [],
    publishedAt: '2026-01-01T00:00:00.000Z',
    leadTimeDays: null,
    tags: [],
    category: { slug: 'tekstil', name: 'Текстиль' },
  };
}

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
  listProductsMock.mockResolvedValue({ items: [], nextCursor: null });
  getProductEditorialLabelMock.mockResolvedValue({ collection: null, selection: null });
  getMeMock.mockResolvedValue(null);
});

describe('ProductPage', () => {
  it('показывает главное фото товара и переключает его по клику на миниатюру', async () => {
    renderPage();

    const mainImage = await screen.findByRole('img', { name: 'Плед крупной вязки — фото 1 из 2' });
    expect(mainImage).toHaveAttribute('src', 'https://cdn.example.com/pled-1.jpg');

    const second = screen.getByRole('button', { name: 'Фото 2' });
    expect(screen.getByRole('button', { name: 'Фото 1' })).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(second);

    expect(mainImage).toHaveAttribute('src', 'https://cdn.example.com/pled-2.jpg');
    expect(second).toHaveAttribute('aria-pressed', 'true');
  });

  it('ставит canonical, OG-превью и title карточки (этап 4.7)', async () => {
    renderPage();

    await screen.findByRole('heading', { name: 'Плед крупной вязки' });

    expect(document.title).toBe('Плед крупной вязки — ARTIMA');
    expect(document.head.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(
      `${window.location.origin}/p/pled-krupnoy-vyazki-${PRODUCT_ID}`,
    );
    expect(
      document.head.querySelector('meta[property="og:image"]')?.getAttribute('content'),
    ).toBe('https://cdn.example.com/pled-1.jpg');
    expect(
      document.head.querySelector('meta[property="og:type"]')?.getAttribute('content'),
    ).toBe('product');
    expect(document.head.querySelector('meta[name="robots"]')).toBeNull();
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

    const mainImage = await screen.findByRole('img', { name: 'Плед крупной вязки — фото 1 из 2' });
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

  it('галерея: стрелки клавиатуры переключают фото (PDP-01)', async () => {
    renderPage();

    const mainImage = await screen.findByRole('img', { name: 'Плед крупной вязки — фото 1 из 2' });
    const first = screen.getByRole('button', { name: 'Фото 1' });

    fireEvent.keyDown(first, { key: 'ArrowRight' });
    expect(mainImage).toHaveAttribute('src', 'https://cdn.example.com/pled-2.jpg');

    fireEvent.keyDown(first, { key: 'ArrowLeft' });
    expect(mainImage).toHaveAttribute('src', 'https://cdn.example.com/pled-1.jpg');
  });

  it('галерея: zoom открывается в диалоге и закрывается по Esc', async () => {
    renderPage();

    await screen.findByRole('img', { name: 'Плед крупной вязки — фото 1 из 2' });
    fireEvent.click(screen.getByRole('button', { name: 'Увеличить фото' }));

    const dialog = screen.getByRole('dialog', { name: /Фото товара/ });
    expect(dialog).toBeInTheDocument();

    fireEvent.keyDown(dialog, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('показывает расчётную доставку, стоимость и самовывоз (PDP-06, PDP-07)', async () => {
    renderPage();

    expect(await screen.findByText(/Ожидаемая доставка:/)).toBeInTheDocument();
    expect(screen.getByText(/Доставка по России: 500/)).toBeInTheDocument();
    expect(screen.getByText(/самовывоз доступен/)).toBeInTheDocument();
  });

  it('показывает продавца, страну и значок проверки бренда (PDP-02, BRD-12)', async () => {
    getProductCardByIdMock.mockResolvedValue({
      ...card,
      brand: {
        verified: true,
        country: 'Россия',
        seller: { entityType: 'IP', registrationData: 'ИНН 770000000000', country: 'Россия' },
      },
    });
    renderPage();

    expect(await screen.findByText('Бренд проверен ARTIMA')).toBeInTheDocument();
    expect(screen.getByText(/не гарантия качества каждого изделия/)).toBeInTheDocument();
    expect(screen.getByText('Продавец: ИП · ИНН 770000000000')).toBeInTheDocument();
    expect(screen.getByText('Санкт-Петербург · Россия')).toBeInTheDocument();
  });

  it('метка редакции ведёт на подборку (PDP-22)', async () => {
    getProductEditorialLabelMock.mockResolvedValue({
      collection: { slug: 'limit', title: 'Лимит' },
      selection: null,
    });
    renderPage();

    const link = await screen.findByRole('link', { name: /ARTIMA SELECTS · Лимит/ });
    expect(link).toHaveAttribute('href', '/selects/limit');
  });

  it('метка «Выбор редакции» показывает срок и ведёт на подборку (CAT-08)', async () => {
    getProductEditorialLabelMock.mockResolvedValue({
      collection: null,
      selection: {
        expiresAt: '2026-03-01T00:00:00.000Z',
        collection: { slug: 'limit', title: 'Лимит' },
      },
    });
    renderPage();

    const link = await screen.findByRole('link', { name: /Выбор редакции · Лимит/ });
    expect(link).toHaveAttribute('href', '/selects/limit');
    expect(screen.getByText(/до 01\.03\.2026/)).toBeInTheDocument();
  });

  it('показывает пометку о налогах и предупреждение о единственном экземпляре (PDP-04, PDP-12)', async () => {
    getProductCardByIdMock.mockResolvedValue({
      ...card,
      availability: {
        ...card.availability,
        mode: 'ONE_OF_A_KIND',
        label: 'Единственный экземпляр',
      },
    });
    renderPage();

    expect(await screen.findByText('НДС включён в цену')).toBeInTheDocument();
    expect(screen.getByText(/резерв действует только во время оплаты/)).toBeInTheDocument();
  });

  it('не создаёт ложной срочности: только реальный остаток и никаких таймеров (§3.3)', async () => {
    renderPage();

    await screen.findByText('В наличии · осталось 3');
    const text = document.body.textContent ?? '';
    expect(text).not.toMatch(/смотрят|тороп|успей|осталось \d+ минут/);
  });

  it('сообщить о проблеме ведёт на форму жалобы с id товара (PDP-20)', async () => {
    renderPage();

    const link = await screen.findByRole('link', { name: 'Сообщить о проблеме' });
    expect(link).toHaveAttribute('href', `/report?product=${PRODUCT_ID}`);
  });

  it('поделиться копирует ссылку, если нативного меню нет (PDP-14)', async () => {
    const writeText = vi.fn(async () => undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    renderPage();

    fireEvent.click(await screen.findByRole('button', { name: 'Поделиться' }));

    await waitFor(() => expect(writeText).toHaveBeenCalledWith(window.location.href));
    expect(await screen.findByText('Ссылка скопирована')).toBeInTheDocument();
  });

  it('ещё от бренда: показывает товары бренда без текущего (PDP-16)', async () => {
    listProductsMock.mockResolvedValue({
      items: [listItem(PRODUCT_ID, 'Плед крупной вязки'), listItem('other-1', 'Шарф из мериноса')],
      nextCursor: null,
    });
    renderPage();

    expect(await screen.findByRole('heading', { name: 'Ещё от бренда' })).toBeInTheDocument();
    expect(await screen.findByText('Шарф из мериноса')).toBeInTheDocument();
    expect(listProductsMock).toHaveBeenCalledWith({ shop: 'anna', limit: 5 });
  });

  it('SEO-разметка Product/Offer/Brand/Breadcrumb в JSON-LD (PDP-25)', async () => {
    renderPage();

    await screen.findByRole('heading', { name: 'Плед крупной вязки' });
    const script = document.querySelector('script[type="application/ld+json"]');
    expect(script).not.toBeNull();
    const data = JSON.parse(script?.textContent ?? '{}') as {
      '@graph': Array<Record<string, unknown>>;
    };
    const productNode = data['@graph'][0] as Record<string, unknown>;
    expect(productNode['@type']).toBe('Product');
    expect(productNode.name).toBe('Плед крупной вязки');
    expect(productNode.brand).toEqual({ '@type': 'Brand', name: 'Мастерская Анны' });
    expect(productNode.offers).toMatchObject({
      '@type': 'Offer',
      priceCurrency: 'RUB',
      price: '4500.00',
      availability: 'https://schema.org/InStock',
    });
    const crumbs = data['@graph'][1] as { '@type': string; itemListElement: unknown[] };
    expect(crumbs['@type']).toBe('BreadcrumbList');
    expect(crumbs.itemListElement).toHaveLength(4);
  });
});

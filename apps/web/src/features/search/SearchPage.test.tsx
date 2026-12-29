import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getImageSearch, searchProducts, sendSearchFeedback } from '../../api/search';
import type { SearchItem, SearchResponse, VisualSearchResponse } from '../../api/search-types';
import { SearchPage } from './SearchPage';

vi.mock('../../api/search', () => ({
  searchProducts: vi.fn(),
  getSimilarProducts: vi.fn(),
  getSearchMeta: vi.fn(),
  getSearchSuggest: vi.fn(),
  getImageSearch: vi.fn(),
  searchByImage: vi.fn(),
  deleteImageSearch: vi.fn(),
  sendSearchFeedback: vi.fn(),
}));

vi.mock('../../api/media', () => ({
  uploadReferenceImage: vi.fn(),
  uploadImage: vi.fn(),
  requestUploadIntent: vi.fn(),
  completeUpload: vi.fn(),
  deleteMedia: vi.fn(),
  isAllowedImageType: vi.fn(() => true),
  MAX_PRODUCT_IMAGES: 10,
  MAX_IMAGE_BYTES: 10 * 1024 * 1024,
  ALLOWED_IMAGE_TYPES: ['image/jpeg', 'image/png', 'image/webp', 'image/avif'],
}));

vi.mock('../../api/auth', () => ({
  getMe: vi.fn(async () => null),
  login: vi.fn(),
  register: vi.fn(),
  logout: vi.fn(),
}));

vi.mock('../../api/community', () => ({
  listFavorites: vi.fn(async () => []),
  addFavorite: vi.fn(async () => undefined),
  removeFavorite: vi.fn(async () => undefined),
  getFollows: vi.fn(async () => ({ shops: [], newProducts: [] })),
  followShop: vi.fn(async () => undefined),
  unfollowShop: vi.fn(async () => undefined),
}));

const searchProductsMock = vi.mocked(searchProducts);
const getImageSearchMock = vi.mocked(getImageSearch);
const sendSearchFeedbackMock = vi.mocked(sendSearchFeedback);

const found: SearchItem = {
  id: 'p1',
  slug: 'pled',
  title: 'Плед крупной вязки',
  shopId: 's1',
  shopSlug: 'anna',
  shopName: 'Мастерская Анны',
  priceFromMinor: 450_000,
  imageUrls: [],
  publishedAt: '2026-01-01T00:00:00.000Z',
  score: 0.91,
};

function response(overrides: Partial<SearchResponse> = {}): SearchResponse {
  return {
    items: [],
    degraded: false,
    meta: { raw: '', normalized: '', intent: 'PRODUCT', confidence: 0, chips: [] },
    sections: { brands: [], collections: [], materials: [] },
    queryId: null,
    ...overrides,
  };
}

function renderAt(path: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <SearchPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  searchProductsMock.mockResolvedValue(response());
  sendSearchFeedbackMock.mockResolvedValue({ id: 'feedback-1' });
});

describe('SearchPage', () => {
  it('показывает результаты, заголовок с запросом и плашку degraded', async () => {
    searchProductsMock.mockResolvedValue(response({ items: [found], degraded: true }));

    renderAt('/search?q=плед');

    expect(await screen.findByText('Плед крупной вязки')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Результаты: «плед»');
    expect(screen.getByRole('status')).toHaveTextContent('AI-поиск недоступен');
    expect(searchProductsMock).toHaveBeenCalledWith(expect.objectContaining({ q: 'плед' }));
    expect(screen.getByRole('link', { name: /Плед крупной вязки/ })).toHaveAttribute(
      'href',
      '/p/pled-p1',
    );
  });

  it('показывает чипы AI и передаёт skip из адреса', async () => {
    searchProductsMock.mockResolvedValue(
      response({
        items: [found],
        meta: {
          raw: 'синяя керамическая ваза до 100',
          normalized: 'синяя керамика ваза до 100',
          intent: 'PRODUCT',
          confidence: 0.94,
          chips: [
            {
              kind: 'PRICE',
              code: 'price',
              name: 'Цена',
              values: [{ slug: 'max', value: 'до 100 ₽' }],
              confidence: 0.9,
            },
            {
              kind: 'ATTRIBUTE',
              code: 'color',
              name: 'Цвет',
              values: [{ slug: 'sinij', value: 'Синий' }],
              confidence: 0.95,
            },
          ],
        },
      }),
    );

    renderAt('/search?q=ваза&skip=price');

    expect(await screen.findByText('AI понял так:')).toBeInTheDocument();
    expect(screen.getByText('Цвет: Синий')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Убрать фильтр Цвет: Синий' })).toBeInTheDocument();
    expect(searchProductsMock).toHaveBeenCalledWith(
      expect.objectContaining({ q: 'ваза', skip: ['price'] }),
    );
  });

  it('показывает секции «Бренды» и «Подборки и материалы»', async () => {
    searchProductsMock.mockResolvedValue(
      response({
        items: [found],
        sections: {
          brands: [
            { slug: 'anna', name: 'Мастерская Анны', city: 'Пермь', verified: true, isNew: false },
          ],
          collections: [{ slug: 'keramika-sezona', title: 'Керамика сезона', coverUrl: null }],
          materials: [{ code: 'material', slug: 'keramika', value: 'Керамика', productCount: 3 }],
        },
      }),
    );

    renderAt('/search?q=керамика');

    expect(await screen.findByRole('heading', { name: 'Бренды' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Мастерская Анны · проверен' })).toHaveAttribute(
      'href',
      '/b/anna',
    );
    expect(screen.getByRole('heading', { name: 'Подборки и материалы' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Керамика сезона' })).toHaveAttribute(
      'href',
      '/selects/keramika-sezona',
    );
    expect(screen.getByRole('link', { name: /Керамика · 3/ })).toHaveAttribute(
      'href',
      '/search?q=%D0%9A%D0%B5%D1%80%D0%B0%D0%BC%D0%B8%D0%BA%D0%B0',
    );
  });

  it('пустая выдача сообщает, что ничего не нашлось', async () => {
    renderAt('/search?q=абракадабра');

    expect(await screen.findByText(/ничего не нашлось/)).toBeInTheDocument();
  });

  it('без q показывает подсказку и не обращается к поиску', () => {
    renderAt('/search');

    expect(screen.getByRole('heading', { level: 1, name: 'Поиск по витрине' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Все категории →' })).toHaveAttribute(
      'href',
      '/categories',
    );
    expect(searchProductsMock).not.toHaveBeenCalled();
  });

  it('без q предлагает поиск по фото (этап 5.2)', () => {
    renderAt('/search');

    expect(screen.getByRole('heading', { name: 'Поиск по фото' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Выбрать фото' })).toBeInTheDocument();
    expect(screen.getByLabelText('Фото для поиска')).toHaveAttribute('type', 'file');
  });

  it('обратная связь по выдаче: «полезно» и «не то» с причиной (этап 5.3)', async () => {
    searchProductsMock.mockResolvedValue(response({ items: [found], queryId: 'query-1' }));

    renderAt('/search?q=плед');

    expect(await screen.findByRole('heading', { name: 'Выдача полезной?' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Полезно' }));
    await waitFor(() =>
      expect(sendSearchFeedbackMock).toHaveBeenCalledWith({
        query: 'плед',
        verdict: 'USEFUL',
        queryId: 'query-1',
      }),
    );
    expect(await screen.findByText(/Спасибо! Оценка выдачи/)).toBeInTheDocument();
  });

  it('«Не то» спрашивает причину и отправляет её', async () => {
    searchProductsMock.mockResolvedValue(response({ items: [found], queryId: 'query-2' }));

    renderAt('/search?q=плед');

    fireEvent.click(await screen.findByRole('button', { name: 'Не то' }));
    fireEvent.change(screen.getByPlaceholderText(/Что не так/), {
      target: { value: 'не тот цвет' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Отправить' }));

    await waitFor(() =>
      expect(sendSearchFeedbackMock).toHaveBeenCalledWith({
        query: 'плед',
        verdict: 'NOT_RELEVANT',
        queryId: 'query-2',
        reason: 'не тот цвет',
      }),
    );
  });

  it('визуальная выдача показывает признаки «предположительно» и товары', async () => {
    const visual: VisualSearchResponse = {
      refId: 'ref-1',
      status: 'READY',
      features: [
        { code: 'color', name: 'Цвет', value: 'Синий', slug: 'sinij', confidence: 0.55 },
        { code: 'shape', name: 'Форма кадра', value: 'Вертикальный', slug: 'vertikalnyj', confidence: 0.55 },
      ],
      items: [found],
      degraded: true,
      expiresAt: '2026-02-01T00:00:00.000Z',
    };
    getImageSearchMock.mockResolvedValue(visual);

    renderAt('/search?image=ref-1');

    expect(await screen.findByText('Плед крупной вязки')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Поиск по фото' })).toBeInTheDocument();
    expect(screen.getByText('AI предположил:')).toBeInTheDocument();
    expect(screen.getByText(/Цвет: Синий/)).toBeInTheDocument();
    expect(screen.getAllByText('· предположительно')).toHaveLength(2);
    expect(screen.getByRole('status')).toHaveTextContent('AI-поиск недоступен');
    expect(screen.getByRole('button', { name: 'Удалить фото' })).toBeInTheDocument();
    expect(getImageSearchMock).toHaveBeenCalledWith('ref-1');
    expect(searchProductsMock).not.toHaveBeenCalled();
  });
});
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getMe } from '../../api/auth';
import { ProductGrid, type ProductGridItem } from './ProductGrid';

vi.mock('../../api/auth', () => ({
  getMe: vi.fn(),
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

const getMeMock = vi.mocked(getMe);

const DAY_MS = 24 * 60 * 60 * 1000;

function item(overrides: Partial<ProductGridItem> = {}): ProductGridItem {
  return {
    id: 'p1',
    shopSlug: 'shum-i-bukvy',
    slug: 'hudi-tishe',
    title: 'Худи «Тише»',
    shopName: 'Шум и буквы',
    priceFromMinor: 690_000,
    imageUrls: ['/cover.jpg', '/second.jpg'],
    publishedAt: new Date(Date.now() - 2 * DAY_MS).toISOString(),
    leadTimeDays: null,
    tags: [],
    category: { slug: 'futbolki-i-hudi', name: 'Футболки и худи' },
    ...overrides,
  };
}

function renderGrid(items: readonly ProductGridItem[]) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <ProductGrid items={items} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  getMeMock.mockResolvedValue(null);
});

describe('ProductGrid', () => {
  it('показывает бейджи, мастерскую, «под заказ», второе фото и кнопку корзины', () => {
    const { container } = renderGrid([
      item({
        tags: ['лимит', 'кастом'],
        availabilityMode: 'MADE_TO_ORDER',
        productionDaysMin: 5,
        productionDaysMax: 7,
      }),
    ]);

    expect(screen.getByText('NEW')).toBeInTheDocument();
    expect(screen.getByText('лимит')).toBeInTheDocument();
    expect(screen.getByText('кастом')).toBeInTheDocument();
    expect(screen.getByText('Шум и буквы')).toBeInTheDocument();
    expect(screen.getByText('под заказ 5–7 дн.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'В корзину' })).toBeInTheDocument();
    expect(container.querySelectorAll('img')).toHaveLength(2);
  });

  it('старый товар без тегов не получает бейджей', () => {
    renderGrid([
      item({ publishedAt: new Date(Date.now() - 40 * DAY_MS).toISOString(), tags: [] }),
    ]);

    expect(screen.queryByText('NEW')).not.toBeInTheDocument();
    expect(screen.queryByText('лимит')).not.toBeInTheDocument();
    expect(screen.queryByText('кастом')).not.toBeInTheDocument();
  });

  it('без фото показывает заглушку', () => {
    renderGrid([item({ imageUrls: [] })]);

    expect(screen.getByText('без фото')).toBeInTheDocument();
  });

  it('ведёт на страницу товара своей мастерской', () => {
    renderGrid([item()]);

    expect(screen.getByRole('link', { name: /Худи «Тише»/ })).toHaveAttribute(
      'href',
      '/p/hudi-tishe-p1',
    );
  });

  it('показывает метку «Выбор редакции» (CAT-08, этап 4.5)', () => {
    renderGrid([
      item({
        publishedAt: new Date(Date.now() - 40 * DAY_MS).toISOString(),
        editorialLabel: {
          collectionSlug: 'limit',
          collectionTitle: 'Лимит',
          expiresAt: new Date(Date.now() + DAY_MS).toISOString(),
        },
      }),
    ]);

    expect(screen.getByText('Выбор редакции')).toBeInTheDocument();
  });
});

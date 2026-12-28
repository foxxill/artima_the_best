import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/client';
import { getCollection } from '../../api/collections';
import type { CollectionDetail } from '../../api/types';
import { CollectionPage } from './CollectionPage';

vi.mock('../../api/collections', () => ({ getCollection: vi.fn() }));

const getMock = vi.mocked(getCollection);

const detail: CollectionDetail = {
  slug: 'limit',
  title: 'Лимит',
  description: 'Лимитированные серии и ручная работа',
  isSponsored: true,
  position: 0,
  publishedAt: '2026-01-01T00:00:00.000Z',
  curatorName: 'Анна, редактор',
  coverUrl: null,
  itemCount: 2,
  items: [
    {
      id: 'p1',
      shopId: 's1',
      shopSlug: 'anna',
      shopName: 'Бренд Анны',
      slug: 'pled',
      title: 'Плед крупной вязки',
      priceFromMinor: 450_000,
      imageUrls: ['/pled.jpg'],
      publishedAt: '2026-01-01T00:00:00.000Z',
      leadTimeDays: null,
      tags: [],
      category: { slug: 'dom', name: 'Дом и объекты' },
    },
    {
      id: 'p2',
      shopId: 's1',
      shopSlug: 'anna',
      shopName: 'Бренд Анны',
      slug: 'svecha',
      title: 'Свеча восковая',
      priceFromMinor: 120_000,
      imageUrls: ['/svecha.jpg'],
      publishedAt: '2026-01-01T00:00:00.000Z',
      leadTimeDays: 3,
      tags: ['лимит'],
      category: { slug: 'dom', name: 'Дом и объекты' },
    },
  ],
};

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/selects/limit']}>
        <Routes>
          <Route path="/selects/:slug" element={<CollectionPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  getMock.mockResolvedValue(detail);
});

describe('CollectionPage', () => {
  it('показывает описание редакции, партнёрскую метку и товары подборки', async () => {
    renderPage();

    expect(await screen.findByRole('heading', { name: 'Лимит' })).toBeInTheDocument();
    expect(screen.getByText('Партнёрский материал')).toBeInTheDocument();
    expect(screen.getByText('Лимитированные серии и ручная работа')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Плед крупной вязки/ })).toHaveAttribute(
      'href',
      '/p/pled-p1',
    );
    expect(screen.getByRole('link', { name: /Свеча восковая/ })).toHaveAttribute(
      'href',
      '/p/svecha-p2',
    );
  });

  it('черновик и неизвестный адрес дают «Подборка не найдена»', async () => {
    getMock.mockRejectedValue(new ApiError(404, 'COLLECTION_NOT_FOUND', 'Подборка не найдена'));
    renderPage();

    expect(await screen.findByText('Подборка не найдена.')).toBeInTheDocument();
  });

  it('показывает куратора, дату и связанные бренды (PUB-16)', async () => {
    renderPage();

    expect(await screen.findByText(/Куратор: Анна, редактор/)).toBeInTheDocument();
    expect(screen.getByText(/01\.01\.2026/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Бренд Анны' })).toHaveAttribute(
      'href',
      '/b/anna',
    );
  });
});
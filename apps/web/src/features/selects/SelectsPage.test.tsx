import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { listCollections } from '../../api/collections';
import type { CollectionSummary } from '../../api/types';
import { SelectsPage } from './SelectsPage';

vi.mock('../../api/collections', () => ({ listCollections: vi.fn() }));
vi.mock('../catalog/queries', () => ({
  useCategories: () => ({
    data: [{ slug: 'dom', name: 'Дом и интерьер', children: [] }],
  }),
}));

const listMock = vi.mocked(listCollections);

const summary: CollectionSummary = {
  slug: 'limit',
  title: 'Лимит',
  description: 'Лимитированные серии и ручная работа',
  isSponsored: true,
  position: 0,
  publishedAt: '2026-01-01T00:00:00.000Z',
  curatorName: null,
  coverUrl: null,
  itemCount: 12,
};

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <SelectsPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  listMock.mockResolvedValue([summary]);
});

describe('SelectsPage', () => {
  it('показывает подборки со ссылками, числом товаров и партнёрской меткой', async () => {
    renderPage();

    expect(await screen.findByRole('heading', { name: 'Лимит' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Лимит/ })).toHaveAttribute('href', '/selects/limit');
    expect(screen.getByText('Партнёрский материал')).toBeInTheDocument();
    expect(screen.getByText('Товаров: 12')).toBeInTheDocument();
  });

  it('пустое состояние, когда подборок нет', async () => {
    listMock.mockResolvedValue([]);
    renderPage();

    expect(await screen.findByText('Подборок пока нет.')).toBeInTheDocument();
  });

  it('фильтр по категории уходит в запрос (PUB-15)', async () => {
    renderPage();
    await screen.findByRole('heading', { name: 'Лимит' });

    fireEvent.click(screen.getByRole('button', { name: 'Дом и интерьер' }));

    await waitFor(() => expect(listMock).toHaveBeenCalledWith('dom'));
  });
});
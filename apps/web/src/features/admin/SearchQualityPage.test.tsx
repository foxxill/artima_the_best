import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createSearchQualitySnapshot,
  getSearchQuality,
  listGoldenQueries,
  listSearchSynonyms,
  putGoldenQueries,
  putSearchSynonyms,
} from '../../api/search-quality';
import type { SearchQualityView } from '../../api/search-types';
import { useSearchProducts } from '../search/queries';
import { SearchQualityPage } from './SearchQualityPage';

vi.mock('../../api/search-quality', () => ({
  getSearchQuality: vi.fn(),
  createSearchQualitySnapshot: vi.fn(),
  listGoldenQueries: vi.fn(),
  putGoldenQueries: vi.fn(),
  listSearchSynonyms: vi.fn(),
  putSearchSynonyms: vi.fn(),
}));
vi.mock('../search/queries', () => ({ useSearchProducts: vi.fn() }));

const qualityMock = vi.mocked(getSearchQuality);
const snapshotMock = vi.mocked(createSearchQualitySnapshot);
const goldenMock = vi.mocked(listGoldenQueries);
const putGoldenMock = vi.mocked(putGoldenQueries);
const synonymsMock = vi.mocked(listSearchSynonyms);
const putSynonymsMock = vi.mocked(putSearchSynonyms);
const searchMock = vi.mocked(useSearchProducts);

const view: SearchQualityView = {
  period: { from: '2026-11-29T00:00:00.000Z', to: '2026-12-29T00:00:00.000Z', days: 30 },
  metrics: {
    queries: 40,
    zeroResultQueries: 2,
    zeroResultRate: 0.05,
    feedbackTotal: 10,
    feedbackUseful: 8,
    feedbackNotRelevant: 2,
    notRelevantRate: 0.2,
    impressions: 120,
    newBrandShare: 0.25,
    concentration: 0.4,
    brands: [{ shopId: 'shop-1', impressions: 30, share: 0.25, isNewBrand: true }],
    topQueries: [{ query: 'керамика', count: 12, zeroResult: 1 }],
    topReasons: [{ reason: 'не тот цвет', count: 2 }],
  },
  snapshot: {
    id: 'snap-1',
    periodStart: '2026-11-29T00:00:00.000Z',
    periodEnd: '2026-12-29T00:00:00.000Z',
    queries: 40,
    zeroResultQueries: 2,
    zeroResultRate: 0.05,
    feedbackTotal: 10,
    feedbackNotRelevant: 2,
    notRelevantRate: 0.2,
    impressions: 120,
    newBrandShare: 0.25,
    concentration: 0.4,
    ndcg: 0.82,
    brands: [],
    topQueries: [],
    createdAt: '2026-12-29T00:00:00.000Z',
  },
  goldenSet: { total: 3, active: 2, threshold: 0.7, lastNdcg: 0.82 },
};

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <SearchQualityPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  qualityMock.mockResolvedValue(view);
  snapshotMock.mockResolvedValue(view.snapshot!);
  goldenMock.mockResolvedValue([
    {
      id: 'g1',
      query: 'керамика',
      expectedIds: ['p1'],
      note: null,
      isActive: true,
      updatedAt: '2026-12-29T00:00:00.000Z',
    },
  ]);
  putGoldenMock.mockResolvedValue([]);
  synonymsMock.mockResolvedValue([
    { term: 'кружка', canonical: 'чашка', kind: 'SYNONYM', isActive: true },
  ]);
  putSynonymsMock.mockResolvedValue([]);
  searchMock.mockReturnValue({
    isPending: false,
    error: null,
    data: {
      items: [
        {
          id: 'p1',
          slug: 'vaza',
          title: 'Ваза синяя',
          shopId: 'shop-1',
          shopSlug: 'anna',
          shopName: 'Мастерская Анны',
          priceFromMinor: 450_000,
          imageUrls: [],
          publishedAt: null,
          score: 0.9,
        },
      ],
      degraded: true,
      meta: { raw: '', normalized: '', intent: 'PRODUCT', confidence: 0, chips: [] },
      sections: { brands: [], collections: [], materials: [] },
      queryId: null,
    },
  } as unknown as ReturnType<typeof useSearchProducts>);
});

describe('SearchQualityPage', () => {
  it('показывает метрики периода, топ-запросы, бренды и причины «не то»', async () => {
    renderPage();

    expect(await screen.findByText('Качество поиска ARTIMA AI')).toBeInTheDocument();
    expect(screen.getByText('40')).toBeInTheDocument();
    expect(screen.getByText('5.0 % · 2')).toBeInTheDocument();
    expect(screen.getByText('20.0 % · 2 из 10')).toBeInTheDocument();
    expect(screen.getByText('25.0 %')).toBeInTheDocument();
    expect(screen.getAllByText('керамика').length).toBeGreaterThan(0);
    expect(screen.getByText('не тот цвет · 2')).toBeInTheDocument();
    expect(screen.getByText('новый')).toBeInTheDocument();
    expect(screen.getByText(/NDCG 0.820/)).toBeInTheDocument();
  });

  it('фиксирует срез качества и меняет период', async () => {
    renderPage();

    fireEvent.click(await screen.findByRole('button', { name: 'Зафиксировать срез' }));
    await waitFor(() => expect(snapshotMock).toHaveBeenCalledWith(30));

    fireEvent.click(screen.getByRole('button', { name: '7 дней' }));
    await waitFor(() => expect(qualityMock).toHaveBeenCalledWith(7));
  });

  it('добавляет запрос в golden set с размеченным товаром', async () => {
    renderPage();

    fireEvent.change(await screen.findByLabelText('Запрос golden set'), {
      target: { value: 'ваза' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Найти товары' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Добавить' }));
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить запрос' }));

    await waitFor(() =>
      expect(putGoldenMock).toHaveBeenCalledWith([{ query: 'ваза', expectedIds: ['p1'] }]),
    );
  });

  it('сохраняет синоним в словарь', async () => {
    renderPage();

    fireEvent.change(await screen.findByLabelText('Термин'), { target: { value: 'Кружка' } });
    fireEvent.change(screen.getByLabelText('Каноническое значение'), {
      target: { value: 'чашка' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить синоним' }));

    await waitFor(() =>
      expect(putSynonymsMock).toHaveBeenCalledWith([{ term: 'Кружка', canonical: 'чашка' }]),
    );
    expect(screen.getByText('кружка → чашка')).toBeInTheDocument();
  });
});

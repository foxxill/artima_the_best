import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { listBrandDirectory } from '../../api/brands';
import {
  createSelection,
  listAdminCollections,
  listAdminSelections,
  revokeSelection,
} from '../../api/collections';
import type { AdminSelection } from '../../api/types';
import { useSearchProducts } from '../search/queries';
import { SelectionsPage } from './SelectionsPage';

vi.mock('../../api/collections', () => ({
  listAdminSelections: vi.fn(),
  listAdminCollections: vi.fn(),
  createSelection: vi.fn(),
  revokeSelection: vi.fn(),
}));
vi.mock('../../api/brands', () => ({ listBrandDirectory: vi.fn() }));
vi.mock('../search/queries', () => ({ useSearchProducts: vi.fn() }));

const listMock = vi.mocked(listAdminSelections);
const collectionsMock = vi.mocked(listAdminCollections);
const createMock = vi.mocked(createSelection);
const revokeMock = vi.mocked(revokeSelection);
const brandsMock = vi.mocked(listBrandDirectory);
const searchMock = vi.mocked(useSearchProducts);

const active: AdminSelection = {
  id: 'sel-1',
  targetType: 'PRODUCT',
  targetId: 'p1',
  targetTitle: 'Плед крупной вязки',
  collection: { id: 'col-1', slug: 'limit', title: 'Лимит' },
  status: 'ACTIVE',
  expiresAt: '2026-03-01T00:00:00.000Z',
  createdByUserId: 'editor-1',
  revokedAt: null,
  createdAt: '2026-01-01T00:00:00.000Z',
};

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <SelectionsPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  listMock.mockResolvedValue([active]);
  collectionsMock.mockResolvedValue([]);
  brandsMock.mockResolvedValue({
    items: [],
    total: 0,
    facets: { cities: [], categories: [] },
  });
  createMock.mockResolvedValue(active);
  revokeMock.mockResolvedValue({ ...active, status: 'REVOKED', revokedAt: '2026-01-02T00:00:00.000Z' });
  searchMock.mockReturnValue({
    isPending: false,
    error: null,
    data: {
      items: [{ id: 'p1', title: 'Плед крупной вязки', shopName: 'Бренд Анны', priceFromMinor: 450_000 }],
      degraded: false,
    },
  } as unknown as ReturnType<typeof useSearchProducts>);
});

describe('SelectionsPage (ADM-26, CAT-08)', () => {
  it('показывает активные метки со сроком и подборкой', async () => {
    renderPage();

    expect(await screen.findByText('Плед крупной вязки')).toBeInTheDocument();
    expect(screen.getByText('Активна')).toBeInTheDocument();
    expect(screen.getByText(/подборка «Лимит»/)).toBeInTheDocument();
  });

  it('ставит метку на выбранный товар', async () => {
    renderPage();
    await screen.findByText('Плед крупной вязки');

    fireEvent.change(screen.getByLabelText('Поиск товара для метки'), {
      target: { value: 'плед' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Найти' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Выбрать' }));
    fireEvent.click(screen.getByRole('button', { name: 'Поставить метку' }));

    await waitFor(() =>
      expect(createMock).toHaveBeenCalledWith({ targetType: 'PRODUCT', targetId: 'p1' }),
    );
  });

  it('снимает метку', async () => {
    renderPage();
    await screen.findByText('Плед крупной вязки');

    fireEvent.click(screen.getByRole('button', { name: 'Снять метку' }));

    await waitFor(() => expect(revokeMock).toHaveBeenCalledWith('sel-1'));
  });
});

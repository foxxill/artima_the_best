import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { listSellerProducts, submitProduct } from '../../api/seller';
import type { SellerProduct } from '../../api/types';
import { SellerChangesPage } from './SellerChangesPage';

vi.mock('../../api/seller', () => ({
  listSellerProducts: vi.fn(),
  submitProduct: vi.fn(),
  publishProduct: vi.fn(),
  unpublishProduct: vi.fn(),
  archiveProduct: vi.fn(),
  restoreProduct: vi.fn(),
  setProductVisibility: vi.fn(),
  adjustStock: vi.fn(),
  bulkUpdateProducts: vi.fn(),
  duplicateProduct: vi.fn(),
  scheduleProductPublish: vi.fn(),
  cancelProductSchedule: vi.fn(),
  updateProduct: vi.fn(),
  createProduct: vi.fn(),
}));

const listMock = vi.mocked(listSellerProducts);
const submitMock = vi.mocked(submitProduct);

const product: SellerProduct = {
  id: 'p1',
  shopId: 's1',
  categoryId: 'c1',
  slug: 'pled',
  title: 'Плед из мериноса',
  description: 'Коротко',
  materials: ['шерсть'],
  tags: [],
  attributes: {},
  imageUrls: [],
  imageMediaIds: [],
  status: 'DRAFT',
  isHidden: false,
  moderationHiddenAt: null,
  moderationNote: null,
  publishedAt: null,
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
  reviewState: 'CHANGES_REQUESTED',
  qualityScore: 60,
  qualityIssues: [
    { code: 'PHOTOS_MIN', severity: 'BLOCKING', field: 'images', message: 'Нужно не меньше 3 фотографий' },
  ],
  moderationFieldReasons: { description: ['MISLEADING'] },
};

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <SellerChangesPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('SellerChangesPage', () => {
  beforeEach(() => {
    listMock.mockReset();
    submitMock.mockReset();
  });

  it('показывает товары на исправлении с причинами по полям', async () => {
    listMock.mockResolvedValue([product]);
    renderPage();

    expect(await screen.findByText('Плед из мериноса')).toBeInTheDocument();
    expect(screen.getByText(/MISLEADING/)).toBeInTheDocument();
    expect(screen.getByText(/Нужно не меньше 3 фотографий/)).toBeInTheDocument();
  });

  it('повторная подача отправляет товар на проверку', async () => {
    listMock.mockResolvedValue([product]);
    submitMock.mockResolvedValue({ reviewState: 'PENDING', qualityScore: 60, issues: [] });
    renderPage();

    fireEvent.click(await screen.findByRole('button', { name: 'Отправить на проверку' }));
    await waitFor(() => expect(submitMock).toHaveBeenCalledWith('p1'));
  });

  it('без товаров на исправлении показывает пустое состояние', async () => {
    listMock.mockResolvedValue([{ ...product, reviewState: 'AUTO_REVIEW' }]);
    renderPage();

    expect(await screen.findByText(/Товаров, требующих исправлений, нет/)).toBeInTheDocument();
  });
});

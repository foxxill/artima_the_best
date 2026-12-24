import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/client';
import { listMyReviews } from '../../api/reviews';
import type { OwnReviewListItem } from '../../api/types';
import { AccountReviewsPage } from './AccountReviewsPage';

vi.mock('../../api/reviews', () => ({ listMyReviews: vi.fn() }));

const listMyReviewsMock = vi.mocked(listMyReviews);

const review: OwnReviewListItem = {
  id: 'r1',
  productId: 'p1',
  productTitle: 'Ваза',
  productSlug: 'vaza',
  shopId: 's1',
  shopName: 'Керамика у моря',
  shopSlug: 'keramika-u-morya',
  rating: 4,
  text: 'Хорошая ваза',
  status: 'VISIBLE',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-02T00:00:00.000Z',
};

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/account/reviews']}>
        <AccountReviewsPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  listMyReviewsMock.mockResolvedValue([]);
});

describe('AccountReviewsPage', () => {
  it('показывает отзыв со ссылкой на товар, оценкой и брендом', async () => {
    listMyReviewsMock.mockResolvedValue([review]);
    renderPage();

    expect(await screen.findByRole('heading', { name: 'Мои отзывы' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ваза' })).toHaveAttribute(
      'href',
      '/shops/keramika-u-morya/products/vaza',
    );
    expect(screen.getByLabelText('Оценка 4 из 5')).toBeInTheDocument();
    expect(screen.getByText('Керамика у моря')).toBeInTheDocument();
    expect(screen.getByText('Хорошая ваза')).toBeInTheDocument();
  });

  it('скрытый товар и скрытый отзыв помечаются, ссылки на карточку нет', async () => {
    listMyReviewsMock.mockResolvedValue([
      {
        ...review,
        productTitle: null,
        productSlug: null,
        shopName: null,
        shopSlug: null,
        status: 'HIDDEN',
      },
    ]);
    renderPage();

    expect(await screen.findByText('Товар скрыт или удалён')).toBeInTheDocument();
    expect(screen.getByText('Скрыт модератором')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Ваза' })).not.toBeInTheDocument();
  });

  it('без отзывов показывает пустое состояние', async () => {
    renderPage();

    expect(await screen.findByText(/Вы ещё не писали отзывы/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Перейти в каталог →' })).toHaveAttribute(
      'href',
      '/catalog',
    );
  });

  it('показывает ошибку загрузки', async () => {
    listMyReviewsMock.mockRejectedValue(new ApiError(401, 'UNAUTHENTICATED', 'Требуется вход'));
    renderPage();

    expect(await screen.findByRole('alert')).toHaveTextContent('Требуется вход');
  });
});

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { listSellerReviews, replyToReview } from '../../api/reviews';
import type { SellerReview } from '../../api/types';
import { SellerReviewsPage } from './SellerReviewsPage';

vi.mock('../../app/session', () => ({
  useSession: () => ({ data: { userId: 'owner-1' } }),
}));

vi.mock('../../api/reviews', () => ({
  listReviews: vi.fn(),
  listSellerReviews: vi.fn(),
  replyToReview: vi.fn(),
  getReviewEligibility: vi.fn(),
  upsertReview: vi.fn(),
  hideReview: vi.fn(),
  restoreReview: vi.fn(),
}));

const listMock = vi.mocked(listSellerReviews);
const replyMock = vi.mocked(replyToReview);

const createdAt = '2026-01-01T00:00:00.000Z';

function sellerReview(overrides: Partial<SellerReview> = {}): SellerReview {
  return {
    id: 'r1',
    productId: 'p1',
    productTitle: 'Свеча',
    rating: 5,
    text: 'Очень доволен',
    status: 'VISIBLE',
    authorName: 'A.',
    createdAt,
    updatedAt: createdAt,
    reply: null,
    ...overrides,
  };
}

function renderPage() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <SellerReviewsPage />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  listMock.mockResolvedValue({
    items: [
      sellerReview(),
      sellerReview({ id: 'r2', status: 'HIDDEN', authorName: 'Б.', text: 'Не подошло' }),
    ],
    nextCursor: null,
  });
  replyMock.mockResolvedValue({ text: 'Спасибо!', createdAt, updatedAt: createdAt });
});

describe('SellerReviewsPage', () => {
  it('показывает отзывы бренда со статусами и фильтрует скрытые', async () => {
    renderPage();

    expect(await screen.findByText('Очень доволен')).toBeInTheDocument();
    expect(screen.getByText('Не подошло')).toBeInTheDocument();
    expect(screen.getByText('скрыт модератором')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Скрытые' }));

    expect(screen.queryByText('Очень доволен')).not.toBeInTheDocument();
    expect(screen.getByText('Не подошло')).toBeInTheDocument();
  });

  it('публикует ответ на отзыв', async () => {
    renderPage();

    fireEvent.click(await screen.findAllByRole('button', { name: 'Ответить' }).then((b) => b[0] as HTMLElement));
    fireEvent.change(screen.getByLabelText('Ответ бренда'), {
      target: { value: '  Спасибо за отзыв!  ' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Опубликовать ответ' }));

    await waitFor(() =>
      expect(replyMock).toHaveBeenCalledWith('r1', { text: 'Спасибо за отзыв!' }),
    );
  });

  it('изменяет уже опубликованный ответ', async () => {
    listMock.mockResolvedValue({
      items: [
        sellerReview({
          reply: { text: 'Спасибо!', createdAt, updatedAt: createdAt },
        }),
      ],
      nextCursor: null,
    });
    renderPage();

    fireEvent.click(await screen.findByRole('button', { name: 'Изменить ответ' }));
    expect(screen.getByLabelText('Ответ бренда')).toHaveValue('Спасибо!');
    fireEvent.change(screen.getByLabelText('Ответ бренда'), {
      target: { value: 'Спасибо, рады стараться!' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить ответ' }));

    await waitFor(() =>
      expect(replyMock).toHaveBeenCalledWith('r1', { text: 'Спасибо, рады стараться!' }),
    );
  });

  it('пустой список показывает подсказку', async () => {
    listMock.mockResolvedValue({ items: [], nextCursor: null });
    renderPage();

    expect(await screen.findByText(/Отзывов пока нет/)).toBeInTheDocument();
  });
});

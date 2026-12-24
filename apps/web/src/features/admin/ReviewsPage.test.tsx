import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { listAdminReviews, restoreReview } from '../../api/reviews';
import type { AdminReviewItem } from '../../api/types';
import { ReviewsPage } from './ReviewsPage';

vi.mock('../../api/reviews', () => ({
  listAdminReviews: vi.fn(),
  restoreReview: vi.fn(),
}));

const listMock = vi.mocked(listAdminReviews);
const restoreMock = vi.mocked(restoreReview);

const hiddenReview: AdminReviewItem = {
  id: 'r1',
  productId: 'p1',
  productTitle: 'Ваза',
  shopId: 's1',
  shopName: 'Мастерская Анны',
  authorName: 'A.',
  rating: 3,
  text: 'Не понравилось',
  status: 'HIDDEN',
  createdAt: '2026-01-01T10:00:00.000Z',
  updatedAt: '2026-01-02T10:00:00.000Z',
  lastEvent: {
    action: 'HIDE',
    internalReason: 'не по теме товара',
    publicMessage: null,
    actorUserId: 'mod-1',
    createdAt: '2026-01-02T10:00:00.000Z',
  },
};

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <ReviewsPage />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  listMock.mockResolvedValue({ items: [hiddenReview], nextCursor: null });
  restoreMock.mockResolvedValue({ ...hiddenReview, status: 'VISIBLE' });
});

describe('ReviewsPage', () => {
  it('по умолчанию показывает скрытые отзывы с товаром, брендом и причиной', async () => {
    renderPage();

    expect(await screen.findByText('A.')).toBeInTheDocument();
    expect(screen.getByText(/Ваза/)).toBeInTheDocument();
    expect(screen.getByText(/Мастерская Анны/)).toBeInTheDocument();
    expect(screen.getByText('Не понравилось')).toBeInTheDocument();
    expect(screen.getByText('Причина: не по теме товара')).toBeInTheDocument();
    expect(listMock).toHaveBeenCalledWith({ status: 'HIDDEN', limit: 20 });
  });

  it('возврат требует причину и отправляет её в API', async () => {
    renderPage();
    await screen.findByText('A.');

    fireEvent.click(screen.getByRole('button', { name: 'Вернуть' }));
    fireEvent.click(screen.getByRole('button', { name: 'Вернуть отзыв' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Укажите внутреннюю причину');
    expect(restoreMock).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText('Внутренняя причина'), {
      target: { value: '  ошибка модератора  ' },
    });
    fireEvent.change(screen.getByLabelText('Сообщение автору'), {
      target: { value: 'Извините за ошибку' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Вернуть отзыв' }));

    await waitFor(() =>
      expect(restoreMock).toHaveBeenCalledWith('r1', {
        internalReason: 'ошибка модератора',
        publicMessage: 'Извините за ошибку',
      }),
    );
  });

  it('переключение фильтра запрашивает видимые отзывы', async () => {
    renderPage();
    await screen.findByText('A.');

    fireEvent.click(screen.getByRole('button', { name: 'Видимые' }));

    await waitFor(() => expect(listMock).toHaveBeenCalledWith({ status: 'VISIBLE', limit: 20 }));
  });

  it('у видимого отзыва нет кнопки возврата и показывается подпись скрытого товара', async () => {
    listMock.mockResolvedValue({
      items: [
        {
          ...hiddenReview,
          status: 'VISIBLE',
          productTitle: null,
          shopName: null,
          lastEvent: {
            ...hiddenReview.lastEvent!,
            action: 'RESTORE',
            internalReason: 'проверено вручную',
          },
        },
      ],
      nextCursor: null,
    });
    renderPage();

    expect(await screen.findByText('виден')).toBeInTheDocument();
    expect(screen.getByText(/Товар скрыт или удалён/)).toBeInTheDocument();
    expect(screen.getByText(/Бренд не найден/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Вернуть' })).not.toBeInTheDocument();
  });
});

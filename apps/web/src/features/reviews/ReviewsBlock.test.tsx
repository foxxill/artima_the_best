import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getMe } from '../../api/auth';
import {
  getReviewEligibility,
  hideReview,
  listReviews,
  upsertReview,
} from '../../api/reviews';
import type { MeResponse, OwnReview, Review, ReviewEligibility, ReviewList } from '../../api/types';
import { ReviewsBlock } from './ReviewsBlock';

vi.mock('../../api/auth', () => ({
  getMe: vi.fn(),
  login: vi.fn(),
  register: vi.fn(),
  logout: vi.fn(),
}));

vi.mock('../../api/reviews', () => ({
  listReviews: vi.fn(),
  getReviewEligibility: vi.fn(),
  upsertReview: vi.fn(),
  hideReview: vi.fn(),
}));

const getMeMock = vi.mocked(getMe);
const listReviewsMock = vi.mocked(listReviews);
const getReviewEligibilityMock = vi.mocked(getReviewEligibility);
const upsertReviewMock = vi.mocked(upsertReview);
const hideReviewMock = vi.mocked(hideReview);

const buyer: MeResponse = {
  userId: 'u1',
  email: 'anna@example.com',
  roles: ['BUYER'],
  status: 'ACTIVE',
  mfa: { enabled: false, required: false, recoveryCodesLeft: 0, requiredAt: null },
};

const moderator: MeResponse = {
  userId: 'm1',
  email: 'mod@example.com',
  roles: ['MODERATOR'],
  status: 'ACTIVE',
  mfa: { enabled: false, required: false, recoveryCodesLeft: 0, requiredAt: null },
};

const createdAt = '2026-01-01T00:00:00.000Z';

function review(overrides: Partial<Review> = {}): Review {
  return {
    id: 'r1',
    authorName: 'A.',
    rating: 5,
    text: 'Отличная работа',
    sellerReply: null,
    createdAt,
    updatedAt: createdAt,
    ...overrides,
  };
}

function ownReview(overrides: Partial<OwnReview> = {}): OwnReview {
  return { ...review(), status: 'VISIBLE', ...overrides };
}

function emptyList(): ReviewList {
  return { items: [], count: 0, average: null };
}

function renderBlock() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <ReviewsBlock productId="p1" />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  getMeMock.mockResolvedValue(buyer);
  listReviewsMock.mockResolvedValue(emptyList());
  getReviewEligibilityMock.mockResolvedValue({ canReview: false, review: null });
  upsertReviewMock.mockResolvedValue(ownReview());
  hideReviewMock.mockResolvedValue(undefined);
});

async function guestEligibility(value: ReviewEligibility = { canReview: false, review: null }) {
  getMeMock.mockResolvedValue(null);
  getReviewEligibilityMock.mockResolvedValue(value);
}

describe('ReviewsBlock', () => {
  it('показывает среднюю оценку, отзывы и не даёт форму гостю', async () => {
    await guestEligibility();
    listReviewsMock.mockResolvedValue({
      items: [review(), review({ id: 'r2', authorName: 'B.', rating: 4, text: null })],
      count: 2,
      average: 4.5,
    });
    renderBlock();

    expect(await screen.findByText('4,5 из 5 · 2 отзыва')).toBeInTheDocument();
    expect(screen.getByText('A.')).toBeInTheDocument();
    expect(screen.getByText('Отличная работа')).toBeInTheDocument();
    expect(screen.getByLabelText('Оценка 5 из 5')).toBeInTheDocument();
    expect(screen.getByLabelText('Оценка 4 из 5')).toBeInTheDocument();
    expect(await screen.findByText('Отзыв можно оставить после получения заказа.')).toBeInTheDocument();
    expect(screen.queryByLabelText('Текст отзыва')).not.toBeInTheDocument();
  });

  it('без отзывов показывает пустое состояние', async () => {
    await guestEligibility();
    renderBlock();

    expect(await screen.findByText(/Отзывов пока нет/)).toBeInTheDocument();
    expect(screen.queryByText(/из 5 ·/)).not.toBeInTheDocument();
  });

  it('показывает ответ бренда у видимого отзыва', async () => {
    await guestEligibility();
    listReviewsMock.mockResolvedValue({
      items: [
        review({ sellerReply: { text: 'Спасибо за отзыв!', createdAt, updatedAt: createdAt } }),
      ],
      count: 1,
      average: 5,
    });
    renderBlock();

    expect(await screen.findByText('Ответ бренда')).toBeInTheDocument();
    expect(screen.getByText('Спасибо за отзыв!')).toBeInTheDocument();
  });

  it('без ответа бренда блок не показывается', async () => {
    await guestEligibility();
    listReviewsMock.mockResolvedValue({ items: [review()], count: 1, average: 5 });
    renderBlock();

    await screen.findByText('Отличная работа');
    expect(screen.queryByText('Ответ бренда')).not.toBeInTheDocument();
  });

  it('покупатель с полученным заказом отправляет отзыв и видит его в списке', async () => {
    getReviewEligibilityMock.mockResolvedValue({ canReview: true, review: null });
    listReviewsMock
      .mockResolvedValueOnce(emptyList())
      .mockResolvedValue({ items: [review({ rating: 4, text: 'Отличная вещь' })], count: 1, average: 4 });
    upsertReviewMock.mockResolvedValue(ownReview({ rating: 4, text: 'Отличная вещь' }));
    renderBlock();

    const rating = await screen.findByLabelText('Оценка');
    await userEvent.setup().selectOptions(rating, '4');
    await userEvent.setup().type(screen.getByLabelText('Текст отзыва'), 'Отличная вещь');
    await userEvent.setup().click(screen.getByRole('button', { name: 'Опубликовать отзыв' }));

    await waitFor(() =>
      expect(upsertReviewMock).toHaveBeenCalledWith('p1', {
        rating: 4,
        text: 'Отличная вещь',
      }),
    );
    expect(await screen.findByText('Отличная вещь', { selector: 'p' })).toBeInTheDocument();
    expect(await screen.findByText('4 из 5 · 1 отзыв')).toBeInTheDocument();
  });

  it('предзаполняет форму своим скрытым отзывом и предупреждает о статусе', async () => {
    getReviewEligibilityMock.mockResolvedValue({
      canReview: true,
      review: ownReview({ rating: 3, text: 'Старый отзыв', status: 'HIDDEN' }),
    });
    renderBlock();

    expect(await screen.findByLabelText('Текст отзыва')).toHaveValue('Старый отзыв');
    expect(screen.getByLabelText('Оценка')).toHaveValue('3');
    expect(
      screen.getByText('Отзыв скрыт модератором: правки не вернут его в витрину.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Сохранить отзыв' })).toBeInTheDocument();
  });

  it('показывает скрытие только модератору и передаёт обязательную причину', async () => {
    getMeMock.mockResolvedValue(moderator);
    listReviewsMock
      .mockResolvedValueOnce({ items: [review()], count: 1, average: 5 })
      .mockResolvedValue(emptyList());
    renderBlock();

    await userEvent.setup().click(await screen.findByRole('button', { name: 'Скрыть' }));
    await userEvent.setup().type(screen.getByLabelText('Причина скрытия'), 'спам');
    await userEvent.setup().click(screen.getByRole('button', { name: 'Подтвердить скрытие' }));

    await waitFor(() =>
      expect(hideReviewMock).toHaveBeenCalledWith('r1', { internalReason: 'спам' }),
    );
    expect(await screen.findByText(/Отзывов пока нет/)).toBeInTheDocument();
  });

  it('обычному покупателю кнопка скрытия не показывается', async () => {
    listReviewsMock.mockResolvedValue({ items: [review()], count: 1, average: 5 });
    renderBlock();

    expect(await screen.findByText('Отличная работа')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Скрыть' })).not.toBeInTheDocument();
  });
});

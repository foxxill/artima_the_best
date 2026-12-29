import { useState, type FormEvent } from 'react';
import type { OwnReview, Review } from '../../api/types';
import { useSession } from '../../app/session';
import { EmptyState, ErrorBox, PageLoading } from '../../ui/PageState';
import {
  useHideReview,
  useReviewEligibility,
  useReviews,
  useUpsertReview,
} from './queries';

interface ReviewsBlockProps {
  readonly productId: string;
}

/**
 * Отзывы товара (этап 9 «Демо v1»): средняя оценка и список видимых отзывов,
 * форма для покупателя с полученным заказом и скрытие для `ADMIN`/`MODERATOR`.
 */
export function ReviewsBlock({ productId }: ReviewsBlockProps) {
  const reviews = useReviews(productId);
  const eligibility = useReviewEligibility(productId);
  const session = useSession();
  const canModerate =
    session.data?.roles.some((role) => role === 'ADMIN' || role === 'MODERATOR') ?? false;
  const [moderating, setModerating] = useState<string | null>(null);

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <h2 className="font-display text-xl font-semibold tracking-tight">Отзывы</h2>
        {reviews.data && reviews.data.count > 0 ? (
          <p className="text-sm text-muted">
            {formatAverage(reviews.data.average)} из 5 · {reviews.data.count}{' '}
            {reviewsWord(reviews.data.count)}
          </p>
        ) : null}
      </div>

      {reviews.isPending ? <PageLoading /> : null}
      {reviews.error ? <ErrorBox error={reviews.error} /> : null}

      {reviews.data ? (
        reviews.data.items.length === 0 ? (
          <EmptyState>
            Отзывов пока нет. Оставьте первый — он появится после получения заказа.
          </EmptyState>
        ) : (
          <ul className="space-y-3">
            {reviews.data.items.map((review) => (
              <li key={review.id} className="rounded-card border border-line bg-paper p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-3">
                    <span className="font-medium">{review.authorName}</span>
                    <Stars rating={review.rating} />
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-xs text-muted">
                      {new Date(review.createdAt).toLocaleDateString('ru-RU')}
                    </span>
                    {canModerate ? (
                      <button
                        type="button"
                        onClick={() =>
                          setModerating(moderating === review.id ? null : review.id)
                        }
                        className="rounded-full border border-line px-3 py-1 text-xs hover:border-ink"
                      >
                        Скрыть
                      </button>
                    ) : null}
                  </div>
                </div>
                {review.text ? (
                  <p className="mt-2 whitespace-pre-line text-sm leading-6 text-ink">
                    {review.text}
                  </p>
                ) : null}
                {review.sellerReply ? (
                  <div className="mt-3 rounded-card border border-line bg-white/70 p-3">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">
                      Ответ бренда
                    </p>
                    <p className="mt-1 whitespace-pre-line text-sm leading-6 text-ink">
                      {review.sellerReply.text}
                    </p>
                    <p className="mt-1 text-[11px] text-muted">
                      {new Date(review.sellerReply.createdAt).toLocaleDateString('ru-RU')}
                    </p>
                  </div>
                ) : null}
                {canModerate && moderating === review.id ? (
                  <HideReviewForm review={review} onClose={() => setModerating(null)} />
                ) : null}
              </li>
            ))}
          </ul>
        )
      ) : null}

      {eligibility.error ? <ErrorBox error={eligibility.error} /> : null}
      {eligibility.data?.canReview ? (
        <ReviewForm productId={productId} review={eligibility.data.review} />
      ) : eligibility.data ? (
        <p className="text-xs text-muted">Отзыв можно оставить после получения заказа.</p>
      ) : null}
    </section>
  );
}

function ReviewForm({
  productId,
  review,
}: {
  readonly productId: string;
  readonly review: OwnReview | null;
}) {
  const upsert = useUpsertReview(productId);
  const [rating, setRating] = useState(review?.rating ?? 5);
  const [text, setText] = useState(review?.text ?? '');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      const value = text.trim();
      await upsert.mutateAsync({ rating, text: value.length > 0 ? value : null });
    } catch {
      // Ошибка мутации показывается через `upsert.error`.
    }
  }

  return (
    <form
      onSubmit={(event) => void submit(event)}
      className="space-y-3 rounded-card border border-line bg-paper p-4"
    >
      <h3 className="text-sm font-semibold uppercase tracking-wide text-muted">
        {review ? 'Ваш отзыв' : 'Оставить отзыв'}
      </h3>
      {review?.status === 'HIDDEN' ? (
        <p className="text-xs text-signal-strong">
          Отзыв скрыт модератором: правки не вернут его в витрину.
        </p>
      ) : null}
      <label className="flex items-center gap-3 text-sm">
        Оценка
        <select
          aria-label="Оценка"
          value={rating}
          onChange={(event) => setRating(Number(event.target.value))}
          className="rounded-card border border-line bg-white px-3 py-1.5 text-sm"
        >
          {[5, 4, 3, 2, 1].map((value) => (
            <option key={value} value={value}>
              {value}
            </option>
          ))}
        </select>
      </label>
      <label className="block space-y-1 text-sm">
        <span>Текст отзыва</span>
        <textarea
          aria-label="Текст отзыва"
          value={text}
          maxLength={2000}
          rows={4}
          onChange={(event) => setText(event.target.value)}
          className="w-full rounded-card border border-line bg-white px-3 py-2 text-sm"
        />
      </label>
      {upsert.error ? <ErrorBox error={upsert.error} /> : null}
      <button
        type="submit"
        disabled={upsert.isPending}
        className="rounded-card bg-ink px-4 py-2 text-sm font-medium text-paper hover:bg-ink/90 disabled:opacity-50"
      >
        {upsert.isPending ? 'Сохраняем…' : review ? 'Сохранить отзыв' : 'Опубликовать отзыв'}
      </button>
    </form>
  );
}

function HideReviewForm({
  review,
  onClose,
}: {
  readonly review: Review;
  readonly onClose: () => void;
}) {
  const hide = useHideReview();
  const [reason, setReason] = useState('');
  const [publicMessage, setPublicMessage] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      await hide.mutateAsync({
        reviewId: review.id,
        internalReason: reason.trim(),
        publicMessage: publicMessage.trim() || undefined,
      });
      onClose();
    } catch {
      // Ошибка мутации показывается через `hide.error`.
    }
  }

  return (
    <form
      onSubmit={(event) => void submit(event)}
      className="mt-3 space-y-2 rounded-card border border-line bg-white p-3"
    >
      <p className="text-xs font-semibold uppercase tracking-wide text-muted">
        Скрытие отзыва · {review.authorName}
      </p>
      <label className="block space-y-1 text-sm">
        <span>Причина скрытия</span>
        <input
          aria-label="Причина скрытия"
          value={reason}
          required
          maxLength={1000}
          onChange={(event) => setReason(event.target.value)}
          className="w-full rounded-card border border-line bg-white px-3 py-1.5 text-sm"
        />
      </label>
      <label className="block space-y-1 text-sm">
        <span>Сообщение автору (необязательно)</span>
        <input
          aria-label="Сообщение автору"
          value={publicMessage}
          maxLength={1000}
          onChange={(event) => setPublicMessage(event.target.value)}
          className="w-full rounded-card border border-line bg-white px-3 py-1.5 text-sm"
        />
      </label>
      {hide.error ? <ErrorBox error={hide.error} /> : null}
      <div className="flex flex-wrap gap-2">
        <button
          type="submit"
          disabled={hide.isPending}
          className="rounded-card bg-ink px-3 py-1.5 text-xs font-medium text-paper disabled:opacity-50"
        >
          {hide.isPending ? 'Скрываем…' : 'Подтвердить скрытие'}
        </button>
        <button
          type="button"
          onClick={onClose}
          className="rounded-card border border-line px-3 py-1.5 text-xs"
        >
          Отмена
        </button>
      </div>
    </form>
  );
}

function Stars({ rating }: { readonly rating: number }) {
  return (
    <span aria-label={`Оценка ${String(rating)} из 5`} className="text-sm text-signal-strong">
      <span aria-hidden="true">
        {'★'.repeat(rating)}
        {'☆'.repeat(Math.max(0, 5 - rating))}
      </span>
    </span>
  );
}

function formatAverage(average: number | null): string {
  if (average === null) {
    return '—';
  }
  return average.toLocaleString('ru-RU', { maximumFractionDigits: 1 });
}

function reviewsWord(count: number): string {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) {
    return 'отзыв';
  }
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) {
    return 'отзыва';
  }
  return 'отзывов';
}

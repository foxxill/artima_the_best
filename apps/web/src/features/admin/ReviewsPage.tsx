import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { listAdminReviews, restoreReview } from '../../api/reviews';
import type { AdminReviewEvent, AdminReviewItem, ReviewStatus } from '../../api/types';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { Chip } from '../../ui/Chip';
import { EmptyState, ErrorBox, PageLoading } from '../../ui/PageState';
import { useToast } from '../../ui/Toaster';
import { reviewEligibilityRoot, reviewsRoot } from '../reviews/queries';

const PAGE_SIZE = 20;

/**
 * Раздел «Отзывы» (этап 3 «Демо v2»): список скрытых (по умолчанию) или видимых
 * отзывов и форма возврата. Скрытие по-прежнему доступно на странице товара.
 */
export function ReviewsPage() {
  const [status, setStatus] = useState<ReviewStatus>('HIDDEN');
  const reviews = useInfiniteQuery({
    queryKey: ['admin-reviews', status] as const,
    queryFn: ({ pageParam }) =>
      listAdminReviews({
        status,
        limit: PAGE_SIZE,
        ...(pageParam ? { cursor: pageParam } : {}),
      }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
  });

  const items = reviews.data?.pages.flatMap((page) => page.items) ?? [];

  return (
    <section className="space-y-4">
      <div>
        <h2 className="font-display text-xl font-extrabold uppercase tracking-[-0.02em]">
          Отзывы
        </h2>
        <p className="mt-1 text-sm text-muted">
          Скрытый отзыв не входит в среднюю оценку и не показывается на странице товара.
          Верните ошибочно скрытый отзыв — он снова появится на витрине.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Фильтр отзывов">
        <Chip active={status === 'HIDDEN'} onClick={() => setStatus('HIDDEN')}>
          Скрытые
        </Chip>
        <Chip active={status === 'VISIBLE'} onClick={() => setStatus('VISIBLE')}>
          Видимые
        </Chip>
      </div>

      {reviews.isPending ? (
        <PageLoading />
      ) : reviews.error ? (
        <ErrorBox error={reviews.error} />
      ) : items.length === 0 ? (
        <EmptyState>
          {status === 'HIDDEN' ? 'Скрытых отзывов нет.' : 'Видимых отзывов нет.'}
        </EmptyState>
      ) : (
        <ul className="space-y-3">
          {items.map((review) => (
            <ReviewModerationCard key={review.id} review={review} />
          ))}
        </ul>
      )}

      {reviews.hasNextPage ? (
        <div className="flex justify-center">
          <Button
            variant="outline"
            size="sm"
            onClick={() => void reviews.fetchNextPage()}
            disabled={reviews.isFetchingNextPage}
          >
            {reviews.isFetchingNextPage ? 'Загружаем…' : 'Показать ещё'}
          </Button>
        </div>
      ) : null}
    </section>
  );
}

/** Карточка отзыва: автор, товар, бренд, оценка, текст, последнее решение и форма возврата. */
function ReviewModerationCard({ review }: { readonly review: AdminReviewItem }) {
  const client = useQueryClient();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [publicMessage, setPublicMessage] = useState('');
  const [reasonMissing, setReasonMissing] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const mutation = useMutation({
    mutationFn: (input: { readonly internalReason: string; readonly publicMessage?: string }) =>
      restoreReview(review.id, input),
    onSuccess: async () => {
      setReason('');
      setPublicMessage('');
      setReasonMissing(false);
      setOpen(false);
      toast.success('Отзыв возвращён на витрину');
      await Promise.all([
        client.invalidateQueries({ queryKey: ['admin-reviews'] }),
        client.invalidateQueries({ queryKey: reviewsRoot }),
        client.invalidateQueries({ queryKey: reviewEligibilityRoot }),
      ]);
    },
  });

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const internalReason = reason.trim();
    if (internalReason.length === 0) {
      setReasonMissing(true);
      return;
    }
    setReasonMissing(false);
    const message = publicMessage.trim();
    try {
      await mutation.mutateAsync({
        internalReason,
        ...(message ? { publicMessage: message } : {}),
      });
    } catch (submitError) {
      setError(submitError);
    }
  }

  return (
    <li className="rounded-card border border-line bg-paper p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-medium">{review.authorName}</h3>
            <Stars rating={review.rating} />
            <Badge tone={review.status === 'HIDDEN' ? 'signal' : 'ink'}>
              {review.status === 'HIDDEN' ? 'скрыт' : 'виден'}
            </Badge>
          </div>
          <p className="text-sm text-muted">
            {review.productTitle ?? 'Товар скрыт или удалён'}
            {' · '}
            {review.shopName ?? 'Бренд не найден'}
          </p>
          <p className="text-xs text-muted">
            Создан {formatDateTime(review.createdAt)} · изменён {formatDateTime(review.updatedAt)}
          </p>
        </div>

        {review.status === 'HIDDEN' ? (
          <Button variant="outline" size="sm" onClick={() => setOpen(!open)}>
            {open ? 'Закрыть' : 'Вернуть'}
          </Button>
        ) : null}
      </div>

      {review.text ? (
        <p className="mt-2 whitespace-pre-line text-sm leading-6 text-ink">{review.text}</p>
      ) : (
        <p className="mt-2 text-sm text-muted">Без текста — только оценка.</p>
      )}

      {review.lastEvent ? <EventNote event={review.lastEvent} /> : null}

      {open ? (
        <form
          onSubmit={(event) => void submit(event)}
          className="mt-3 space-y-3 rounded-card border border-line bg-white/60 p-4"
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-sm">
              Внутренняя причина
              <input
                value={reason}
                aria-label="Внутренняя причина"
                placeholder="Видна только команде; обязательна"
                maxLength={1000}
                onChange={(event) => {
                  setReason(event.target.value);
                  if (reasonMissing) {
                    setReasonMissing(false);
                  }
                }}
                className="mt-1 w-full rounded-card border border-line px-3 py-2"
              />
            </label>
            <label className="block text-sm">
              Сообщение автору
              <input
                value={publicMessage}
                aria-label="Сообщение автору"
                placeholder="Необязательно; автор увидит его в отзыве"
                maxLength={1000}
                onChange={(event) => setPublicMessage(event.target.value)}
                className="mt-1 w-full rounded-card border border-line px-3 py-2"
              />
            </label>
          </div>
          {reasonMissing ? (
            <p role="alert" className="text-sm text-signal-strong">
              Укажите внутреннюю причину.
            </p>
          ) : null}
          {error ? <ErrorBox error={error} /> : null}
          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit" size="sm" disabled={mutation.isPending}>
              {mutation.isPending ? 'Возвращаем…' : 'Вернуть отзыв'}
            </Button>
            <Button variant="outline" size="sm" onClick={() => setOpen(false)}>
              Отмена
            </Button>
          </div>
        </form>
      ) : null}
    </li>
  );
}

function EventNote({ event }: { readonly event: AdminReviewEvent }) {
  return (
    <div className="mt-2 space-y-1 rounded-card border border-line bg-white/60 px-3 py-2 text-xs">
      <p className="font-medium">
        {event.action === 'HIDE' ? 'Скрыт модератором' : 'Возвращён на витрину'} ·{' '}
        {formatDateTime(event.createdAt)}
      </p>
      {event.internalReason ? <p>Причина: {event.internalReason}</p> : null}
      {event.publicMessage ? <p>Сообщение автору: {event.publicMessage}</p> : null}
    </div>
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

function formatDateTime(value: string): string {
  return new Date(value).toLocaleString('ru-RU');
}
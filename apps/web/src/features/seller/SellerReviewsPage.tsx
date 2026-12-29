import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { replyToReview, listSellerReviews } from '../../api/reviews';
import type { SellerReview } from '../../api/types';
import { useToast } from '../../ui/Toaster';
import { Button } from '../../ui/Button';
import { EmptyState, ErrorBox, PageLoading } from '../../ui/PageState';
import { useSession } from '../../app/session';

type ReviewFilter = 'ALL' | 'VISIBLE' | 'HIDDEN';

const MAX_REPLY = 2000;

/**
 * Отзывы бренда (этап 8 «Кабинеты v1»): все статусы, ответ на любой отзыв.
 * Кабинет показывает последние 50 отзывов; курсор API оставлен для будущей пагинации.
 */
export function SellerReviewsPage() {
  const session = useSession();
  const client = useQueryClient();
  const toast = useToast();
  const [filter, setFilter] = useState<ReviewFilter>('ALL');
  const [editing, setEditing] = useState<string | null>(null);

  const query = useQuery({
    queryKey: ['seller-reviews'],
    queryFn: () => listSellerReviews({ limit: 50 }),
    enabled: session.data != null,
  });

  const items = useMemo(() => {
    const rows = query.data?.items ?? [];
    return filter === 'ALL' ? rows : rows.filter((item) => item.status === filter);
  }, [query.data, filter]);

  const reply = useMutation({
    mutationFn: (input: { readonly id: string; readonly text: string }) =>
      replyToReview(input.id, { text: input.text }),
    onSuccess: () => {
      toast.success('Ответ опубликован');
      setEditing(null);
      void client.invalidateQueries({ queryKey: ['seller-reviews'] });
      void client.invalidateQueries({ queryKey: ['reviews'] });
    },
  });

  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-extrabold tracking-[-0.02em]">Отзывы</h1>
          <p className="mt-1 text-sm text-muted">
            Отвечайте покупателям от имени бренда. Ответ виден на карточке товара, у скрытого
            отзыва — только вам.
          </p>
        </div>
        <div className="flex gap-2">
          {FILTERS.map((item) => (
            <button
              key={item.value}
              type="button"
              aria-pressed={filter === item.value}
              onClick={() => setFilter(item.value)}
              className={[
                'rounded-full border px-3 py-1.5 text-sm transition-colors',
                filter === item.value
                  ? 'border-ink bg-ink text-paper'
                  : 'border-line bg-white/60 text-ink hover:border-ink',
              ].join(' ')}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {query.isPending ? <PageLoading /> : null}
      {query.error ? <ErrorBox error={query.error} /> : null}

      {query.data && items.length === 0 ? (
        <EmptyState>
          {filter === 'ALL'
            ? 'Отзывов пока нет: как только покупатель оценит товар, он появится здесь.'
            : 'В этом фильтре отзывов нет.'}
        </EmptyState>
      ) : null}

      {items.length > 0 ? (
        <ul className="space-y-3">
          {items.map((review) => (
            <li key={review.id} className="rounded-card border border-line bg-paper p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-3">
                  <span className="font-medium">{review.authorName}</span>
                  <span aria-label={`Оценка ${String(review.rating)} из 5`} className="text-sm text-signal-strong">
                    {'★'.repeat(review.rating)}
                    <span className="text-line">{'☆'.repeat(Math.max(0, 5 - review.rating))}</span>
                  </span>
                  {review.status === 'HIDDEN' ? (
                    <span className="rounded-full bg-signal/10 px-2 py-0.5 text-xs text-signal-strong">
                      скрыт модератором
                    </span>
                  ) : null}
                </div>
                <span className="text-xs text-muted">
                  {new Date(review.createdAt).toLocaleDateString('ru-RU')}
                </span>
              </div>
              <p className="mt-1 text-xs text-muted">{review.productTitle ?? 'Товар недоступен'}</p>
              {review.text ? (
                <p className="mt-2 whitespace-pre-line text-sm leading-6">{review.text}</p>
              ) : null}
              {review.reply && editing !== review.id ? (
                <div className="mt-3 rounded-card border border-line bg-white/70 p-3">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">
                    Ваш ответ
                  </p>
                  <p className="mt-1 whitespace-pre-line text-sm leading-6">{review.reply.text}</p>
                </div>
              ) : null}
              {editing === review.id ? (
                <ReplyForm
                  review={review}
                  pending={reply.isPending}
                  error={reply.error}
                  onCancel={() => setEditing(null)}
                  onSubmit={(text) => reply.mutate({ id: review.id, text })}
                />
              ) : (
                <Button
                  size="sm"
                  variant="outline"
                  className="mt-3"
                  onClick={() => setEditing(review.id)}
                >
                  {review.reply ? 'Изменить ответ' : 'Ответить'}
                </Button>
              )}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

const FILTERS: readonly { readonly value: ReviewFilter; readonly label: string }[] = [
  { value: 'ALL', label: 'Все' },
  { value: 'VISIBLE', label: 'Видимые' },
  { value: 'HIDDEN', label: 'Скрытые' },
];

interface ReplyFormProps {
  readonly review: SellerReview;
  readonly pending: boolean;
  readonly error: unknown;
  readonly onSubmit: (text: string) => void;
  readonly onCancel: () => void;
}

/** Форма ответа: 2–2000 символов, счётчик и подсказка про скрытый отзыв. */
function ReplyForm({ review, pending, error, onSubmit, onCancel }: ReplyFormProps) {
  const [text, setText] = useState(review.reply?.text ?? '');
  const trimmed = text.trim();
  const tooShort = trimmed.length > 0 && trimmed.length < 2;

  return (
    <form
      className="mt-3 space-y-2 rounded-card border border-line bg-white p-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (trimmed.length < 2) {
          return;
        }
        onSubmit(trimmed);
      }}
    >
      <label className="block space-y-1 text-sm">
        <span>Ответ бренда</span>
        <textarea
          aria-label="Ответ бренда"
          value={text}
          rows={3}
          maxLength={MAX_REPLY}
          onChange={(event) => setText(event.target.value)}
          className="w-full rounded-card border border-line bg-white px-3 py-2 text-sm"
          placeholder="Спасибо за отзыв! Нам важно ваше мнение."
        />
      </label>
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs text-muted">
          {text.length} / {MAX_REPLY}
        </span>
        {tooShort ? (
          <span className="text-xs font-medium text-signal-strong">Не короче 2 символов</span>
        ) : null}
      </div>
      {review.status === 'HIDDEN' ? (
        <p className="text-xs text-muted">
          Отзыв скрыт модератором: ответ увидите только вы, на витрине он появится вместе с
          отзывом.
        </p>
      ) : null}
      {error ? <ErrorBox error={error} /> : null}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm" disabled={pending || trimmed.length < 2}>
          {pending ? 'Публикуем…' : review.reply ? 'Сохранить ответ' : 'Опубликовать ответ'}
        </Button>
        <Button size="sm" variant="outline" disabled={pending} onClick={onCancel}>
          Отмена
        </Button>
      </div>
    </form>
  );
}

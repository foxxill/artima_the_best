import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { listMyReviews } from '../../api/reviews';
import type { OwnReviewListItem } from '../../api/types';
import { categoriesPath, productPath } from '../../app/paths';
import { EmptyState, ErrorBox, PageLoading } from '../../ui/PageState';

/**
 * Мои отзывы (этап 1 «Кабинеты v1»): все отзывы покупателя, включая скрытые
 * модератором. У скрытого товара нет ссылки на карточку.
 */
export function AccountReviewsPage() {
  const reviews = useQuery({ queryKey: ['my-reviews'], queryFn: listMyReviews });

  if (reviews.isPending) {
    return <PageLoading />;
  }
  if (reviews.error) {
    return <ErrorBox error={reviews.error} />;
  }

  const items = reviews.data ?? [];
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="label-micro">Покупки</p>
          <h1 className="font-display text-3xl font-extrabold tracking-[-0.03em]">Мои отзывы</h1>
          <p className="mt-1 text-sm text-muted">
            Отзывы о полученных заказах. Скрытые модератором остаются здесь с пометкой.
          </p>
        </div>
        <Link to="/account/orders" className="text-sm">
          Мои заказы →
        </Link>
      </div>

      {items.length === 0 ? (
        <EmptyState>
          Вы ещё не писали отзывы. <Link to={categoriesPath()}>Перейти в каталог →</Link>
        </EmptyState>
      ) : (
        <ul className="space-y-3">
          {items.map((review) => (
            <ReviewCard key={review.id} review={review} />
          ))}
        </ul>
      )}
    </div>
  );
}

function ReviewCard({ review }: { readonly review: OwnReviewListItem }) {
  const href =
    review.productSlug && review.productId
      ? productPath(review.productSlug, review.productId)
      : null;

  return (
    <li className="rounded-card border border-line bg-paper p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-3">
          {href ? (
            <Link to={href} className="font-medium">
              {review.productTitle}
            </Link>
          ) : (
            <span className="font-medium text-muted">
              {review.productTitle ?? 'Товар скрыт или удалён'}
            </span>
          )}
          <Stars rating={review.rating} />
        </div>
        <div className="flex items-center gap-3">
          {review.status === 'HIDDEN' ? (
            <span className="rounded-full border border-signal/30 bg-signal/10 px-2.5 py-0.5 text-xs font-medium text-signal-strong">
              Скрыт модератором
            </span>
          ) : null}
          <span className="text-xs text-muted">
            {new Date(review.updatedAt).toLocaleDateString('ru-RU')}
          </span>
        </div>
      </div>
      {review.shopName ? <p className="mt-1 text-xs text-muted">{review.shopName}</p> : null}
      {review.text ? (
        <p className="mt-2 whitespace-pre-line text-sm leading-6 text-ink">{review.text}</p>
      ) : (
        <p className="mt-2 text-sm text-muted">Без текста</p>
      )}
    </li>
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

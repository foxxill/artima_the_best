import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  getReviewEligibility,
  hideReview,
  listReviews,
  upsertReview,
} from '../../api/reviews';
import type { ReviewModerationInput, UpsertReviewInput } from '../../api/types';
import { useSession } from '../../app/session';

export const reviewsRoot = ['reviews'] as const;
export const reviewEligibilityRoot = ['review-eligibility'] as const;

/** Ключ права на отзыв включает пользователя: гостю и другому аккаунту чужой ответ не нужен. */
export function reviewEligibilityKey(productId: string, userId: string) {
  return [...reviewEligibilityRoot, productId, userId] as const;
}

export function useReviews(productId: string) {
  return useQuery({
    queryKey: [...reviewsRoot, productId],
    queryFn: () => listReviews(productId),
    enabled: productId !== '',
    staleTime: 30_000,
  });
}

export function useReviewEligibility(productId: string) {
  const session = useSession();
  const userId = session.data?.userId ?? 'guest';
  return useQuery({
    queryKey: reviewEligibilityKey(productId, userId),
    queryFn: () => getReviewEligibility(productId),
    enabled: productId !== '' && !session.isPending,
    staleTime: 30_000,
  });
}

function useInvalidateReviews() {
  const client = useQueryClient();
  return () =>
    Promise.all([
      client.invalidateQueries({ queryKey: reviewsRoot }),
      client.invalidateQueries({ queryKey: reviewEligibilityRoot }),
    ]);
}

export function useUpsertReview(productId: string) {
  const invalidate = useInvalidateReviews();
  return useMutation({
    mutationFn: (input: UpsertReviewInput) => upsertReview(productId, input),
    onSuccess: () => invalidate(),
  });
}

export function useHideReview() {
  const invalidate = useInvalidateReviews();
  return useMutation({
    mutationFn: (input: { readonly reviewId: string } & ReviewModerationInput) =>
      hideReview(input.reviewId, {
        internalReason: input.internalReason,
        ...(input.publicMessage ? { publicMessage: input.publicMessage } : {}),
      }),
    onSuccess: () => invalidate(),
  });
}

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';
import {
  addFavorite,
  followShop,
  getFollows,
  listFavorites,
  removeFavorite,
  unfollowShop,
} from '../../api/community';
import { useSession } from '../../app/session';

export const favoritesKey = ['favorites'] as const;
export const followsKey = ['follows'] as const;

/**
 * Личные списки грузятся только для вошедшего: гостю сердечки и подписки не нужны,
 * поэтому витрина не получает лишних `401`.
 */
export function useFavorites() {
  const session = useSession();
  return useQuery({
    queryKey: favoritesKey,
    queryFn: listFavorites,
    enabled: session.data != null,
    staleTime: 60_000,
  });
}

/** id избранных товаров для сердечек в плитках и карточке товара. */
export function useFavoriteIds(): ReadonlySet<string> {
  const favorites = useFavorites();
  return useMemo(
    () => new Set((favorites.data ?? []).map((item) => item.id)),
    [favorites.data],
  );
}

export function useToggleFavorite() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: { readonly productId: string; readonly favorite: boolean }) =>
      input.favorite ? addFavorite(input.productId) : removeFavorite(input.productId),
    onSettled: () => client.invalidateQueries({ queryKey: favoritesKey }),
  });
}

export function useFollows() {
  const session = useSession();
  return useQuery({
    queryKey: followsKey,
    queryFn: getFollows,
    enabled: session.data != null,
    staleTime: 60_000,
  });
}

export function useToggleFollow() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: { readonly shopId: string; readonly following: boolean }) =>
      input.following ? followShop(input.shopId) : unfollowShop(input.shopId),
    onSettled: () => client.invalidateQueries({ queryKey: followsKey }),
  });
}

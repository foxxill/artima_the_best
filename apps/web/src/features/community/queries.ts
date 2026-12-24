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

/**
 * Корневые ключи нужны для инвалидации всех пользовательских списков, а сами
 * ключи включают `userId`: после выхода или смены аккаунта кэш прежнего
 * покупателя не должен показываться следующему.
 */
export const favoritesRoot = ['favorites'] as const;
export const followsRoot = ['follows'] as const;

export function favoritesKey(userId: string) {
  return [...favoritesRoot, userId] as const;
}

export function followsKey(userId: string) {
  return [...followsRoot, userId] as const;
}

/**
 * Личные списки грузятся только для вошедшего: гостю сердечки и подписки не нужны,
 * поэтому витрина не получает лишних `401`.
 */
export function useFavorites() {
  const session = useSession();
  const userId = session.data?.userId;
  return useQuery({
    queryKey: favoritesKey(userId ?? 'guest'),
    queryFn: listFavorites,
    enabled: userId !== undefined,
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
    onSettled: () => client.invalidateQueries({ queryKey: favoritesRoot }),
  });
}

export function useFollows() {
  const session = useSession();
  const userId = session.data?.userId;
  return useQuery({
    queryKey: followsKey(userId ?? 'guest'),
    queryFn: getFollows,
    enabled: userId !== undefined,
    staleTime: 60_000,
  });
}

export function useToggleFollow() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: { readonly shopId: string; readonly following: boolean }) =>
      input.following ? followShop(input.shopId) : unfollowShop(input.shopId),
    onSettled: () => client.invalidateQueries({ queryKey: followsRoot }),
  });
}

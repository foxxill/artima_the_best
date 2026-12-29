import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { challengeMfa, getMe, login, logout, register } from '../api/auth';
import { mergeCart } from '../api/cart';
import type { MeResponse } from '../api/types';

export const sessionKey = ['session'] as const;

/** Единственный источник правды о входе: cookie нельзя прочитать из JS, только `/auth/me`. */
export function useSession() {
  return useQuery({
    queryKey: sessionKey,
    queryFn: getMe,
    staleTime: 30_000,
  });
}

function useAuthMutation<TInput, TResult>(
  mutationFn: (input: TInput) => Promise<TResult>,
) {
  const client = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: async () => {
      // Гостевая корзина сливается в пользовательскую (`CRT-05`, этап 6.1).
      await mergeCart().catch(() => undefined);
      await Promise.all([
        client.invalidateQueries({ queryKey: sessionKey }),
        client.invalidateQueries({ queryKey: ['cart'] }),
      ]);
    },
  });
}

export function useLogin() {
  return useAuthMutation(login);
}

/** Второй фактор входа (`AUTH-06`, этап 3.5): обмен challenge-токена и кода на сессию. */
export function useMfaChallenge() {
  return useAuthMutation(challengeMfa);
}

export function useRegister() {
  return useAuthMutation(register);
}

export function useLogout() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: logout,
    onSuccess: async () => {
      client.setQueryData<MeResponse | null>(sessionKey, null);
      await client.invalidateQueries();
    },
  });
}

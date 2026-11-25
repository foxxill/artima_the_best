import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { devLogin, getMe, logout } from '../api/auth';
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

export function useLogin() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: devLogin,
    onSuccess: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: sessionKey }),
        client.invalidateQueries({ queryKey: ['cart'] }),
      ]);
    },
  });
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

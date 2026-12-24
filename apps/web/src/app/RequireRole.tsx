import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router';
import type { Role } from '../api/types';
import { PageLoading } from '../ui/PageState';
import { useSession } from './session';

/**
 * Доступ по роли: гость уходит на вход, а пользователь без нужной роли — на главную.
 * Роли приходят из сессии, а сессия — из `/auth/me`, где они читаются из БД.
 */
export function RequireRole({
  roles,
  children,
}: {
  readonly roles: readonly Role[];
  readonly children: ReactNode;
}) {
  const { data: session, isPending } = useSession();
  const location = useLocation();

  if (isPending) {
    return <PageLoading />;
  }
  if (!session) {
    return <Navigate to="/login" replace state={{ from: `${location.pathname}${location.search}` }} />;
  }
  if (!roles.some((role) => session.roles.includes(role))) {
    return <Navigate to="/" replace />;
  }
  return <>{children}</>;
}

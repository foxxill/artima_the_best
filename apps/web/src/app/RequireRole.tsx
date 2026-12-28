import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router';
import type { Role } from '../api/types';
import { PageLoading } from '../ui/PageState';
import { ForbiddenPage } from '../features/system/ForbiddenPage';
import { useSession } from './session';

/**
 * Доступ по роли: гость уходит на вход, а пользователь без нужной роли получает
 * системный экран `403` (`SYS-03`, этап 4.1) вместо молчаливого возврата на главную.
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
    return <ForbiddenPage />;
  }
  return <>{children}</>;
}

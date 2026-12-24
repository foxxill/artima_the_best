import { Navigate } from 'react-router';

/** Стартовая страница `/account`: открывает профиль покупателя. */
export function AccountIndexPage() {
  return <Navigate to="/account/profile" replace />;
}

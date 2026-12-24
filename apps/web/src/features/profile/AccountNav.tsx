import { NavLink } from 'react-router';
import { useSession } from '../../app/session';

const linkClass = ({ isActive }: { isActive: boolean }): string =>
  [
    'rounded-full border px-3.5 py-1.5 text-sm no-underline transition-colors',
    isActive
      ? 'border-ink bg-ink text-paper'
      : 'border-line bg-white/60 text-ink hover:border-ink',
  ].join(' ');

/**
 * Разделы личного кабинета покупателя: профиль, заказы, избранное, подписки
 * и кабинет бренда при наличии роли.
 */
export function AccountNav() {
  const session = useSession();
  const isSeller = session.data?.roles.includes('SELLER') ?? false;

  return (
    <nav aria-label="Личный кабинет" className="flex flex-wrap items-center gap-2">
      <NavLink to="/profile" end className={linkClass}>
        Профиль
      </NavLink>
      <NavLink to="/orders" className={linkClass}>
        Мои заказы
      </NavLink>
      <NavLink to="/favorites" className={linkClass}>
        Избранное
      </NavLink>
      <NavLink to="/following" className={linkClass}>
        Подписки
      </NavLink>
      {isSeller ? (
        <NavLink to="/seller" className={linkClass}>
          Кабинет бренда
        </NavLink>
      ) : null}
    </nav>
  );
}

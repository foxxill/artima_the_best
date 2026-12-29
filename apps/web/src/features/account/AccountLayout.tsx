import { Link, NavLink, Outlet } from 'react-router';
import { useSession } from '../../app/session';

export interface AccountTab {
  readonly to: string;
  readonly label: string;
}

/** Вкладки личного кабинета покупателя (этап 1 «Кабинеты v1»). */
export const ACCOUNT_TABS: readonly AccountTab[] = [
  { to: '/account/profile', label: 'Профиль' },
  { to: '/account/security', label: 'Безопасность' },
  { to: '/account/notifications', label: 'Уведомления' },
  { to: '/account/addresses', label: 'Адреса' },
  { to: '/account/collections', label: 'Коллекции' },
  { to: '/account/orders', label: 'Заказы' },
  { to: '/account/favorites', label: 'Избранное' },
  { to: '/account/brands', label: 'Бренды' },
  { to: '/account/reviews', label: 'Отзывы' },
  { to: '/account/ai-history', label: 'История AI' },
];

/**
 * Каркас личного кабинета: вкладки разделов и вложенная страница.
 * Заголовок у каждой страницы свой, поэтому шапки здесь нет.
 */
export function AccountLayout() {
  const { data: session } = useSession();
  const isSeller = session?.roles.includes('SELLER') ?? false;

  return (
    <div className="space-y-6">
      <nav
        aria-label="Личный кабинет"
        className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-3"
      >
        <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm font-bold">
          {ACCOUNT_TABS.map((tab) => (
            <NavLink
              key={tab.to}
              to={tab.to}
              className={({ isActive }) =>
                isActive ? 'text-ink no-underline' : 'text-muted no-underline hover:text-ink'
              }
            >
              {tab.label}
            </NavLink>
          ))}
        </div>
        {isSeller ? (
          <Link to="/seller" className="text-sm font-medium">
            Кабинет бренда →
          </Link>
        ) : null}
      </nav>

      <Outlet />
    </div>
  );
}

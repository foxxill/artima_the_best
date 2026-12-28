import { Link, NavLink } from 'react-router';

const linkClass = ({ isActive }: { isActive: boolean }): string =>
  [
    'rounded-full border px-3.5 py-1.5 text-sm no-underline transition-colors',
    isActive
      ? 'border-ink bg-ink text-paper'
      : 'border-line bg-white/60 text-ink hover:border-ink',
  ].join(' ');

interface SellerNavProps {
  readonly shopSlug?: string | null;
  readonly showOrders?: boolean;
}

/** Рабочие разделы кабинета бренда. Витрина открывается отдельно: это публичная страница. */
export function SellerNav({ shopSlug, showOrders = true }: SellerNavProps) {
  return (
    <nav
      aria-label="Кабинет бренда"
      className="flex flex-wrap items-center justify-between gap-3"
    >
      <div className="flex flex-wrap items-center gap-2">
        <NavLink to="/seller" end className={linkClass}>
          Обзор
        </NavLink>
        <NavLink to="/seller/onboarding" className={linkClass}>
          Запуск
        </NavLink>
        {showOrders ? (
          <NavLink to="/seller/orders" className={linkClass}>
            Заказы
          </NavLink>
        ) : null}
        <NavLink to="/seller/changes" className={linkClass}>
          Исправления
        </NavLink>
        <NavLink to="/seller/reviews" className={linkClass}>
          Отзывы
        </NavLink>
        <NavLink to="/seller/documents" className={linkClass}>
          Документы
        </NavLink>
      </div>
      {shopSlug ? (
        <Link to={`/shops/${shopSlug}`} className="text-sm font-medium">
          Открыть витрину →
        </Link>
      ) : null}
    </nav>
  );
}

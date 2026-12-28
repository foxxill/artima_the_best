import { Link, NavLink } from 'react-router';
import type { ShopAction } from '../../api/types';
import { brandPath } from '../../app/paths';
import { useShopAccess } from './queries';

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

/**
 * Рабочие разделы кабинета бренда. Витрина открывается отдельно: это публичная страница.
 * Недоступные роли разделы скрыты (этап 3.4): права приходят из `GET /api/studio/access`,
 * пока ответа нет — показываем всё, API всё равно проверит.
 */
export function SellerNav({ shopSlug, showOrders = true }: SellerNavProps) {
  const access = useShopAccess();
  const permissions = access.data?.permissions;
  const canView = (action: ShopAction): boolean =>
    permissions === undefined || permissions[action] !== 'NONE';

  return (
    <nav
      aria-label="Кабинет бренда"
      className="flex flex-wrap items-center justify-between gap-3"
    >
      <div className="flex flex-wrap items-center gap-2">
        <NavLink to="/seller" end className={linkClass}>
          Обзор
        </NavLink>
        {canView('BRAND_SPACE') ? (
          <NavLink to="/seller/onboarding" className={linkClass}>
            Запуск
          </NavLink>
        ) : null}
        {showOrders && canView('ORDERS') ? (
          <NavLink to="/seller/orders" className={linkClass}>
            Заказы
          </NavLink>
        ) : null}
        {canView('CATALOG') ? (
          <NavLink to="/seller/changes" className={linkClass}>
            Исправления
          </NavLink>
        ) : null}
        {canView('ORDERS') ? (
          <NavLink to="/seller/reviews" className={linkClass}>
            Отзывы
          </NavLink>
        ) : null}
        {canView('AGREEMENT') ? (
          <NavLink to="/seller/documents" className={linkClass}>
            Документы
          </NavLink>
        ) : null}
        {canView('TEAM') ? (
          <NavLink to="/seller/team" className={linkClass}>
            Команда
          </NavLink>
        ) : null}
        {canView('BRAND_SPACE') ? (
          <NavLink to="/seller/space" className={linkClass}>
            Витрина
          </NavLink>
        ) : null}
        {canView('BRAND_SPACE') ? (
          <NavLink to="/seller/vacation" className={linkClass}>
            Отпуск
          </NavLink>
        ) : null}
      </div>
      {shopSlug ? (
        <Link to={brandPath(shopSlug)} className="text-sm font-medium">
          Открыть витрину →
        </Link>
      ) : null}
    </nav>
  );
}

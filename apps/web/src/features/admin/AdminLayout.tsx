import { Link, Navigate, NavLink, Outlet } from 'react-router';
import type { Role } from '../../api/types';
import { useSession } from '../../app/session';

export interface AdminTab {
  readonly to: string;
  readonly label: string;
  readonly roles: readonly Role[];
}

/**
 * Вкладки админки. Кнопка «Скрыть» остаётся на странице товара (`ReviewsBlock`),
 * а ошибочно скрытый отзыв возвращается в разделе «Отзывы».
 */
export const ADMIN_TABS: readonly AdminTab[] = [
  { to: '/admin/applications', label: 'Заявки', roles: ['ADMIN', 'MODERATOR'] },
  { to: '/admin/moderation/products', label: 'Очередь модерации', roles: ['ADMIN', 'MODERATOR'] },
  { to: '/admin/products', label: 'Товары', roles: ['ADMIN', 'MODERATOR'] },
  { to: '/admin/reviews', label: 'Отзывы', roles: ['ADMIN', 'MODERATOR'] },
  { to: '/admin/buyers', label: 'Покупатели', roles: ['ADMIN', 'MODERATOR'] },
  { to: '/admin/orders', label: 'Заказы', roles: ['ADMIN'] },
  { to: '/admin/categories', label: 'Категории', roles: ['ADMIN'] },
  { to: '/admin/taxonomy', label: 'Характеристики', roles: ['ADMIN'] },
  { to: '/admin/collections', label: 'Подборки', roles: ['ADMIN', 'EDITOR'] },
  { to: '/admin/selections', label: 'Метки редакции', roles: ['ADMIN', 'EDITOR'] },
  { to: '/admin/storefronts', label: 'Витрина', roles: ['ADMIN', 'EDITOR'] },
  { to: '/admin/search-quality', label: 'Качество поиска', roles: ['ADMIN', 'EDITOR'] },
  { to: '/admin/staff', label: 'Команда', roles: ['ADMIN'] },
];

/** Каркас админки: заголовок, вкладки по ролям и вложенная страница раздела. */
export function AdminLayout() {
  const { data: session } = useSession();
  const tabs = visibleTabs(session?.roles ?? []);

  return (
    <div className="space-y-6">
      <header>
        <p className="label-micro">Админка</p>
        <h1 className="mt-1 font-display text-3xl font-extrabold tracking-[-0.03em]">
          Управление ARTIMA
        </h1>
      </header>

      {/* Требование 2FA по роли (`ACCF-04`, этап 3.5): без кода критичные маршруты — 403 MFA_REQUIRED. */}
      {session?.mfa.required && !session.mfa.enabled ? (
        <p className="rounded-card border border-signal/30 bg-white px-4 py-3 text-sm text-ink">
          Для вашей роли обязательна двухфакторная проверка.{' '}
          <Link to="/2fa" className="font-bold underline underline-offset-4">
            Включить 2FA
          </Link>
        </p>
      ) : null}

      {tabs.length > 0 ? (
        <nav
          aria-label="Разделы админки"
          className="flex flex-wrap gap-x-6 gap-y-2 border-b border-line pb-3 text-sm font-bold"
        >
          {tabs.map((tab) => (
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
        </nav>
      ) : null}

      <Outlet />
    </div>
  );
}

/** Стартовая страница `/admin`: первый доступный раздел или пояснение, если его ещё нет. */
export function AdminIndex() {
  const { data: session } = useSession();
  const first = visibleTabs(session?.roles ?? [])[0];
  if (first) {
    return <Navigate to={first.to} replace />;
  }
  return (
    <p className="text-sm text-muted">Разделы админки для вашей роли появятся в следующих этапах.</p>
  );
}

function visibleTabs(roles: readonly Role[]): AdminTab[] {
  return ADMIN_TABS.filter((tab) => tab.roles.some((role) => roles.includes(role)));
}

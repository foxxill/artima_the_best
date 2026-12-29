import type { FormEvent } from 'react';
import { useEffect } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { MAINTENANCE_EVENT } from '../api/client';
import { categoriesPath, categoryPath, searchPath } from './paths';
import { useCart } from '../features/cart/queries';
import { shortCategoryName } from '../features/catalog/categories';
import { MegaMenu } from '../features/catalog/MegaMenu';
import { useCategories } from '../features/catalog/queries';
import { useUnseenNotifications } from '../features/notifications/queries';
import { Container } from '../ui/Container';
import { CookieConsent } from '../ui/CookieConsent';
import { BellIcon, CartIcon, SearchIcon, UserIcon } from '../ui/icons';
import { Logo } from '../ui/Logo';
import { OfflineNotice } from '../ui/OfflineNotice';
import { SkipLink } from '../ui/SkipLink';
import { SystemBanner } from '../ui/SystemBanner';
import { useLogout, useSession } from './session';
import { isStaff } from '../features/profile/roles';

const FALLBACK_NAV = [
  { slug: 'odezhda', name: 'Одежда' },
  { slug: 'aksessuary', name: 'Аксессуары' },
  { slug: 'dom', name: 'Дом и объекты' },
  { slug: 'art-print', name: 'Искусство и печать' },
  { slug: 'kollektsionnoe', name: 'Коллекционное' },
  { slug: 'personalizaciya', name: 'Кастом и персонализация' },
] as const;

const navLinkClass = ({ isActive }: { isActive: boolean }): string =>
  isActive ? 'text-ink no-underline' : 'text-muted no-underline hover:text-ink';

const footerLinkClass = 'text-muted no-underline hover:text-ink';

export function AppLayout() {
  const { data: session, isPending } = useSession();
  const { data: cart } = useCart(Boolean(session));
  const cartCount = cart?.items.reduce((sum, item) => sum + item.qty, 0) ?? 0;
  const unseenNotifications = useUnseenNotifications();
  const logout = useLogout();
  const navigate = useNavigate();
  const location = useLocation();
  const categories = useCategories();
  const nav = categories.data ?? FALLBACK_NAV;
  const search = new URLSearchParams(location.search);
  const onSearch = location.pathname === '/search';
  const currentQuery = onSearch ? (search.get('q') ?? '') : '';
  const currentCategory = categorySlugOf(location.pathname);

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = String(new FormData(event.currentTarget).get('q') ?? '').trim();
    // Пустой запрос — страница поиска без выдачи: пустой `q` в адрес не тащим.
    void navigate(searchPath(value));
  }

  // API заблокировал изменяющий запрос обслуживанием — уводим на объясняющую страницу.
  useEffect(() => {
    const onMaintenance = () => {
      if (location.pathname !== '/maintenance') {
        void navigate('/maintenance');
      }
    };
    window.addEventListener(MAINTENANCE_EVENT, onMaintenance);
    return () => window.removeEventListener(MAINTENANCE_EVENT, onMaintenance);
  }, [location.pathname, navigate]);

  return (
    <div className="flex min-h-screen flex-col">
      <SkipLink />
      <SystemBanner />
      <OfflineNotice />
      <header className="sticky top-0 z-40 border-b border-line bg-paper/95 backdrop-blur">
        <Container className="flex flex-wrap items-center gap-x-6 gap-y-3 py-4">
          <Logo />

          <nav
            aria-label="Основная навигация"
            className="hidden items-center gap-6 text-sm font-bold lg:flex"
          >
            <MegaMenu />
            <NavLink to="/brands" className={navLinkClass}>
              Бренды
            </NavLink>
            <NavLink to="/selects" className={navLinkClass}>
              Подборки
            </NavLink>
            <NavLink to="/seller" className={navLinkClass}>
              Брендам
            </NavLink>
          </nav>

          <form
            key={location.search}
            role="search"
            onSubmit={submitSearch}
            className="order-last flex w-full items-center gap-2 rounded-full border border-line bg-white px-4 py-2.5 text-muted md:order-none md:ml-auto md:w-64 lg:w-80"
          >
            <SearchIcon />
            <input
              type="search"
              name="q"
              aria-label="Поиск товаров"
              placeholder="Поиск необычных вещей…"
              defaultValue={currentQuery}
              className="w-full bg-transparent text-sm text-ink placeholder:text-muted focus:outline-none"
            />
            <button type="submit" className="sr-only">
              Найти
            </button>
          </form>
          <div className="ml-auto flex items-center gap-5 md:ml-0">
            {isPending ? (
              <span className="text-muted">…</span>
            ) : (
              <>
                {session?.roles.includes('SELLER') ? (
                  <Link
                    to="/seller"
                    className="hidden text-sm font-bold text-muted no-underline hover:text-ink lg:inline"
                  >
                    Кабинет
                  </Link>
                ) : null}
                {isStaff(session?.roles) ? (
                  <Link
                    to="/admin"
                    className="hidden text-sm font-bold text-muted no-underline hover:text-ink lg:inline"
                  >
                    Админка
                  </Link>
                ) : null}
                <Link
                  to={session ? '/account/profile' : '/login'}
                  aria-label={session ? `Профиль: ${session.email}` : 'Войти'}
                  title={session ? session.email : 'Войти'}
                  className="text-ink no-underline hover:text-muted"
                >
                  <UserIcon />
                </Link>
                {session ? (
                  <Link
                    to="/account/notifications"
                    aria-label={
                      unseenNotifications > 0
                        ? `Уведомления: ${String(unseenNotifications)} непрочитанных`
                        : 'Уведомления'
                    }
                    title="Уведомления"
                    className="relative text-ink no-underline hover:text-muted"
                  >
                    <BellIcon />
                    {unseenNotifications > 0 ? (
                      <span className="absolute -right-2 -top-2 grid h-4 min-w-4 place-items-center rounded-full bg-signal-strong px-1 text-[10px] font-bold leading-none text-white">
                        {unseenNotifications}
                      </span>
                    ) : null}
                  </Link>
                ) : null}
                <Link
                  to="/cart"
                  aria-label={
                    cartCount > 0 ? `Корзина: ${String(cartCount)} товаров` : 'Корзина'
                  }
                  className="relative text-ink no-underline hover:text-muted"
                >
                  <CartIcon />
                  {cartCount > 0 ? (
                    <span className="absolute -right-2 -top-2 grid h-4 min-w-4 place-items-center rounded-full bg-signal-strong px-1 text-[10px] font-bold leading-none text-white">
                      {cartCount}
                    </span>
                  ) : null}
                </Link>
                {session ? (
                  <button
                    type="button"
                    className="hidden text-sm text-muted hover:text-ink md:inline"
                    onClick={() => {
                      logout.mutate(undefined, { onSuccess: () => void navigate('/') });
                    }}
                  >
                    Выйти
                  </button>
                ) : (
                  <Link
                    to="/register"
                    className="hidden rounded-btn border border-ink px-3 py-1.5 text-sm font-bold no-underline hover:bg-ink hover:text-paper sm:inline"
                  >
                    Регистрация
                  </Link>
                )}
              </>
            )}
          </div>
        </Container>

        <div className="border-t border-line">
          <nav
            aria-label="Категории"
            className="mx-auto flex max-w-[1240px] items-center gap-5 overflow-x-auto px-6 py-2.5 text-sm font-medium"
          >
            {nav.map((item) => (
              <Link
                key={item.slug}
                to={categoryPath(item.slug)}
                aria-current={currentCategory === item.slug ? 'page' : undefined}
                className={
                  currentCategory === item.slug
                    ? 'shrink-0 text-ink no-underline'
                    : 'shrink-0 text-muted no-underline hover:text-ink'
                }
              >
                {shortCategoryName(item)}
              </Link>
            ))}
            <Link
              to={categoriesPath()}
              className="ml-auto hidden shrink-0 text-muted no-underline hover:text-ink md:inline"
            >
              Все категории →
            </Link>
          </nav>
        </div>
      </header>

      <main id="main" tabIndex={-1} className="w-full flex-1 scroll-mt-28 focus:outline-none">
        <Container className="py-8">
          <Outlet />
        </Container>
      </main>

      <footer className="mt-16 border-t border-line">
        <Container className="flex flex-wrap items-center gap-x-8 gap-y-4 py-8">
          <div className="flex flex-col gap-1.5">
            <Logo />
            <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-muted">
              NOT FOR EVERYONE.
            </p>
          </div>
          <nav aria-label="Навигация в подвале" className="flex flex-wrap gap-x-6 gap-y-2 text-sm font-bold">
            <Link to={categoriesPath()} className={footerLinkClass}>
              Каталог
            </Link>
            <Link to="/new" className={footerLinkClass}>
              Новинки
            </Link>
            <Link to="/brands" className={footerLinkClass}>
              Бренды
            </Link>
            <Link to="/selects" className={footerLinkClass}>
              Подборки
            </Link>
            <Link to="/about" className={footerLinkClass}>
              О ARTIMA
            </Link>
            <Link to="/how-we-curate" className={footerLinkClass}>
              Как мы отбираем
            </Link>
            <Link to="/for-brands" className={footerLinkClass}>
              Для брендов
            </Link>
            <Link to="/help" className={footerLinkClass}>
              Помощь
            </Link>
            <Link to="/legal" className={footerLinkClass}>
              Правовое
            </Link>
            <Link to="/status" className={footerLinkClass}>
              Статус
            </Link>
            <Link to="/cart" className={footerLinkClass}>
              Корзина
            </Link>
          </nav>
          <p className="text-xs text-muted lg:ml-auto">© 2026 ARTIMA</p>
        </Container>
        <div className="border-t border-line">
          <Container className="py-4 text-xs text-muted">
            демо-стенд · оплата и доставка тестовые
          </Container>
        </div>
      </footer>

      <CookieConsent />
    </div>
  );
}

/** Slug раздела из адреса `/c/{category}[/{sub}]`: подсветка категории в шапке. */
function categorySlugOf(pathname: string): string | null {
  const segments = pathname.split('/').filter((segment) => segment.length > 0);
  if (segments[0] !== 'c' || !segments[1]) {
    return null;
  }
  return decodeURIComponent(segments[1]);
}

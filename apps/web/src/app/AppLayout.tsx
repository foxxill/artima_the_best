import type { FormEvent } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { useCart } from '../features/cart/queries';
import { shortCategoryName } from '../features/catalog/categories';
import { useCategories } from '../features/catalog/queries';
import { Logo } from '../ui/Logo';
import { useLogout, useSession } from './session';

const FALLBACK_NAV = [
  { slug: 'odezhda', name: 'Одежда и аксессуары' },
  { slug: 'dom', name: 'Дом и работа' },
  { slug: 'personalizaciya', name: 'Кастомизация' },
  { slug: 'povsednevnost', name: 'Повседневность' },
  { slug: 'kollektsionnoe', name: 'Коллекционное' },
] as const;

const navLinkClass = ({ isActive }: { isActive: boolean }): string =>
  isActive ? 'shrink-0 text-ink no-underline' : 'shrink-0 text-muted no-underline hover:text-ink';

const footerLinkClass = 'text-muted no-underline hover:text-ink';

export function AppLayout() {
  const { data: session, isPending } = useSession();
  const { data: cart } = useCart(Boolean(session));
  const cartCount = cart?.items.reduce((sum, item) => sum + item.qty, 0) ?? 0;
  const logout = useLogout();
  const navigate = useNavigate();
  const location = useLocation();
  const categories = useCategories();
  const nav = categories.data ?? FALLBACK_NAV;
  const currentQuery =
    location.pathname === '/' ? (new URLSearchParams(location.search).get('q') ?? '') : '';
  const currentCategory =
    location.pathname === '/'
      ? new URLSearchParams(location.search).get('category')
      : null;

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = String(new FormData(event.currentTarget).get('q') ?? '').trim();
    // Пустой запрос — обычный каталог: параметр в URL не тащим.
    void navigate(value.length > 0 ? `/?q=${encodeURIComponent(value)}` : '/');
  }

  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-40 border-b border-line bg-paper/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
          <Logo />

          <form
            key={location.search}
            role="search"
            onSubmit={submitSearch}
            className="order-3 flex w-full items-center gap-3 border-t border-line pt-2 sm:order-none sm:ml-auto sm:w-auto sm:border-0 sm:pt-0"
          >
            <input
              type="search"
              name="q"
              aria-label="Поиск товаров"
              placeholder="Что ищем?"
              defaultValue={currentQuery}
              className="w-full border-0 border-b border-line bg-transparent px-0 py-1 text-sm placeholder:text-muted focus:border-ink focus:outline-none sm:w-44 lg:w-64"
            />
            <button type="submit" className="label-micro shrink-0 hover:text-ink">
              Найти
            </button>
          </form>

          <div className="ml-auto flex items-center gap-4 text-sm sm:ml-0">
            {isPending ? (
              <span className="text-muted">…</span>
            ) : session ? (
              <>
                {session.roles.includes('SELLER') ? (
                  <Link to="/seller" className="hidden text-muted no-underline hover:text-ink lg:inline">
                    Кабинет
                  </Link>
                ) : null}
                <Link to="/profile" className="text-muted no-underline hover:text-ink">
                  <span className="sm:hidden">Профиль</span>
                  <span className="hidden max-w-36 truncate sm:inline">{session.email}</span>
                </Link>
                <Link to="/cart" className="no-underline">
                  Корзина
                  {cartCount > 0 ? (
                    <span className="ml-1 inline-flex min-w-5 justify-center bg-ink px-1 text-[11px] leading-5 text-paper">
                      {cartCount}
                    </span>
                  ) : null}
                </Link>
                <button
                  type="button"
                  className="hidden text-muted hover:text-ink sm:inline"
                  onClick={() => {
                    logout.mutate(undefined, { onSuccess: () => void navigate('/') });
                  }}
                >
                  Выйти
                </button>
              </>
            ) : (
              <>
                <Link to="/login" className="no-underline">
                  Войти
                </Link>
                <Link
                  to="/register"
                  className="hidden border border-ink px-3 py-1.5 no-underline hover:bg-ink hover:text-paper sm:inline"
                >
                  Регистрация
                </Link>
              </>
            )}
          </div>
        </div>

        <div className="border-t border-line">
          <nav
            aria-label="Категории"
            className="mx-auto flex max-w-6xl items-center gap-5 overflow-x-auto px-4 py-2 text-sm"
          >
            <NavLink to="/" end className={navLinkClass}>
              Новое
            </NavLink>
            {nav.map((item) => (
              <Link
                key={item.slug}
                to={`/?category=${item.slug}`}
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
              to="/seller"
              className="ml-auto hidden shrink-0 text-muted no-underline hover:text-ink md:inline"
            >
              Авторам
            </Link>
          </nav>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">
        <Outlet />
      </main>

      <footer className="mt-16 border-t border-line bg-paper">
        <div className="mx-auto grid max-w-6xl gap-8 px-4 py-10 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-2">
            <Logo />
            <p className="text-sm font-medium">Вещи с характером. Без компромиссов.</p>
            <p className="max-w-xs text-xs leading-5 text-muted">
              Отобранная витрина авторов: одежда, аксессуары, дом и коллекционное. Не масс-маркет.
            </p>
          </div>

          <nav aria-label="Каталог в подвале">
            <h2 className="label-micro">Каталог</h2>
            <ul className="mt-3 space-y-1.5 text-sm">
              <li>
                <Link to="/" className={footerLinkClass}>
                  Новое
                </Link>
              </li>
              {nav.map((item) => (
                <li key={item.slug}>
                  <Link to={`/?category=${item.slug}`} className={footerLinkClass}>
                    {item.name}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          <nav aria-label="Авторам">
            <h2 className="label-micro">Авторам</h2>
            <ul className="mt-3 space-y-1.5 text-sm">
              <li>
                <Link to="/seller" className={footerLinkClass}>
                  Кабинет мастера
                </Link>
              </li>
              <li>
                <Link to="/register" className={footerLinkClass}>
                  Регистрация
                </Link>
              </li>
              <li>
                <Link to="/login" className={footerLinkClass}>
                  Вход
                </Link>
              </li>
            </ul>
          </nav>

          <nav aria-label="Покупателям">
            <h2 className="label-micro">Покупателям</h2>
            <ul className="mt-3 space-y-1.5 text-sm">
              <li>
                <Link to="/cart" className={footerLinkClass}>
                  Корзина
                </Link>
              </li>
              <li>
                <Link to="/orders" className={footerLinkClass}>
                  Заказы
                </Link>
              </li>
              <li>
                <Link to="/profile" className={footerLinkClass}>
                  Профиль
                </Link>
              </li>
            </ul>
          </nav>
        </div>

        <div className="border-t border-line">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-4 text-xs text-muted">
            <span>© 2026 artima*</span>
            <span>демо-стенд · оплата и доставка тестовые</span>
          </div>
        </div>
      </footer>
    </div>
  );
}

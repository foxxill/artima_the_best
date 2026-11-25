import type { FormEvent } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { useCart } from '../features/cart/queries';
import { useLogout, useSession } from './session';

const navLinkClass = ({ isActive }: { isActive: boolean }): string =>
  isActive ? 'text-stone-900' : 'text-stone-500 hover:text-stone-900';

export function AppLayout() {
  const { data: session, isPending } = useSession();
  const { data: cart } = useCart(Boolean(session));
  const cartCount = cart?.items.reduce((sum, item) => sum + item.qty, 0) ?? 0;
  const logout = useLogout();
  const navigate = useNavigate();
  const location = useLocation();
  const currentQuery =
    location.pathname === '/' ? (new URLSearchParams(location.search).get('q') ?? '') : '';

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = String(new FormData(event.currentTarget).get('q') ?? '').trim();
    // Пустой запрос — обычный каталог: параметр в URL не тащим.
    void navigate(value.length > 0 ? `/?q=${encodeURIComponent(value)}` : '/');
  }

  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b border-stone-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-4 px-4 py-3">
          <Link to="/" className="text-lg font-semibold tracking-tight no-underline">
            Art Shop
          </Link>

          <nav className="flex items-center gap-4 text-sm">
            <NavLink to="/" end className={navLinkClass}>
              Каталог
            </NavLink>
            <NavLink to="/seller" className={navLinkClass}>
              Кабинет мастера
            </NavLink>
            {session ? (
              <>
                <NavLink to="/cart" className={navLinkClass}>
                  Корзина{cartCount > 0 ? ` · ${String(cartCount)}` : ''}
                </NavLink>
                <NavLink to="/orders" className={navLinkClass}>
                  Заказы
                </NavLink>
              </>
            ) : null}
          </nav>

          <form
            key={location.search}
            role="search"
            onSubmit={submitSearch}
            className="flex items-center gap-2"
          >
            <input
              type="search"
              name="q"
              aria-label="Поиск товаров"
              placeholder="Найти товар…"
              defaultValue={currentQuery}
              className="w-40 rounded-md border border-stone-300 px-2 py-1 text-sm sm:w-56"
            />
            <button
              type="submit"
              className="rounded-md border border-stone-300 px-3 py-1.5 text-sm text-stone-700 hover:bg-stone-100"
            >
              Найти
            </button>
          </form>

          <div className="ml-auto flex items-center gap-4 text-sm">
            {isPending ? (
              <span className="text-stone-400">…</span>
            ) : session ? (
              <>
                <Link to="/profile" className="no-underline text-stone-500 hover:text-stone-900">
                  {session.email}
                </Link>
                <button
                  type="button"
                  className="rounded-md border border-stone-300 px-3 py-1.5 text-stone-700 hover:bg-stone-100"
                  onClick={() => {
                    logout.mutate(undefined, { onSuccess: () => void navigate('/') });
                  }}
                >
                  Выйти
                </button>
              </>
            ) : (
              <Link to="/login" className="no-underline">
                Войти
              </Link>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">
        <Outlet />
      </main>

      <footer className="border-t border-stone-200 bg-white">
        <div className="mx-auto max-w-6xl px-4 py-4 text-xs text-stone-500">
          MVP: каталог с поиском, корзина, оформление заказа, кабинет мастера и профиль.
        </div>
      </footer>
    </div>
  );
}

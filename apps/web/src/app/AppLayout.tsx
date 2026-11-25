import { Link, NavLink, Outlet, useNavigate } from 'react-router';
import { useLogout, useSession } from './session';

const navLinkClass = ({ isActive }: { isActive: boolean }): string =>
  isActive ? 'text-stone-900' : 'text-stone-500 hover:text-stone-900';

export function AppLayout() {
  const { data: session, isPending } = useSession();
  const logout = useLogout();
  const navigate = useNavigate();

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
          </nav>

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
          MVP: каталог, кабинет мастера и профиль. Корзина и заказы появятся на следующих этапах.
        </div>
      </footer>
    </div>
  );
}

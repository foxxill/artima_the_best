import { useEffect, useId, useRef } from 'react';
import { Link } from 'react-router';
import { brandPath, categoriesPath, productPath } from '../../app/paths';
import { formatMinor } from '../../lib/money';
import { buttonClass } from '../../ui/Button';
import { useCart } from './queries';

interface MiniCartDrawerProps {
  readonly open: boolean;
  readonly onClose: () => void;
}

/**
 * Mini-cart (`NAV-04`, этап 6.1): выдвижная панель из шапки. Группировка по брендам,
 * подитоги, предупреждение о разделении заказа (`CRT-07`) и переход к корзине.
 * Доступность: `role="dialog"`, Escape закрывает, Tab зациклен, фокус возвращается.
 */
export function MiniCartDrawer({ open, onClose }: MiniCartDrawerProps) {
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);
  const cart = useCart(open);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open) {
      return;
    }
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeRef.current?.focus();

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCloseRef.current();
        return;
      }
      if (event.key !== 'Tab' || !panelRef.current) {
        return;
      }
      const focusable = Array.from(
        panelRef.current.querySelectorAll<HTMLElement>('a[href], button:not([disabled])'),
      );
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (!first || !last) {
        return;
      }
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      previous?.focus();
    };
  }, [open]);

  if (!open) {
    return null;
  }

  const data = cart.data;
  const empty = !data || data.items.length === 0;
  const blocked = Boolean(data && (data.hasUnavailable || data.requiresPriceConfirmation));

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-ink/40"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="flex h-full w-full max-w-md flex-col bg-paper shadow-xl"
      >
        <header className="flex items-center justify-between border-b border-line px-5 py-4">
          <h2
            id={titleId}
            className="font-display text-lg font-extrabold uppercase tracking-[-0.02em]"
          >
            Корзина
          </h2>
          <button
            ref={closeRef}
            type="button"
            aria-label="Закрыть корзину"
            onClick={onClose}
            className="rounded-card border border-line px-2 py-1 text-sm text-ink hover:bg-line/30"
          >
            ✕
          </button>
        </header>

        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {cart.isPending ? <p className="text-sm text-muted">Загружаем корзину…</p> : null}
          {cart.error ? (
            <p className="text-sm text-signal-strong">Не удалось загрузить корзину.</p>
          ) : null}

          {empty && !cart.isPending ? (
            <div className="space-y-3 text-sm text-muted">
              <p>Корзина пуста.</p>
              <Link to={categoriesPath()} onClick={onClose} className={buttonClass('outline', 'sm')}>
                Перейти в каталог
              </Link>
            </div>
          ) : null}

          {data?.ordersWarning ? (
            <p
              role="status"
              className="rounded-card border border-status-pending-border bg-status-pending-bg px-3 py-2 text-xs text-status-pending-text"
            >
              {data.ordersWarning}
            </p>
          ) : null}

          {data?.requiresPriceConfirmation ? (
            <p
              role="status"
              className="rounded-card border border-status-pending-border bg-status-pending-bg px-3 py-2 text-xs text-status-pending-text"
            >
              Цена изменилась — подтвердите её в корзине.
            </p>
          ) : null}

          {data?.groups.map((group) => (
            <section key={group.shopId} className="space-y-2">
              <header className="flex items-baseline justify-between gap-2">
                <h3 className="text-sm font-bold">
                  {group.shopSlug ? (
                    <Link to={brandPath(group.shopSlug)} onClick={onClose} className="no-underline">
                      {group.shopName}
                    </Link>
                  ) : (
                    (group.shopName ?? 'Бренд недоступен')
                  )}
                </h3>
                <span className="text-xs text-muted">{formatMinor(group.itemsTotalMinor)}</span>
              </header>
              <ul className="space-y-2">
                {group.items.map((item) => (
                  <li key={item.id} className="flex gap-3">
                    <div className="h-14 w-14 shrink-0 overflow-hidden rounded-card bg-line/40">
                      {item.coverUrl ? (
                        <img
                          src={item.coverUrl}
                          alt={item.title}
                          width={112}
                          height={112}
                          loading="lazy"
                          decoding="async"
                          className="h-full w-full object-cover"
                        />
                      ) : null}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">
                        {item.isAvailable && item.shopSlug && item.productSlug ? (
                          <Link
                            to={productPath(item.productSlug, item.productId)}
                            onClick={onClose}
                            className="no-underline"
                          >
                            {item.title}
                          </Link>
                        ) : (
                          item.title
                        )}
                      </p>
                      <p className="text-xs text-muted">
                        {item.variantTitle} · {item.qty} шт.
                      </p>
                      {!item.isAvailable ? (
                        <p className="text-xs text-signal-strong">Недоступен</p>
                      ) : null}
                    </div>
                    <div className="text-right text-sm font-medium">
                      {formatMinor(item.priceMinorSnapshot * item.qty)}
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>

        {data && !empty ? (
          <footer className="space-y-3 border-t border-line px-5 py-4">
            <div className="flex items-baseline justify-between">
              <span className="text-sm text-muted">Итого</span>
              <span className="text-lg font-semibold">{formatMinor(data.itemsTotalMinor)}</span>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link to="/cart" onClick={onClose} className={buttonClass('outline', 'sm')}>
                Перейти в корзину
              </Link>
              {blocked ? (
                <span
                  aria-disabled="true"
                  className={buttonClass('primary', 'sm', 'pointer-events-none opacity-50')}
                >
                  Оформить заказ
                </span>
              ) : (
                <Link to="/checkout" onClick={onClose} className={buttonClass('primary', 'sm')}>
                  Оформить заказ
                </Link>
              )}
            </div>
          </footer>
        ) : null}
      </div>
    </div>
  );
}

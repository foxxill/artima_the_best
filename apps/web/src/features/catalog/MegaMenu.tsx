import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import type { Category } from '../../api/types';
import { categoriesPath, categoryPath, subcategoryPath } from '../../app/paths';
import { useCategories, useCategoryCounts } from './queries';

/**
 * Мега-меню категорий (`NAV-01`, этап 4.2): дерево из таксономии, пустые подкатегории
 * скрыты по счётчикам листинга. Кнопка с `aria-expanded`, закрытие по Escape, клику
 * вне панели и переходу по ссылке; фокус возвращается на кнопку.
 */
export function MegaMenu() {
  const [open, setOpen] = useState(false);
  const categories = useCategories();
  const counts = useCategoryCounts();
  const containerRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    const onPointerDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onPointerDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onPointerDown);
    };
  }, [open]);

  const tree = categories.data ?? [];
  const countBySlug = counts.data;
  // Пока счётчиков нет (загрузка или ошибка), дерево показывается целиком.
  const isVisible = (node: Category): boolean =>
    countBySlug === undefined || (countBySlug.get(node.slug) ?? 0) > 0;
  const roots = tree.filter(isVisible);
  const close = () => setOpen(false);

  return (
    <div ref={containerRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={open}
        aria-controls="mega-menu"
        onClick={() => setOpen((value) => !value)}
        className="text-sm font-bold text-muted hover:text-ink"
      >
        Каталог
      </button>
      {open ? (
        <div
          id="mega-menu"
          className="absolute left-0 top-full z-50 mt-3 w-[min(72rem,calc(100vw-3rem))] border border-line bg-paper p-6 shadow-xl"
        >
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {roots.map((root) => {
              const children = root.children.filter(isVisible);
              return (
                <section key={root.id} aria-label={root.name}>
                  <Link
                    to={categoryPath(root.slug)}
                    onClick={close}
                    className="font-display text-sm font-extrabold uppercase tracking-[-0.02em] text-ink no-underline hover:underline"
                  >
                    {root.name}
                  </Link>
                  {children.length > 0 ? (
                    <ul className="mt-2 space-y-1 text-sm">
                      {children.map((child) => (
                        <li key={child.id}>
                          <Link
                            to={subcategoryPath(root.slug, child.slug)}
                            onClick={close}
                            className="text-muted no-underline hover:text-ink"
                          >
                            {child.name}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </section>
              );
            })}
          </div>
          <Link
            to={categoriesPath()}
            onClick={close}
            className="mt-6 inline-block text-sm text-muted no-underline hover:text-ink"
          >
            Все категории →
          </Link>
        </div>
      ) : null}
    </div>
  );
}

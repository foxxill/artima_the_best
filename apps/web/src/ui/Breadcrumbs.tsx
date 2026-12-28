import { Link } from 'react-router';

export interface BreadcrumbItem {
  readonly label: string;
  /** `to` нет у текущей страницы: она последняя и помечена `aria-current="page"`. */
  readonly to?: string;
}

/**
 * Хлебные крошки (`NAV-07`, этап 4.1): `<nav>` с `aria-label` и упорядоченным списком,
 * последний элемент — текущая страница. Клавиатурная навигация — обычные ссылки.
 */
export function Breadcrumbs({ items }: { readonly items: readonly BreadcrumbItem[] }) {
  return (
    <nav aria-label="Хлебные крошки" className="text-sm text-muted">
      <ol className="flex flex-wrap items-center gap-x-2 gap-y-1">
        {items.map((item, index) => {
          const last = index === items.length - 1;
          return (
            <li key={`${item.label}-${String(index)}`} className="flex items-center gap-2">
              {item.to && !last ? (
                <Link to={item.to} className="no-underline hover:underline">
                  {item.label}
                </Link>
              ) : (
                <span aria-current={last ? 'page' : undefined} className={last ? 'text-ink' : ''}>
                  {item.label}
                </span>
              )}
              {last ? null : <span aria-hidden="true">/</span>}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
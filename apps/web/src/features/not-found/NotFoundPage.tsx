import { Link } from 'react-router';
import { EmptyState } from '../../ui/PageState';

export function NotFoundPage() {
  return (
    <div className="mx-auto max-w-md space-y-4 py-10 text-center">
      <h1 className="font-display text-3xl font-semibold tracking-tight">404</h1>
      <EmptyState>Такой страницы нет — возможно, товар снят с публикации.</EmptyState>
      <p>
        <Link to="/catalog">← В каталог</Link>
      </p>
    </div>
  );
}

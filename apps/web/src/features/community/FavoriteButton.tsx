import { useLocation, useNavigate } from 'react-router';
import { useSession } from '../../app/session';
import { HeartIcon } from '../../ui/icons';
import { useFavoriteIds, useToggleFavorite } from './queries';

interface FavoriteButtonProps {
  readonly productId: string;
  /** На странице товара показываем подпись, в плитке — только иконку. */
  readonly withLabel?: boolean;
  readonly className?: string;
}

/**
 * Сердечко избранного (этап 8 «Демо v1»): гость уходит на вход с возвратом,
 * вошедший переключает товар идемпотентным `PUT`/`DELETE`.
 */
export function FavoriteButton({
  productId,
  withLabel = false,
  className = '',
}: FavoriteButtonProps) {
  const session = useSession();
  const favoriteIds = useFavoriteIds();
  const toggle = useToggleFavorite();
  const navigate = useNavigate();
  const location = useLocation();
  const favorite = session.data != null && favoriteIds.has(productId);

  async function handleClick() {
    if (!session.data) {
      void navigate('/login', {
        state: { from: `${location.pathname}${location.search}` },
      });
      return;
    }
    try {
      await toggle.mutateAsync({ productId, favorite: !favorite });
    } catch {
      // Кэш инвалидируется в `onSettled`: сердечко вернётся к фактическому состоянию.
    }
  }

  const label = favorite
    ? withLabel
      ? 'В избранном'
      : 'Убрать из избранного'
    : 'В избранное';
  const base = withLabel
    ? 'inline-flex items-center gap-2 rounded-full border px-4 py-2 text-sm transition-colors'
    : 'inline-flex h-8 w-8 items-center justify-center rounded-full border transition-colors';
  const tone = favorite
    ? 'border-signal bg-white text-signal-strong'
    : 'border-line bg-white/90 text-ink hover:border-ink';

  return (
    <button
      type="button"
      aria-label={withLabel ? undefined : label}
      aria-pressed={favorite}
      title={withLabel ? undefined : label}
      disabled={toggle.isPending || session.isPending}
      onClick={() => void handleClick()}
      className={`${base} ${tone} ${className}`.trim()}
    >
      <HeartIcon filled={favorite} className="h-4 w-4" />
      {withLabel ? <span>{label}</span> : null}
    </button>
  );
}

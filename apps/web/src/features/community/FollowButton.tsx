import { useLocation, useNavigate } from 'react-router';
import { useSession } from '../../app/session';
import { useFollows, useToggleFollow } from './queries';

interface FollowButtonProps {
  readonly shopId: string;
  readonly className?: string;
}

/**
 * Подписка на бренд (этап 8 «Демо v1»): подписи на витрине бренда и в списке
 * подписок. Гость уходит на вход, вошедший переключает подписку.
 */
export function FollowButton({ shopId, className = '' }: FollowButtonProps) {
  const session = useSession();
  const follows = useFollows();
  const toggle = useToggleFollow();
  const navigate = useNavigate();
  const location = useLocation();
  const following =
    session.data != null && (follows.data?.shops ?? []).some((shop) => shop.id === shopId);

  async function handleClick() {
    if (!session.data) {
      void navigate('/login', {
        state: { from: `${location.pathname}${location.search}` },
      });
      return;
    }
    try {
      await toggle.mutateAsync({ shopId, following: !following });
    } catch {
      // Кэш инвалидируется в `onSettled`: подпись вернётся к фактическому состоянию.
    }
  }

  const tone = following
    ? 'border-ink bg-ink text-paper hover:bg-ink/90'
    : 'border-line bg-white/60 text-ink hover:border-ink';

  return (
    <button
      type="button"
      aria-pressed={following}
      disabled={toggle.isPending || session.isPending}
      onClick={() => void handleClick()}
      className={`rounded-full border px-4 py-2 text-sm transition-colors disabled:opacity-60 ${tone} ${className}`.trim()}
    >
      {toggle.isPending ? 'Сохраняем…' : following ? 'Вы подписаны' : 'Подписаться'}
    </button>
  );
}

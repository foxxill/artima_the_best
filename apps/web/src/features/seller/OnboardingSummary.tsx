import { Link } from 'react-router';
import type { OnboardingView } from '../../api/types';
import { ErrorBox } from '../../ui/PageState';

/**
 * Сводка онбординга на обзоре бренда (этап 3.3, `STU-02`): прогресс чек-листа
 * и переход к экрану запуска.
 */
export function OnboardingSummary({
  onboarding,
  error,
}: {
  readonly onboarding: OnboardingView | undefined;
  readonly error: unknown;
}) {
  if (error) {
    return <ErrorBox error={error} />;
  }
  if (!onboarding) {
    return null;
  }

  const { progress, blockers, goLiveRequestedAt } = onboarding;
  const hint = goLiveRequestedAt
    ? 'Заявка на запуск отправлена.'
    : blockers.length > 0
      ? `Осталось обязательных шагов: ${blockers.length}.`
      : 'Обязательные шаги закрыты — можно отправлять на запуск.';

  return (
    <section className="rounded-card border border-line bg-paper p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="label-micro">Запуск бренда</p>
          <p className="mt-1 text-sm">{hint}</p>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-sm text-muted">
            {progress.done} из {progress.total} · {progress.percent}%
          </span>
          <Link
            to="/seller/onboarding"
            className="text-sm font-bold underline underline-offset-4 hover:text-signal-strong"
          >
            Открыть чек-лист
          </Link>
        </div>
      </div>
      <div
        role="progressbar"
        aria-label="Прогресс онбординга"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={progress.percent}
        className="mt-3 h-2 overflow-hidden rounded-full bg-card"
      >
        <div className="h-full bg-ink" style={{ width: `${progress.percent}%` }} />
      </div>
    </section>
  );
}

import { useState } from 'react';
import { Link } from 'react-router';
import type { OnboardingStep, OnboardingStepCode } from '../../api/types';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { ErrorBox, PageLoading } from '../../ui/PageState';
import { SellerNav } from './SellerNav';
import { useOnboarding, useRequestGoLive } from './queries';

/** Куда ведёт незакрытый шаг чек-листа. */
const STEP_LINK: Readonly<Partial<Record<OnboardingStepCode, { to: string; label: string }>>> = {
  AGREEMENT: { to: '/seller/documents', label: 'Открыть документы' },
  VERIFICATION: { to: '/seller/verification', label: 'Открыть верификацию' },
  BRAND_SPACE: { to: '/seller', label: 'Заполнить Brand Space' },
  DELIVERY: { to: '/seller', label: 'Настроить доставку' },
  POLICIES: { to: '/seller', label: 'Задать политики' },
  PRODUCTS: { to: '/seller', label: 'Добавить товары' },
};

/** Шаги, которые появятся на следующих этапах: вместо ссылки — пояснение. */
const STEP_HINT: Readonly<Partial<Record<OnboardingStepCode, string>>> = {
  PAYOUTS: 'Скоро: выплаты подключатся вместе с финансовым кабинетом',
  TWO_FACTOR: 'Скоро: двухфакторная защита появится в настройках безопасности',
};

/**
 * Запуск бренда (этап 3.3, `STU-02`): чек-лист из девяти шагов с прогрессом,
 * блокерами и кнопкой «Отправить на запуск» (`STF-06`).
 */
export function OnboardingPage() {
  const onboarding = useOnboarding();
  const goLive = useRequestGoLive();
  const [error, setError] = useState<unknown>(null);

  if (onboarding.isPending) {
    return <PageLoading />;
  }
  if (onboarding.error) {
    return <ErrorBox error={onboarding.error} />;
  }

  const view = onboarding.data;
  const blockerTitles = view.steps
    .filter((step) => view.blockers.includes(step.code as OnboardingStepCode))
    .map((step) => step.title);

  async function submitGoLive(): Promise<void> {
    setError(null);
    try {
      await goLive.mutateAsync();
    } catch (submitError) {
      setError(submitError);
    }
  }

  return (
    <section className="space-y-6">
      <SellerNav />
      <div>
        <h2 className="font-display text-xl font-extrabold uppercase tracking-[-0.02em]">
          Запуск бренда
        </h2>
        <p className="mt-1 text-sm text-muted">
          Чек-лист до первой продажи: договор, верификация, витрина, доставка, политики и товары.
        </p>
      </div>

      <div className="rounded-card border border-line bg-paper p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <span className="label-micro">Прогресс</span>
          <span className="text-sm text-muted">
            {view.progress.done} из {view.progress.total} · {view.progress.percent}%
          </span>
        </div>
        <div
          role="progressbar"
          aria-label="Прогресс онбординга"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={view.progress.percent}
          className="mt-2 h-2 overflow-hidden rounded-full bg-card"
        >
          <div className="h-full bg-ink" style={{ width: `${view.progress.percent}%` }} />
        </div>
        {blockerTitles.length > 0 ? (
          <p className="mt-3 text-sm text-signal-strong">
            Для запуска осталось: {blockerTitles.join(', ')}.
          </p>
        ) : null}
      </div>

      <ol className="space-y-2">
        {view.steps.map((step, index) => (
          <StepItem key={step.code} step={step} index={index} />
        ))}
      </ol>

      {error ? <ErrorBox error={error} /> : null}

      <div className="rounded-card border border-line bg-paper p-5">
        {view.goLiveRequestedAt ? (
          <p className="text-sm">
            Заявка на запуск отправлена{' '}
            {new Date(view.goLiveRequestedAt).toLocaleString('ru-RU')}. Бренд открыт для продаж.
          </p>
        ) : (
          <>
            <p className="text-sm text-muted">
              Запуск доступен, когда договор принят и верификация пройдена.
            </p>
            <Button
              className="mt-3"
              disabled={!view.canGoLive || goLive.isPending}
              onClick={() => void submitGoLive()}
            >
              {goLive.isPending ? 'Отправляем…' : 'Отправить на запуск'}
            </Button>
          </>
        )}
      </div>
    </section>
  );
}

function StepItem({
  step,
  index,
}: {
  readonly step: OnboardingStep;
  readonly index: number;
}) {
  const code = step.code as OnboardingStepCode;
  const link = STEP_LINK[code];
  const hint = STEP_HINT[code];
  const done = step.status === 'DONE';

  return (
    <li className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-line bg-paper px-4 py-3">
      <div className="flex items-start gap-3">
        <span className="text-xs text-muted">{index + 1}.</span>
        <div>
          <p className={done ? 'font-medium line-through' : 'font-medium'}>{step.title}</p>
          {!done && hint ? <p className="text-xs text-muted">{hint}</p> : null}
        </div>
      </div>
      <div className="flex items-center gap-3">
        {done ? <Badge tone="outline">выполнено</Badge> : <Badge tone="signal">ждёт</Badge>}
        {!done && link ? (
          <Link
            to={link.to}
            className="text-sm font-bold underline underline-offset-4 hover:text-signal-strong"
          >
            {link.label}
          </Link>
        ) : null}
      </div>
    </li>
  );
}

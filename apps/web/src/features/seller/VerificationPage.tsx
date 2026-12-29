import { useState } from 'react';
import { Link } from 'react-router';
import type {
  OnboardingVerification,
  VerificationDocumentStatus,
  VerificationStatus,
} from '../../api/types';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { ErrorBox, PageLoading } from '../../ui/PageState';
import { SellerNav } from './SellerNav';
import { useOnboarding, useRefreshVerification, useStartVerification } from './queries';

const STATUS_LABEL: Readonly<Record<VerificationStatus, string>> = {
  PENDING: 'на проверке',
  VERIFIED: 'подтверждена',
  REJECTED: 'отклонена',
};

const DOCUMENT_STATUS_LABEL: Readonly<Record<VerificationDocumentStatus, string>> = {
  REQUIRED: 'нужен документ',
  UPLOADED: 'загружен',
  ACCEPTED: 'принят',
  REJECTED: 'отклонён',
};

/**
 * Верификация бренда (этап 3.3, `STU-03`): статус KYC/KYB, требуемые документы и
 * сроки. Провайдер — заглушка `ST-03` до решения `D-09`, тестовый режим помечен.
 */
export function VerificationPage() {
  const onboarding = useOnboarding();
  const start = useStartVerification();
  const refresh = useRefreshVerification();
  const [error, setError] = useState<unknown>(null);

  if (onboarding.isPending) {
    return <PageLoading />;
  }
  if (onboarding.error) {
    return <ErrorBox error={onboarding.error} />;
  }

  const verification = onboarding.data.verification;

  async function run(command: () => Promise<unknown>): Promise<void> {
    setError(null);
    try {
      await command();
    } catch (commandError) {
      setError(commandError);
    }
  }

  return (
    <section className="space-y-6">
      <SellerNav />
      <div>
        <h2 className="font-display text-xl font-extrabold uppercase tracking-[-0.02em]">
          Верификация бренда
        </h2>
        <p className="mt-1 text-sm text-muted">
          KYC/KYB: подтверждение личности и регистрационных данных. Без пройденной проверки
          запуск продаж недоступен.
        </p>
      </div>

      {error ? <ErrorBox error={error} /> : null}

      {verification === null ? (
        <div className="rounded-card border border-line bg-paper p-5">
          <p className="text-sm text-muted">
            Проверка ещё не начата. После старта здесь появятся список документов и статус.
          </p>
          <Button
            className="mt-3"
            disabled={start.isPending}
            onClick={() => void run(() => start.mutateAsync())}
          >
            {start.isPending ? 'Отправляем…' : 'Начать проверку'}
          </Button>
        </div>
      ) : (
        <VerificationDetails
          verification={verification}
          pending={refresh.isPending}
          onRefresh={(action) => run(() => refresh.mutateAsync(action))}
        />
      )}

      <p className="text-sm text-muted">
        Договор продавца и его версии — в разделе{' '}
        <Link
          to="/seller/documents"
          className="font-bold underline underline-offset-4 hover:text-signal-strong"
        >
          «Документы»
        </Link>
        .
      </p>
    </section>
  );
}

function VerificationDetails({
  verification,
  pending,
  onRefresh,
}: {
  readonly verification: OnboardingVerification;
  readonly pending: boolean;
  readonly onRefresh: (action?: 'approve' | 'decline') => Promise<void>;
}) {
  const testMode = verification.provider === 'fake';
  const awaitingDecision = verification.mode === 'manual' && verification.status === 'PENDING';

  return (
    <div className="space-y-4">
      <div className="rounded-card border border-line bg-paper p-5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="label-micro">Статус проверки</span>
          <Badge tone={verification.status === 'VERIFIED' ? 'ink' : 'outline'}>
            {STATUS_LABEL[verification.status]}
          </Badge>
          {testMode ? <Badge tone="signal">тестовый режим</Badge> : null}
        </div>
        <p className="mt-2 text-sm text-muted">
          Начата {new Date(verification.startedAt).toLocaleString('ru-RU')}
          {verification.reviewedAt
            ? ` · решение ${new Date(verification.reviewedAt).toLocaleString('ru-RU')}`
            : ''}
        </p>
        {testMode ? (
          <p className="mt-2 text-sm text-muted">
            Проверку выполняет заглушка KYC (ST-03): документы не проверяются, статус меняется
            вручную до подключения провайдера.
          </p>
        ) : null}

        <ul className="mt-4 space-y-2">
          {verification.documents.map((document) => (
            <li
              key={document.code}
              className="flex flex-wrap items-center justify-between gap-2 rounded-card border border-line px-3 py-2 text-sm"
            >
              <span>{document.title}</span>
              <span className="text-xs text-muted">{DOCUMENT_STATUS_LABEL[document.status]}</span>
            </li>
          ))}
        </ul>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" disabled={pending} onClick={() => void onRefresh()}>
            {pending ? 'Обновляем…' : 'Обновить статус'}
          </Button>
          {verification.status === 'VERIFIED' ? (
            <Link
              to="/seller/onboarding"
              className="text-sm font-bold underline underline-offset-4 hover:text-signal-strong"
            >
              К чек-листу запуска
            </Link>
          ) : null}
        </div>
      </div>

      {awaitingDecision ? (
        <div className="rounded-card border border-dashed border-line bg-white/60 p-5">
          <p className="label-micro">Тестовый режим: решение провайдера</p>
          <p className="mt-1 text-sm text-muted">
            В ручном режиме заглушка ждёт решения. В продакшене его принимает провайдер
            верификации, здесь — кнопки ниже.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button size="sm" disabled={pending} onClick={() => void onRefresh('approve')}>
              Подтвердить (тест)
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={pending}
              onClick={() => void onRefresh('decline')}
            >
              Отклонить (тест)
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

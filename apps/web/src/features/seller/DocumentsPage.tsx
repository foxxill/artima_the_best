import { useState } from 'react';
import { Link } from 'react-router';
import type { AgreementDocumentView } from '../../api/types';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { ErrorBox, PageLoading } from '../../ui/PageState';
import { SellerNav } from './SellerNav';
import { useAcceptAgreement, useOnboarding } from './queries';

/**
 * Документы бренда (этап 3.3, `STU-33`): договор продавца, его версии и принятые
 * обновления. Новая версия снова открывает шаг `AGREEMENT` в чек-листе запуска.
 */
export function DocumentsPage() {
  const onboarding = useOnboarding();
  const accept = useAcceptAgreement();
  const [error, setError] = useState<unknown>(null);

  if (onboarding.isPending) {
    return <PageLoading />;
  }
  if (onboarding.error) {
    return <ErrorBox error={onboarding.error} />;
  }

  const { documents, agreement } = onboarding.data;

  async function acceptVersion(version: string): Promise<void> {
    setError(null);
    try {
      await accept.mutateAsync(version);
    } catch (acceptError) {
      setError(acceptError);
    }
  }

  return (
    <section className="space-y-6">
      <SellerNav />
      <div>
        <h2 className="font-display text-xl font-extrabold uppercase tracking-[-0.02em]">
          Документы
        </h2>
        <p className="mt-1 text-sm text-muted">
          Договор продавца и его версии. Принятие фиксируется с датой и автором.
        </p>
      </div>

      {error ? <ErrorBox error={error} /> : null}

      {documents.length === 0 ? (
        <p className="text-sm text-muted">Действующих документов пока нет.</p>
      ) : (
        <ul className="space-y-3">
          {documents.map((document) => (
            <DocumentItem
              key={document.id}
              document={document}
              current={document.version === agreement.currentVersion}
              pending={accept.isPending}
              onAccept={() => acceptVersion(document.version)}
            />
          ))}
        </ul>
      )}

      <p className="text-sm text-muted">
        Статус проверки KYC/KYB — в разделе{' '}
        <Link
          to="/seller/verification"
          className="font-bold underline underline-offset-4 hover:text-signal-strong"
        >
          «Верификация»
        </Link>
        .
      </p>
    </section>
  );
}

function DocumentItem({
  document,
  current,
  pending,
  onAccept,
}: {
  readonly document: AgreementDocumentView;
  readonly current: boolean;
  readonly pending: boolean;
  readonly onAccept: () => Promise<void>;
}) {
  return (
    <li className="rounded-card border border-line bg-paper p-5">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="font-medium">{document.title}</h3>
        <Badge tone="outline">версия {document.version}</Badge>
        {document.isDraft ? <Badge tone="signal">проект</Badge> : null}
        {current ? <Badge tone="ink">действующая</Badge> : null}
      </div>
      <p className="mt-1 text-xs text-muted">
        Опубликована {new Date(document.publishedAt).toLocaleDateString('ru-RU')}
        {document.acceptedAt
          ? ` · принята ${new Date(document.acceptedAt).toLocaleString('ru-RU')}`
          : ''}
      </p>
      {document.isDraft ? (
        <p className="mt-2 text-sm text-muted">
          Текст — проект до юридического утверждения (D-03).
        </p>
      ) : null}
      <details className="mt-3 text-sm">
        <summary className="cursor-pointer font-medium">Текст документа</summary>
        <p className="mt-2 whitespace-pre-line">{document.body}</p>
      </details>
      {document.acceptedAt ? null : (
        <Button className="mt-3" size="sm" disabled={pending} onClick={() => void onAccept()}>
          {pending ? 'Принимаем…' : 'Принять версию'}
        </Button>
      )}
    </li>
  );
}

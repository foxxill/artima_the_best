import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router';
import { ApiError } from '../../api/client';
import { getPublicApplication } from '../../api/shops';
import type { ApplicationMessageAuthor } from '../../api/types';
import { EmptyState, ErrorBox, PageLoading } from '../../ui/PageState';
import { APPLICATION_STAGE_LABEL } from '../seller/labels';

const AUTHOR_LABEL: Readonly<Record<ApplicationMessageAuthor, string>> = {
  APPLICANT: 'Заявитель',
  CURATOR: 'Куратор ARTIMA',
  SYSTEM: 'Система',
};

/**
 * Публичный статус заявки по токену из письма (PUB-26, этап 3.1): вход не нужен.
 * Неизвестный токен — `404 APPLICATION_TOKEN_INVALID`.
 */
export function PublicApplicationPage() {
  const { token = '' } = useParams<{ token: string }>();
  const application = useQuery({
    queryKey: ['public-application', token],
    queryFn: () => getPublicApplication(token),
    enabled: token !== '',
    retry: false,
  });

  if (application.isPending) {
    return <PageLoading />;
  }
  if (application.error) {
    if (application.error instanceof ApiError && application.error.status === 404) {
      return <ApplicationMissing />;
    }
    return <ErrorBox error={application.error} />;
  }

  const data = application.data;

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <header className="space-y-2">
        <p className="label-micro">Заявка бренда</p>
        <h1 className="font-display text-3xl font-extrabold tracking-[-0.03em]">
          {data.brandName ?? 'Заявка в ARTIMA'}
        </h1>
        <p className="text-sm text-muted">
          Статус: {APPLICATION_STAGE_LABEL[data.stage]}
          {data.submittedAt
            ? ` · подана ${new Date(data.submittedAt).toLocaleDateString('ru-RU')}`
            : ''}
        </p>
      </header>

      {data.reviewMessage ? (
        <section className="rounded-card border border-line bg-paper p-4 text-sm">
          <h2 className="label-micro">Сообщение куратора</h2>
          <p className="mt-2 whitespace-pre-line">{data.reviewMessage}</p>
        </section>
      ) : null}

      {data.waitlistReason ? (
        <section className="rounded-card border border-line bg-paper p-4 text-sm">
          <h2 className="label-micro">Лист ожидания</h2>
          <p className="mt-2 whitespace-pre-line">{data.waitlistReason}</p>
        </section>
      ) : null}

      {data.reapplyAfter ? (
        <p className="text-sm text-muted">
          Повторная подача доступна с {new Date(data.reapplyAfter).toLocaleDateString('ru-RU')}.
        </p>
      ) : null}

      <section className="space-y-2">
        <h2 className="label-micro">Переписка</h2>
        {data.messages.length === 0 ? (
          <EmptyState>Сообщений пока нет.</EmptyState>
        ) : (
          <ul className="space-y-2">
            {data.messages.map((message) => (
              <li
                key={message.id}
                className="rounded-card border border-line bg-paper px-3 py-2 text-sm"
              >
                <p className="text-xs text-muted">
                  {AUTHOR_LABEL[message.authorRole]} ·{' '}
                  {new Date(message.createdAt).toLocaleString('ru-RU')}
                </p>
                <p className="whitespace-pre-line">{message.body}</p>
              </li>
            ))}
          </ul>
        )}
      </section>

      <p className="text-sm">
        <Link to="/">← На главную</Link>
      </p>
    </div>
  );
}

function ApplicationMissing() {
  return (
    <div className="mx-auto max-w-md space-y-4 py-10 text-center">
      <h1 className="font-display text-3xl font-semibold tracking-tight">Заявка бренда</h1>
      <EmptyState>Ссылка на заявку недействительна — проверьте письмо от ARTIMA.</EmptyState>
      <p>
        <Link to="/">← На главную</Link>
      </p>
    </div>
  );
}

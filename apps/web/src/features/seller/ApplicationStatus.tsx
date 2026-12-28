import { useState } from 'react';
import type { ApplicationMessageAuthor, BrandApplication } from '../../api/types';
import { Button } from '../../ui/Button';
import { ErrorBox } from '../../ui/PageState';
import { APPLICATION_STAGE_LABEL } from './labels';
import { useSendApplicationMessage, useWithdrawApplication } from './queries';

const AUTHOR_LABEL: Readonly<Record<ApplicationMessageAuthor, string>> = {
  APPLICANT: 'Вы',
  CURATOR: 'Куратор ARTIMA',
  SYSTEM: 'Система',
};

/** Стадии, в которых заявитель может писать куратору и отозвать заявку. */
const CORRESPONDENCE_STAGES: readonly BrandApplication['stage'][] = [
  'SUBMITTED',
  'IN_REVIEW',
  'CHANGES_REQUESTED',
];

/** Статус заявки и переписка (STF-02, этап 3.1). */
export function ApplicationStatus({
  application,
}: {
  readonly application: BrandApplication;
}) {
  const withdraw = useWithdrawApplication();
  const sendMessage = useSendApplicationMessage();
  const [body, setBody] = useState('');
  const [error, setError] = useState<unknown>(null);

  const canWrite = CORRESPONDENCE_STAGES.includes(application.stage);

  const onWithdraw = async () => {
    setError(null);
    try {
      await withdraw.mutateAsync();
    } catch (withdrawError) {
      setError(withdrawError);
    }
  };

  const onSend = async () => {
    setError(null);
    try {
      await sendMessage.mutateAsync(body.trim());
      setBody('');
    } catch (sendError) {
      setError(sendError);
    }
  };

  return (
    <section className="space-y-4 rounded-card border border-line bg-paper p-5 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="label-micro">Заявка</h3>
        <span className="rounded-full border border-line px-2.5 py-0.5 text-xs font-medium">
          {APPLICATION_STAGE_LABEL[application.stage]}
        </span>
      </div>

      {application.reviewMessage ? (
        <p>Сообщение куратора: {application.reviewMessage}</p>
      ) : null}
      {application.waitlistReason ? <p>Лист ожидания: {application.waitlistReason}</p> : null}
      {application.reapplyAfter ? (
        <p className="text-muted">
          Повторная подача доступна с{' '}
          {new Date(application.reapplyAfter).toLocaleDateString('ru-RU')}.
        </p>
      ) : null}

      {application.messages.length > 0 ? (
        <ul className="space-y-2">
          {application.messages.map((message) => (
            <li
              key={message.id}
              className="rounded-card border border-line bg-white/60 px-3 py-2"
            >
              <p className="text-xs text-muted">
                {AUTHOR_LABEL[message.authorRole]} ·{' '}
                {new Date(message.createdAt).toLocaleString('ru-RU')}
              </p>
              <p className="whitespace-pre-line">{message.body}</p>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-muted">Переписки пока нет.</p>
      )}

      {canWrite ? (
        <div className="space-y-2">
          <label className="block text-sm" htmlFor="application-message">
            Сообщение куратору
            <textarea
              id="application-message"
              rows={2}
              value={body}
              className="mt-1 w-full rounded-card border border-line px-3 py-2"
              onChange={(event) => setBody(event.target.value)}
            />
          </label>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              disabled={sendMessage.isPending || body.trim().length === 0}
              onClick={() => void onSend()}
            >
              {sendMessage.isPending ? 'Отправляем…' : 'Отправить сообщение'}
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={withdraw.isPending}
              onClick={() => void onWithdraw()}
            >
              {withdraw.isPending ? 'Отзываем…' : 'Отозвать заявку'}
            </Button>
          </div>
        </div>
      ) : null}

      {error ? <ErrorBox error={error} /> : null}
    </section>
  );
}

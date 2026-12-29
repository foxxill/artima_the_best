import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { sendSearchFeedback } from '../../api/search';
import type { SearchFeedbackVerdict } from '../../api/search-types';
import { Button } from '../../ui/Button';

interface SearchFeedbackProps {
  readonly query: string;
  /** Сохранённый разбор запроса: связывает оценку с метриками `ADM-33`. */
  readonly queryId: string | null;
}

/**
 * Обратная связь по выдаче (`AI-F10`, этап 5.3): «полезно / не то» + причина.
 * Оценка уходит в консоль качества поиска (`ADM-33`); доступна и гостю.
 */
export function SearchFeedback({ query, queryId }: SearchFeedbackProps) {
  const [sent, setSent] = useState<SearchFeedbackVerdict | null>(null);
  const [askReason, setAskReason] = useState(false);
  const [reason, setReason] = useState('');

  const mutation = useMutation({
    mutationFn: (input: { readonly verdict: SearchFeedbackVerdict; readonly reason?: string }) =>
      sendSearchFeedback({
        query,
        verdict: input.verdict,
        ...(queryId ? { queryId } : {}),
        ...(input.reason ? { reason: input.reason } : {}),
      }),
    onSuccess: (_result, input) => {
      setSent(input.verdict);
      setAskReason(false);
    },
  });

  if (sent) {
    return (
      <p role="status" className="text-sm text-muted">
        Спасибо! Оценка выдачи помогает улучшать поиск.
      </p>
    );
  }

  return (
    <section aria-labelledby="search-feedback" className="space-y-2 border-t border-line pt-4">
      <h2 id="search-feedback" className="text-sm font-bold">
        Выдача полезной?
      </h2>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="outline"
          size="sm"
          disabled={mutation.isPending}
          onClick={() => mutation.mutate({ verdict: 'USEFUL' })}
        >
          Полезно
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled={mutation.isPending}
          onClick={() => setAskReason(true)}
        >
          Не то
        </Button>
      </div>
      {askReason ? (
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            mutation.mutate({ verdict: 'NOT_RELEVANT', reason: reason.trim() });
          }}
        >
          <label className="min-w-60 flex-1 text-sm">
            <span className="sr-only">Что не так с выдачей</span>
            <input
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              maxLength={200}
              placeholder="Что не так? Например, «не тот цвет»"
              className="w-full rounded-card border border-line px-3 py-2 text-sm"
            />
          </label>
          <Button type="submit" size="sm" disabled={mutation.isPending}>
            Отправить
          </Button>
        </form>
      ) : null}
      {mutation.error ? (
        <p role="alert" className="text-sm text-signal-strong">
          Не удалось отправить оценку. Попробуйте ещё раз.
        </p>
      ) : null}
    </section>
  );
}

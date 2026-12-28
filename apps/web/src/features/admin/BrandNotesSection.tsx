import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { addBrandNote } from '../../api/admin';
import type { BrandNote } from '../../api/types';
import { Button } from '../../ui/Button';
import { ErrorBox } from '../../ui/PageState';

/** Внутренние заметки staff о бренде (этап 3.2, ADF-03): бренду не показываются. */
export function BrandNotesSection({
  shopId,
  notes,
}: {
  readonly shopId: string;
  readonly notes: readonly BrandNote[];
}) {
  const client = useQueryClient();
  const [body, setBody] = useState('');
  const [error, setError] = useState<unknown>(null);

  const mutation = useMutation({
    mutationFn: (text: string) => addBrandNote(shopId, text),
    onSuccess: async () => {
      setBody('');
      await Promise.all([
        client.invalidateQueries({ queryKey: ['admin-brand-360', shopId] }),
        client.invalidateQueries({ queryKey: ['admin-application-review'] }),
      ]);
    },
  });

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    try {
      await mutation.mutateAsync(body.trim());
    } catch (submitError) {
      setError(submitError);
    }
  }

  return (
    <section className="space-y-3 rounded-card border border-line bg-paper p-5">
      <h3 className="label-micro">Внутренние заметки (видны только команде)</h3>
      {notes.length === 0 ? (
        <p className="text-sm text-muted">Заметок пока нет.</p>
      ) : (
        <ul className="space-y-2 text-sm">
          {notes.map((note) => (
            <li key={note.id} className="rounded-card border border-line bg-white/60 px-4 py-2">
              <p className="whitespace-pre-line">{note.body}</p>
              <p className="text-xs text-muted">
                {new Date(note.createdAt).toLocaleString('ru-RU')}
              </p>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={submit} className="space-y-2">
        <label className="block text-sm">
          Новая заметка
          <textarea
            rows={2}
            value={body}
            onChange={(event) => setBody(event.target.value)}
            className="mt-1 w-full rounded-card border border-line px-3 py-2"
            placeholder="Например: повторная подача после доработки ассортимента"
          />
        </label>
        {error ? <ErrorBox error={error} /> : null}
        <Button type="submit" size="sm" disabled={mutation.isPending || body.trim().length === 0}>
          {mutation.isPending ? 'Сохраняем…' : 'Добавить заметку'}
        </Button>
      </form>
    </section>
  );
}

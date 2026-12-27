import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useId, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import {
  addProductToUserCollection,
  createUserCollection,
  listUserCollections,
  removeProductFromUserCollection,
} from '../../api/user-collections';
import { useSession } from '../../app/session';
import { Button } from '../../ui/Button';
import { ErrorBox } from '../../ui/PageState';
import { useToast } from '../../ui/Toaster';
import { FolderIcon } from '../../ui/icons';

interface AddToCollectionButtonProps {
  readonly productId: string;
}

/**
 * «В коллекцию» на карточке товара (этап 3 «Кабинеты v1»): поповер с чекбоксами
 * персональных подборок и созданием новой. Гость уходит на вход с возвратом,
 * как у `FavoriteButton`; `PUT`/`DELETE` идемпотентны.
 */
export function AddToCollectionButton({ productId }: AddToCollectionButtonProps) {
  const session = useSession();
  const client = useQueryClient();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [error, setError] = useState<unknown>(null);
  const popoverId = useId();

  const collections = useQuery({
    queryKey: ['user-collections', 'product', productId],
    queryFn: () => listUserCollections(productId),
    enabled: open && session.data != null,
    retry: false,
  });

  const invalidate = () => client.invalidateQueries({ queryKey: ['user-collections'] });

  const toggle = useMutation({
    mutationFn: (payload: { id: string; present: boolean }) =>
      payload.present
        ? removeProductFromUserCollection(payload.id, productId)
        : addProductToUserCollection(payload.id, productId),
    onSuccess: (_result, payload) => {
      toast.success(payload.present ? 'Товар убран из коллекции' : 'Товар добавлен в коллекцию');
      setError(null);
      void invalidate();
    },
    onError: (mutationError) => setError(mutationError),
  });

  const create = useMutation({
    mutationFn: async (title: string) => {
      const created = await createUserCollection({ title });
      await addProductToUserCollection(created.id, productId);
      return created;
    },
    onSuccess: (created) => {
      toast.success(`Товар добавлен в «${created.title}»`);
      setNewTitle('');
      setError(null);
      void invalidate();
    },
    onError: (mutationError) => setError(mutationError),
  });

  // Escape закрывает поповер: он не модальный, фокус остаётся на кнопке.
  useEffect(() => {
    if (!open) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open]);

  function handleToggle() {
    if (!session.data) {
      void navigate('/login', {
        state: { from: `${location.pathname}${location.search}` },
      });
      return;
    }
    setError(null);
    setOpen((current) => !current);
  }

  const items = collections.data ?? [];

  return (
    <div className="relative">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={popoverId}
        className="inline-flex items-center gap-2 rounded-full border border-line bg-white/90 px-4 py-2 text-sm text-ink transition-colors hover:border-ink"
        onClick={handleToggle}
      >
        <FolderIcon className="h-4 w-4" />
        <span>В коллекцию</span>
      </button>

      {open ? (
        <div
          id={popoverId}
          className="absolute right-0 z-20 mt-2 w-72 space-y-3 rounded-card border border-line bg-paper p-4 shadow-xl"
        >
          {collections.isPending ? (
            <p className="text-sm text-muted">Загружаем коллекции…</p>
          ) : null}
          {collections.error ? <ErrorBox error={collections.error} /> : null}

          {collections.data && items.length === 0 ? (
            <p className="text-sm text-muted">
              Коллекций пока нет. Создайте первую — товар добавится сразу.
            </p>
          ) : null}

          {items.length > 0 ? (
            <ul className="space-y-2 text-sm">
              {items.map((collection) => {
                const present = collection.hasProduct === true;
                const inputId = `${popoverId}-${collection.id}`;
                return (
                  <li key={collection.id}>
                    <label className="flex items-center gap-2" htmlFor={inputId}>
                      <input
                        id={inputId}
                        type="checkbox"
                        checked={present}
                        disabled={toggle.isPending}
                        onChange={() => toggle.mutate({ id: collection.id, present })}
                      />
                      <span>{collection.title}</span>
                    </label>
                  </li>
                );
              })}
            </ul>
          ) : null}

          <div className="space-y-2 border-t border-line pt-3">
            <label className="block text-xs text-muted" htmlFor={`${popoverId}-new`}>
              Новая коллекция
            </label>
            <div className="flex gap-2">
              <input
                id={`${popoverId}-new`}
                value={newTitle}
                onChange={(event) => setNewTitle(event.target.value)}
                autoComplete="off"
                placeholder="Идеи для подарков"
                className="min-w-0 flex-1 rounded-card border border-line px-2 py-1.5 text-sm"
              />
              <Button
                size="sm"
                disabled={create.isPending || newTitle.trim().length === 0}
                onClick={() => create.mutate(newTitle.trim())}
              >
                Создать
              </Button>
            </div>
          </div>

          {error ? <ErrorBox error={error} /> : null}
        </div>
      ) : null}
    </div>
  );
}

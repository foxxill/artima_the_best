import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import {
  createCollection,
  listAdminCollections,
  publishCollection,
  replaceCollectionItems,
  unpublishCollection,
  updateCollection,
} from '../../api/collections';
import type { AdminCollection } from '../../api/types';
import { formatMinor } from '../../lib/money';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { EmptyState, ErrorBox, PageLoading } from '../../ui/PageState';
import { useToast } from '../../ui/Toaster';
import { useSearchProducts } from '../search/queries';

const STATUS_LABEL: Readonly<Record<AdminCollection['status'], string>> = {
  DRAFT: 'Черновик',
  PUBLISHED: 'Опубликована',
};

const MAX_ITEMS = 24;

interface DraftItem {
  readonly id: string;
  readonly title: string | null;
}

/**
 * Подборки ARTIMA SELECTS (этап 7 «Демо v1»): создание, наполнение через поиск,
 * порядок товаров и публикация. Доступна только `ADMIN` и `EDITOR`.
 */
export function CollectionsPage() {
  const client = useQueryClient();
  const toast = useToast();
  const collections = useQuery({ queryKey: ['admin-collections'], queryFn: listAdminCollections });
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const [newTitle, setNewTitle] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [newCurator, setNewCurator] = useState('');
  const [newSponsored, setNewSponsored] = useState(false);
  const [createError, setCreateError] = useState<unknown>(null);

  async function refresh(): Promise<void> {
    await Promise.all([
      client.invalidateQueries({ queryKey: ['admin-collections'] }),
      client.invalidateQueries({ queryKey: ['collections'] }),
      client.invalidateQueries({ queryKey: ['collection'] }),
    ]);
  }

  const createMutation = useMutation({
    mutationFn: () =>
      createCollection({
        title: newTitle.trim(),
        description: newDescription.trim(),
        curatorName: newCurator.trim() || null,
        isSponsored: newSponsored,
      }),
    onSuccess: async (created) => {
      toast.success('Черновик подборки создан');
      setNewTitle('');
      setNewDescription('');
      setNewCurator('');
      setNewSponsored(false);
      setSelectedId(created.id);
      await refresh();
    },
  });

  function submitCreate(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setCreateError(null);
    createMutation.mutateAsync().catch((error: unknown) => setCreateError(error));
  }

  if (collections.isPending) {
    return <PageLoading />;
  }
  if (collections.error) {
    return <ErrorBox error={collections.error} />;
  }

  const selected = collections.data.find((item) => item.id === selectedId) ?? null;

  return (
    <section className="space-y-6">
      <div>
        <h2 className="font-display text-xl font-extrabold uppercase tracking-[-0.02em]">
          Подборки ARTIMA SELECTS
        </h2>
        <p className="mt-1 text-sm text-muted">
          Редакционные подборки собираются вручную до {MAX_ITEMS} товаров. Черновик виден только
          команде; опубликованная подборка появляется в <Link to="/selects">/selects</Link> и на
          главной.
        </p>
      </div>

      <form
        onSubmit={submitCreate}
        className="space-y-3 rounded-card border border-line bg-paper p-4"
      >
        <h3 className="text-sm font-bold">Новая подборка</h3>
        <p className="text-xs text-muted">
          Адрес подборки создастся из названия автоматически — его видно в списке ниже.
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-sm">
            Название
            <input
              value={newTitle}
              onChange={(event) => setNewTitle(event.target.value)}
              placeholder="Лимит"
              className="mt-1 w-full rounded-card border border-line px-3 py-2"
            />
          </label>
          <label className="block text-sm">
            Описание
            <input
              value={newDescription}
              onChange={(event) => setNewDescription(event.target.value)}
              placeholder="Лимитированные серии и ручная работа"
              className="mt-1 w-full rounded-card border border-line px-3 py-2"
            />
          </label>
          <label className="block text-sm">
            Автор-куратор
            <input
              value={newCurator}
              onChange={(event) => setNewCurator(event.target.value)}
              placeholder="Анна, редактор"
              className="mt-1 w-full rounded-card border border-line px-3 py-2"
            />
          </label>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={newSponsored}
              onChange={(event) => setNewSponsored(event.target.checked)}
            />
            партнёрский материал
          </label>
          <Button type="submit" size="sm" disabled={createMutation.isPending}>
            {createMutation.isPending ? 'Создаём…' : 'Создать черновик'}
          </Button>
        </div>
        {createError ? <ErrorBox error={createError} /> : null}
      </form>

      {collections.data.length === 0 ? (
        <EmptyState>Подборок ещё нет — создайте первую.</EmptyState>
      ) : (
        <ul className="divide-y divide-line rounded-card border border-line bg-paper">
          {collections.data.map((collection) => (
            <li
              key={collection.id}
              className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3"
            >
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
                  {collection.title}
                  <Badge tone={collection.status === 'PUBLISHED' ? 'ink' : 'outline'}>
                    {STATUS_LABEL[collection.status]}
                  </Badge>
                  {collection.isSponsored ? <Badge tone="outline">партнёрский</Badge> : null}
                </p>
                <p className="text-xs text-muted">
                  /selects/{collection.slug} · товаров: {collection.itemIds.length}
                </p>
              </div>
              <Button
                variant={collection.id === selectedId ? 'primary' : 'outline'}
                size="sm"
                onClick={() => setSelectedId(collection.id)}
              >
                {collection.id === selectedId ? 'Выбрана' : 'Редактировать'}
              </Button>
            </li>
          ))}
        </ul>
      )}

      {selected ? (
        <CollectionEditor
          key={`${selected.id}:${selected.status}:${selected.publishedAt ?? ''}`}
          collection={selected}
          onChanged={refresh}
        />
      ) : null}
    </section>
  );
}

function toDraftItems(collection: AdminCollection): DraftItem[] {
  const titles = new Map(collection.items.map((item) => [item.id, item.title]));
  return collection.itemIds.map((id) => ({ id, title: titles.get(id) ?? null }));
}

interface CollectionEditorProps {
  readonly collection: AdminCollection;
  /** Перезагрузить список после сохранения: ключ редактора сменится при обновлении подборки. */
  readonly onChanged: () => Promise<void>;
}

/** Редактор выбранной подборки: тексты, состав, порядок, поиск товаров и публикация. */
function CollectionEditor({ collection, onChanged }: CollectionEditorProps) {
  const [title, setTitle] = useState(collection.title);
  const [description, setDescription] = useState(collection.description);
  const [curator, setCurator] = useState(collection.curatorName ?? '');
  const [sponsored, setSponsored] = useState(collection.isSponsored);
  const [savedIds, setSavedIds] = useState<string[]>(() => [...collection.itemIds]);
  const [draftItems, setDraftItems] = useState<DraftItem[]>(() => toDraftItems(collection));
  const [query, setQuery] = useState('');
  const [appliedQuery, setAppliedQuery] = useState('');
  const [error, setError] = useState<unknown>(null);
  const toast = useToast();

  const search = useSearchProducts({ q: appliedQuery, inStock: false });

  async function run(action: () => Promise<unknown>): Promise<void> {
    setError(null);
    try {
      await action();
    } catch (actionError) {
      setError(actionError);
    }
  }

  const metaMutation = useMutation({
    mutationFn: () =>
      updateCollection(collection.id, {
        title: title.trim(),
        description: description.trim(),
        curatorName: curator.trim() || null,
        isSponsored: sponsored,
      }),
    onSuccess: async () => {
      toast.success('Описание подборки сохранено');
      await onChanged();
    },
  });

  const itemsMutation = useMutation({
    mutationFn: () =>
      replaceCollectionItems(
        collection.id,
        draftItems.map((item) => item.id),
      ),
    onSuccess: async (updated) => {
      // Порядок сохранён: сверяем черновик с тем, что вернул сервер.
      setSavedIds([...updated.itemIds]);
      setDraftItems(toDraftItems(updated));
      toast.success('Состав и порядок сохранены');
      await onChanged();
    },
  });

  const statusMutation = useMutation({
    mutationFn: () =>
      collection.status === 'PUBLISHED'
        ? unpublishCollection(collection.id)
        : publishCollection(collection.id),
    onSuccess: async () => {
      toast.success(
        collection.status === 'PUBLISHED'
          ? 'Подборка снята с публикации'
          : 'Подборка опубликована',
      );
      await onChanged();
    },
  });

  function submitSearch(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setAppliedQuery(query.trim());
  }

  function addProduct(id: string, productTitle: string): void {
    setDraftItems((items) =>
      items.length >= MAX_ITEMS || items.some((item) => item.id === id)
        ? items
        : [...items, { id, title: productTitle }],
    );
  }

  function removeProduct(id: string): void {
    setDraftItems((items) => items.filter((item) => item.id !== id));
  }

  function moveProduct(index: number, delta: -1 | 1): void {
    setDraftItems((items) => {
      const target = index + delta;
      const current = items[index];
      const swap = items[target];
      if (!current || !swap) {
        return items;
      }
      const next = [...items];
      next[index] = swap;
      next[target] = current;
      return next;
    });
  }

  const orderChanged =
    draftItems.length !== savedIds.length ||
    draftItems.some((item, index) => item.id !== savedIds[index]);

  return (
    <div className="space-y-4 rounded-card border border-line bg-paper p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="flex flex-wrap items-center gap-2 font-display text-lg font-extrabold uppercase tracking-[-0.02em]">
            {collection.title}
            <Badge tone={collection.status === 'PUBLISHED' ? 'ink' : 'outline'}>
              {STATUS_LABEL[collection.status]}
            </Badge>
          </h3>
          <p className="text-xs text-muted">
            /selects/{collection.slug}
            {collection.status === 'PUBLISHED' ? (
              <>
                {' · '}
                <Link to={`/selects/${collection.slug}`}>открыть на витрине</Link>
              </>
            ) : null}
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          disabled={statusMutation.isPending}
          onClick={() => void run(() => statusMutation.mutateAsync())}
        >
          {collection.status === 'PUBLISHED' ? 'Снять с публикации' : 'Опубликовать'}
        </Button>
      </div>

      <form
        onSubmit={(event) => {
          event.preventDefault();
          void run(() => metaMutation.mutateAsync());
        }}
        className="grid gap-3 sm:grid-cols-2"
      >
        <label className="block text-sm">
          Название
          <input
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            className="mt-1 w-full rounded-card border border-line px-3 py-2"
          />
        </label>
        <label className="block text-sm">
          Описание
          <input
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            className="mt-1 w-full rounded-card border border-line px-3 py-2"
          />
        </label>
        <label className="block text-sm">
          Автор-куратор
          <input
            value={curator}
            onChange={(event) => setCurator(event.target.value)}
            placeholder="Анна, редактор"
            className="mt-1 w-full rounded-card border border-line px-3 py-2"
          />
        </label>
        <div className="flex flex-wrap items-center gap-3 text-sm sm:col-span-2">
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={sponsored}
              onChange={(event) => setSponsored(event.target.checked)}
            />
            партнёрский материал
          </label>
          <Button type="submit" size="sm" disabled={metaMutation.isPending}>
            Сохранить описание
          </Button>
        </div>
      </form>

      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-sm font-bold">
            Состав: {draftItems.length} из {MAX_ITEMS}
          </h4>
          <Button
            size="sm"
            disabled={!orderChanged || itemsMutation.isPending}
            onClick={() => void run(() => itemsMutation.mutateAsync())}
          >
            {itemsMutation.isPending ? 'Сохраняем…' : 'Сохранить порядок'}
          </Button>
        </div>
        {draftItems.length === 0 ? (
          <p className="text-sm text-muted">Товаров пока нет — найдите и добавьте ниже.</p>
        ) : (
          <ol className="divide-y divide-line rounded-card border border-line bg-white/60">
            {draftItems.map((item, index) => (
              <li key={item.id} className="flex flex-wrap items-center gap-2 px-3 py-2 text-sm">
                <span className="w-6 text-xs text-muted">{index + 1}</span>
                <span className="min-w-0 flex-1">
                  {item.title ?? (
                    <span className="text-muted">Товар недоступен · {item.id}</span>
                  )}
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={index === 0}
                  aria-label={`Выше: ${item.title ?? item.id}`}
                  onClick={() => moveProduct(index, -1)}
                >
                  ↑
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={index === draftItems.length - 1}
                  aria-label={`Ниже: ${item.title ?? item.id}`}
                  onClick={() => moveProduct(index, 1)}
                >
                  ↓
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  aria-label={`Убрать: ${item.title ?? item.id}`}
                  onClick={() => removeProduct(item.id)}
                >
                  Убрать
                </Button>
              </li>
            ))}
          </ol>
        )}
      </div>

      <div className="space-y-2">
        <h4 className="text-sm font-bold">Добавить товар</h4>
        <form onSubmit={submitSearch} className="flex flex-wrap items-center gap-2 text-sm">
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Название товара для поиска"
            aria-label="Поиск товаров для подборки"
            className="min-w-60 flex-1 rounded-card border border-line px-3 py-2"
          />
          <Button type="submit" size="sm">
            Найти
          </Button>
        </form>
        {appliedQuery.length === 0 ? (
          <p className="text-sm text-muted">
            Введите запрос: поиск идёт по опубликованным товарам.
          </p>
        ) : search.isPending ? (
          <p className="text-sm text-muted">Ищем…</p>
        ) : search.error ? (
          <ErrorBox error={search.error} />
        ) : search.data.items.length === 0 ? (
          <p className="text-sm text-muted">Ничего не найдено.</p>
        ) : (
          <ul className="divide-y divide-line rounded-card border border-line bg-white/60">
            {search.data.items.map((item) => {
              const added = draftItems.some((entry) => entry.id === item.id);
              const full = draftItems.length >= MAX_ITEMS;
              return (
                <li key={item.id} className="flex flex-wrap items-center gap-2 px-3 py-2 text-sm">
                  <span className="min-w-0 flex-1">
                    {item.title}
                    <span className="text-muted">
                      {' '}
                      · {item.shopName} · {formatMinor(item.priceFromMinor)}
                    </span>
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={added || full}
                    onClick={() => addProduct(item.id, item.title)}
                  >
                    {added ? 'Добавлен' : 'Добавить'}
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {error ? <ErrorBox error={error} /> : null}
    </div>
  );
}
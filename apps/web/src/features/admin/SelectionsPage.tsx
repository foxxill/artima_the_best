import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { listBrandDirectory } from '../../api/brands';
import {
  createSelection,
  listAdminCollections,
  listAdminSelections,
  revokeSelection,
} from '../../api/collections';
import type { AdminSelection, EditorialSelectionTarget } from '../../api/types';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { EmptyState, ErrorBox, PageLoading } from '../../ui/PageState';
import { useToast } from '../../ui/Toaster';
import { useSearchProducts } from '../search/queries';

const STATUS_LABEL: Readonly<Record<AdminSelection['status'], string>> = {
  ACTIVE: 'Активна',
  EXPIRED: 'Истекла',
  REVOKED: 'Снята',
};

const TARGET_LABEL: Readonly<Record<EditorialSelectionTarget, string>> = {
  PRODUCT: 'Товар',
  BRAND: 'Бренд',
};

/**
 * Метки «Выбор редакции» (`CAT-08`, `ADM-26`, §7.3, этап 4.5): редактор ставит метку
 * на товар или бренд со сроком (`D-17`), метка ведёт на подборку и не продаётся.
 * Доступно `ADMIN` и `EDITOR`.
 */
export function SelectionsPage() {
  const client = useQueryClient();
  const toast = useToast();
  const selections = useQuery({ queryKey: ['admin-selections'], queryFn: listAdminSelections });
  const collections = useQuery({ queryKey: ['admin-collections'], queryFn: listAdminCollections });
  const brands = useQuery({
    queryKey: ['brand-directory', 'all'],
    queryFn: () => listBrandDirectory(),
  });

  const [targetType, setTargetType] = useState<EditorialSelectionTarget>('PRODUCT');
  const [productQuery, setProductQuery] = useState('');
  const [appliedQuery, setAppliedQuery] = useState('');
  const [targetId, setTargetId] = useState('');
  const [collectionId, setCollectionId] = useState('');
  const [expiresAt, setExpiresAt] = useState('');
  const [error, setError] = useState<unknown>(null);

  const search = useSearchProducts({ q: appliedQuery, inStock: false });

  async function refresh(): Promise<void> {
    await client.invalidateQueries({ queryKey: ['admin-selections'] });
  }

  const createMutation = useMutation({
    mutationFn: () =>
      createSelection({
        targetType,
        targetId,
        ...(collectionId ? { collectionId } : {}),
        ...(expiresAt ? { expiresAt: new Date(expiresAt).toISOString() } : {}),
      }),
    onSuccess: async () => {
      toast.success('Метка «Выбор редакции» поставлена');
      setTargetId('');
      setExpiresAt('');
      await refresh();
    },
  });

  const revokeMutation = useMutation({
    mutationFn: (id: string) => revokeSelection(id),
    onSuccess: async () => {
      toast.success('Метка снята');
      await refresh();
    },
  });

  function submit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setError(null);
    createMutation.mutateAsync().catch((failure: unknown) => setError(failure));
  }

  if (selections.isPending) {
    return <PageLoading />;
  }
  if (selections.error) {
    return <ErrorBox error={selections.error} />;
  }

  return (
    <section className="space-y-6">
      <div>
        <h2 className="font-display text-xl font-extrabold uppercase tracking-[-0.02em]">
          Метки «Выбор редакции»
        </h2>
        <p className="mt-1 text-sm text-muted">
          Метка ставится только из админки, имеет срок и ведёт на подборку. Метка не продаётся
          и не влияет на органическое ранжирование; по истечении срока её снимает воркер.
          Подборки — в разделе <Link to="/admin/collections">«Подборки»</Link>.
        </p>
      </div>
      <form onSubmit={submit} className="space-y-3 rounded-card border border-line bg-paper p-4">
        <h3 className="text-sm font-bold">Новая метка</h3>
        <div className="flex flex-wrap gap-3 text-sm">
          <label className="flex items-center gap-2">
            <input
              type="radio"
              name="targetType"
              checked={targetType === 'PRODUCT'}
              onChange={() => {
                setTargetType('PRODUCT');
                setTargetId('');
              }}
            />
            товар
          </label>
          <label className="flex items-center gap-2">
            <input
              type="radio"
              name="targetType"
              checked={targetType === 'BRAND'}
              onChange={() => {
                setTargetType('BRAND');
                setTargetId('');
              }}
            />
            бренд
          </label>
        </div>

        {targetType === 'PRODUCT' ? (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <input
                value={productQuery}
                onChange={(event) => setProductQuery(event.target.value)}
                placeholder="Название товара для поиска"
                aria-label="Поиск товара для метки"
                className="min-w-60 flex-1 rounded-card border border-line px-3 py-2"
              />
              <Button type="button" size="sm" onClick={() => setAppliedQuery(productQuery.trim())}>
                Найти
              </Button>
            </div>
            {appliedQuery.length === 0 ? (
              <p className="text-xs text-muted">Найдите товар: поиск идёт по опубликованным.</p>
            ) : search.isPending ? (
              <p className="text-xs text-muted">Ищем…</p>
            ) : search.error ? (
              <ErrorBox error={search.error} />
            ) : (
              <ul className="divide-y divide-line rounded-card border border-line bg-white/60">
                {search.data.items.map((item) => (
                  <li key={item.id} className="flex items-center gap-2 px-3 py-2 text-sm">
                    <span className="min-w-0 flex-1">
                      {item.title}
                      <span className="text-muted"> · {item.shopName}</span>
                    </span>
                    <Button
                      type="button"
                      variant={targetId === item.id ? 'primary' : 'outline'}
                      size="sm"
                      onClick={() => setTargetId(item.id)}
                    >
                      {targetId === item.id ? 'Выбран' : 'Выбрать'}
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : (
          <label className="block text-sm">
            Бренд
            <select
              value={targetId}
              onChange={(event) => setTargetId(event.target.value)}
              className="mt-1 w-full rounded-card border border-line px-3 py-2"
            >
              <option value="">Выберите бренд</option>
              {(brands.data?.items ?? []).map((item) => (
                <option key={item.shop.id} value={item.shop.id}>
                  {item.shop.name}
                </option>
              ))}
            </select>
          </label>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-sm">
            Подборка, куда ведёт метка
            <select
              value={collectionId}
              onChange={(event) => setCollectionId(event.target.value)}
              className="mt-1 w-full rounded-card border border-line px-3 py-2"
            >
              <option value="">Без подборки</option>
              {(collections.data ?? []).map((collection) => (
                <option key={collection.id} value={collection.id}>
                  {collection.title}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-sm">
            Срок действия (пусто — 60 дней)
            <input
              type="date"
              value={expiresAt}
              onChange={(event) => setExpiresAt(event.target.value)}
              className="mt-1 w-full rounded-card border border-line px-3 py-2"
            />
          </label>
        </div>

        <Button type="submit" size="sm" disabled={targetId === '' || createMutation.isPending}>
          {createMutation.isPending ? 'Ставим…' : 'Поставить метку'}
        </Button>
        {error ? <ErrorBox error={error} /> : null}
      </form>

      {selections.data.length === 0 ? (
        <EmptyState>Меток ещё нет — поставьте первую.</EmptyState>
      ) : (
        <ul className="divide-y divide-line rounded-card border border-line bg-paper">
          {selections.data.map((selection) => (
            <li
              key={selection.id}
              className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3"
            >
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
                  {selection.targetTitle ?? `Недоступный объект · ${selection.targetId}`}
                  <Badge tone="outline">{TARGET_LABEL[selection.targetType]}</Badge>
                  <Badge tone={selection.status === 'ACTIVE' ? 'ink' : 'outline'}>
                    {STATUS_LABEL[selection.status]}
                  </Badge>
                </p>
                <p className="text-xs text-muted">
                  до {new Date(selection.expiresAt).toLocaleDateString('ru-RU')}
                  {selection.collection ? ` · подборка «${selection.collection.title}»` : ''}
                </p>
              </div>
              {selection.status === 'ACTIVE' ? (
                <Button
                  variant="outline"
                  size="sm"
                  disabled={revokeMutation.isPending}
                  onClick={() => revokeMutation.mutate(selection.id)}
                >
                  Снять метку
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

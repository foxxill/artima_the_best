import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { ApiError } from '../../api/client';
import type { ProductListItem } from '../../api/types';
import {
  deleteUserCollection,
  getUserCollection,
  removeProductFromUserCollection,
  updateUserCollection,
} from '../../api/user-collections';
import { categoriesPath, productPath } from '../../app/paths';
import { Button } from '../../ui/Button';
import { ConfirmDialog } from '../../ui/ConfirmDialog';
import { EmptyState, ErrorBox, PageLoading } from '../../ui/PageState';
import { useToast } from '../../ui/Toaster';

const MAX_TITLE = 80;
const MAX_DESCRIPTION = 500;

/**
 * Карточка персональной подборки (этап 3 «Кабинеты v1»): переименование, удаление товара
 * и удаление самой коллекции. Скрытые товары в выдаче не показываются, но остаются в составе.
 */
export function AccountCollectionPage() {
  const { id = '' } = useParams();
  const client = useQueryClient();
  const toast = useToast();
  const navigate = useNavigate();
  const query = useQuery({
    queryKey: ['user-collection', id],
    queryFn: () => getUserCollection(id),
    enabled: id !== '',
    retry: false,
  });
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [formError, setFormError] = useState<unknown>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteError, setDeleteError] = useState<unknown>(null);

  const refresh = () => {
    void client.invalidateQueries({ queryKey: ['user-collection', id] });
    void client.invalidateQueries({ queryKey: ['user-collections'] });
  };

  const rename = useMutation({
    mutationFn: (payload: { title: string; description: string | null }) =>
      updateUserCollection(id, payload),
    onSuccess: () => {
      toast.success('Коллекция обновлена');
      setEditing(false);
      setFormError(null);
      refresh();
    },
    onError: (error) => setFormError(error),
  });

  const removeItem = useMutation({
    mutationFn: (productId: string) => removeProductFromUserCollection(id, productId),
    onSuccess: () => {
      toast.success('Товар убран из коллекции');
      refresh();
    },
  });

  const removeCollection = useMutation({
    mutationFn: () => deleteUserCollection(id),
    onSuccess: () => {
      toast.success('Коллекция удалена');
      void client.invalidateQueries({ queryKey: ['user-collections'] });
      void navigate('/account/collections');
    },
    onError: (error) => setDeleteError(error),
  });

  if (query.isPending) {
    return <PageLoading />;
  }
  if (query.error) {
    if (query.error instanceof ApiError && query.error.code === 'USER_COLLECTION_NOT_FOUND') {
      return (
        <EmptyState>
          Коллекция не найдена. <Link to="/account/collections">Ко всем коллекциям →</Link>
        </EmptyState>
      );
    }
    return <ErrorBox error={query.error} />;
  }

  const collection = query.data;

  const startEditing = () => {
    setTitle(collection.title);
    setDescription(collection.description ?? '');
    setFieldError(null);
    setFormError(null);
    setEditing(true);
  };

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmedTitle = title.trim();
    if (trimmedTitle.length === 0 || trimmedTitle.length > MAX_TITLE) {
      setFieldError(`Название: от 1 до ${MAX_TITLE} символов`);
      return;
    }
    const trimmedDescription = description.trim();
    if (trimmedDescription.length > MAX_DESCRIPTION) {
      setFieldError(`Описание не длиннее ${MAX_DESCRIPTION} символов`);
      return;
    }
    setFieldError(null);
    setFormError(null);
    rename.mutate({
      title: trimmedTitle,
      description: trimmedDescription.length > 0 ? trimmedDescription : null,
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="label-micro">
            <Link to="/account/collections">Коллекции</Link>
          </p>
          <h1 className="mt-1 font-display text-3xl font-extrabold tracking-[-0.03em]">
            {collection.title}
          </h1>
          {collection.description ? (
            <p className="mt-1 text-sm text-muted">{collection.description}</p>
          ) : null}
          <p className="mt-1 text-xs text-muted">
            Товаров в коллекции: {collection.itemCount}. Скрытые брендом товары не показываются,
            но остаются в составе.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={startEditing}>
            Переименовать
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              setDeleteError(null);
              setConfirmDelete(true);
            }}
          >
            Удалить коллекцию
          </Button>
        </div>
      </div>

      {editing ? (
        <section className="space-y-3 rounded-card border border-line bg-paper p-5">
          <h2 className="font-display text-xl font-extrabold uppercase tracking-[-0.02em]">
            Название и описание
          </h2>
          <form onSubmit={submit} className="space-y-3" noValidate>
            <label className="block text-sm" htmlFor="collection-edit-title">
              Название
              <input
                id="collection-edit-title"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                autoComplete="off"
                aria-invalid={fieldError ? true : undefined}
                aria-describedby={fieldError ? 'collection-edit-error' : undefined}
                className="mt-1 w-full rounded-card border border-line px-3 py-2"
              />
            </label>
            <label className="block text-sm" htmlFor="collection-edit-description">
              Описание (необязательно)
              <textarea
                id="collection-edit-description"
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                rows={2}
                className="mt-1 w-full rounded-card border border-line px-3 py-2"
              />
            </label>
            {fieldError ? (
              <p id="collection-edit-error" className="text-xs font-medium text-signal-strong">
                {fieldError}
              </p>
            ) : null}
            {formError ? <ErrorBox error={formError} /> : null}
            <div className="flex flex-wrap gap-2">
              <Button type="submit" size="sm" disabled={rename.isPending}>
                {rename.isPending ? 'Сохраняем…' : 'Сохранить'}
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={rename.isPending}
                onClick={() => {
                  setEditing(false);
                  setFormError(null);
                }}
              >
                Отмена
              </Button>
            </div>
          </form>
        </section>
      ) : null}

      {collection.items.length === 0 ? (
        <EmptyState>
          В коллекции пока нет товаров. Добавляйте их кнопкой «В коллекцию» на карточке
          товара. <Link to={categoriesPath()}>Перейти в каталог →</Link>
        </EmptyState>
      ) : (
        <ul className="grid grid-cols-2 gap-4 lg:grid-cols-3 xl:grid-cols-4">
          {collection.items.map((item) => (
            <CollectionItem
              key={item.id}
              item={item}
              removing={removeItem.isPending}
              onRemove={() => removeItem.mutate(item.id)}
            />
          ))}
        </ul>
      )}

      {confirmDelete ? (
        <ConfirmDialog
          title="Удалить коллекцию?"
          description={`«${collection.title}» будет удалена вместе с составом. Товары на витрине останутся.`}
          confirmLabel="Удалить коллекцию"
          pending={removeCollection.isPending}
          error={deleteError}
          onConfirm={() => removeCollection.mutate()}
          onCancel={() => {
            setConfirmDelete(false);
            setDeleteError(null);
          }}
        />
      ) : null}
    </div>
  );
}

interface CollectionItemProps {
  readonly item: ProductListItem;
  readonly removing: boolean;
  readonly onRemove: () => void;
}

/** Товар коллекции: ссылка на карточку и «Убрать» (плитка без быстрых действий). */
function CollectionItem({ item, removing, onRemove }: CollectionItemProps) {
  const cover = item.imageUrls[0];
  return (
    <li className="space-y-2">
      <Link to={productPath(item.slug, item.id)} className="block no-underline">
        <div className="aspect-square overflow-hidden rounded-card bg-card">
          {cover ? (
            <img
              src={cover}
              alt={item.title}
              width={400}
              height={400}
              loading="lazy"
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full items-center justify-center label-micro">без фото</div>
          )}
        </div>
        <span className="mt-2 block text-sm font-bold">{item.title}</span>
        <span className="block text-xs text-muted">{item.shopName}</span>
      </Link>
      <Button size="sm" variant="outline" disabled={removing} onClick={onRemove}>
        Убрать
      </Button>
    </li>
  );
}

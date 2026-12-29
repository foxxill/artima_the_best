import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import { createUserCollection, listUserCollections } from '../../api/user-collections';
import type { UserCollectionSummary } from '../../api/types';
import { productPath } from '../../app/paths';
import { Button } from '../../ui/Button';
import { EmptyState, ErrorBox, PageLoading } from '../../ui/PageState';
import { useToast } from '../../ui/Toaster';

const MAX_TITLE = 80;
const MAX_DESCRIPTION = 500;

/**
 * Персональные подборки покупателя (этап 3 «Кабинеты v1»): список с превью и создание.
 * Публичных ссылок и шеринга в цикле нет — подборки видит только автор.
 */
export function AccountCollectionsPage() {
  const client = useQueryClient();
  const toast = useToast();
  const query = useQuery({
    queryKey: ['user-collections'],
    queryFn: () => listUserCollections(),
  });
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [formError, setFormError] = useState<unknown>(null);
  const [fieldError, setFieldError] = useState<string | null>(null);

  const create = useMutation({
    mutationFn: createUserCollection,
    onSuccess: () => {
      toast.success('Коллекция создана');
      setTitle('');
      setDescription('');
      setFieldError(null);
      setFormError(null);
      void client.invalidateQueries({ queryKey: ['user-collections'] });
    },
    onError: (error) => setFormError(error),
  });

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
    create.mutate({
      title: trimmedTitle,
      description: trimmedDescription.length > 0 ? trimmedDescription : null,
    });
  };

  if (query.isPending) {
    return <PageLoading />;
  }
  if (query.error) {
    return <ErrorBox error={query.error} />;
  }

  return (
    <div className="space-y-6">
      <div>
        <p className="label-micro">Покупки</p>
        <h1 className="mt-1 font-display text-3xl font-extrabold tracking-[-0.03em]">Коллекции</h1>
        <p className="mt-1 text-sm text-muted">
          Личные подборки товаров: «Идеи для подарков», «Моя мастерская» и т. п. Видите их
          только вы — публичных ссылок пока нет.
        </p>
      </div>

      <section className="space-y-3 rounded-card border border-line bg-paper p-5">
        <h2 className="font-display text-xl font-extrabold uppercase tracking-[-0.02em]">
          Новая коллекция
        </h2>
        <form onSubmit={submit} className="space-y-3" noValidate>
          <label className="block text-sm" htmlFor="collection-title">
            Название
            <input
              id="collection-title"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              autoComplete="off"
              aria-invalid={fieldError ? true : undefined}
              aria-describedby={fieldError ? 'collection-title-error' : undefined}
              className="mt-1 w-full rounded-card border border-line px-3 py-2"
              placeholder="Идеи для подарков"
            />
          </label>
          <label className="block text-sm" htmlFor="collection-description">
            Описание (необязательно)
            <textarea
              id="collection-description"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              rows={2}
              className="mt-1 w-full rounded-card border border-line px-3 py-2"
              placeholder="Что объединяет эти товары"
            />
          </label>
          {fieldError ? (
            <p id="collection-title-error" className="text-xs font-medium text-signal-strong">
              {fieldError}
            </p>
          ) : null}
          {formError ? <ErrorBox error={formError} /> : null}
          <Button type="submit" size="sm" disabled={create.isPending}>
            {create.isPending ? 'Создаём…' : 'Создать коллекцию'}
          </Button>
        </form>
      </section>

      {query.data.length === 0 ? (
        <EmptyState>
          Коллекций пока нет. Создайте первую — товары добавляются на карточке товара.
        </EmptyState>
      ) : (
        <section className="space-y-3">
          {query.data.map((collection) => (
            <CollectionCard key={collection.id} collection={collection} />
          ))}
        </section>
      )}
    </div>
  );
}

/** Карточка списка: превью видимых товаров и счётчик всего состава. */
function CollectionCard({ collection }: { readonly collection: UserCollectionSummary }) {
  return (
    <article className="rounded-card border border-line bg-paper p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-display text-xl font-extrabold">
          <Link to={`/account/collections/${collection.id}`}>{collection.title}</Link>
        </h2>
        <span className="text-sm text-muted">
          {collection.itemCount === 0
            ? 'Пусто'
            : `${collection.itemCount} ${itemsWord(collection.itemCount)}`}
        </span>
      </div>
      {collection.description ? (
        <p className="mt-1 text-sm text-muted">{collection.description}</p>
      ) : null}

      {collection.preview.length > 0 ? (
        <ul className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {collection.preview.map((item) => {
            const cover = item.imageUrls[0];
            return (
              <li key={item.id}>
                <Link to={productPath(item.slug, item.id)} className="block">
                  <div className="aspect-square overflow-hidden rounded-card bg-card">
                    {cover ? (
                      <img
                        src={cover}
                        alt={item.title}
                        width={320}
                        height={320}
                        loading="lazy"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full items-center justify-center label-micro">
                        без фото
                      </div>
                    )}
                  </div>
                  <span className="mt-1 block text-xs">{item.title}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : null}
    </article>
  );
}

/** «1 товар», «2 товара», «5 товаров». */
export function itemsWord(count: number): string {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) {
    return 'товар';
  }
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) {
    return 'товара';
  }
  return 'товаров';
}

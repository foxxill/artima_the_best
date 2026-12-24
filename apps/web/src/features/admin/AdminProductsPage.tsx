import { useQuery } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { listAdminProducts } from '../../api/admin';
import { Button } from '../../ui/Button';
import { EmptyState, ErrorBox, PageLoading } from '../../ui/PageState';
import { ProductModerationItem } from './ProductModerationItem';

/** Все товары брендов для модерации: поиск по названию/адресу и фильтр скрытых. */
export function AdminProductsPage() {
  const [query, setQuery] = useState('');
  const [applied, setApplied] = useState('');
  const [onlyHidden, setOnlyHidden] = useState(false);

  const products = useQuery({
    queryKey: ['admin-products', { q: applied, hidden: onlyHidden }],
    queryFn: () =>
      listAdminProducts({
        ...(applied ? { q: applied } : {}),
        ...(onlyHidden ? { hidden: true } : {}),
      }),
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setApplied(query.trim());
  }

  return (
    <section className="space-y-4">
      <div>
        <h2 className="font-display text-xl font-extrabold uppercase tracking-[-0.02em]">
          Товары брендов
        </h2>
        <p className="mt-1 text-sm text-muted">
          Скрытый товар пропадает из каталога, карточки, поиска и корзины. Бренд видит
          сообщение модератора в кабинете; вернуть товар может только модератор.
        </p>
      </div>

      <form onSubmit={submit} className="flex flex-wrap items-center gap-3 text-sm">
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Название или адрес товара"
          aria-label="Поиск товаров"
          className="min-w-60 flex-1 rounded-card border border-line px-3 py-2"
        />
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={onlyHidden}
            onChange={(event) => setOnlyHidden(event.target.checked)}
          />
          только скрытые модератором
        </label>
        <Button type="submit" size="sm">
          Найти
        </Button>
      </form>

      {products.isPending ? (
        <PageLoading />
      ) : products.error ? (
        <ErrorBox error={products.error} />
      ) : products.data.length === 0 ? (
        <EmptyState>Товары не найдены.</EmptyState>
      ) : (
        <ul className="space-y-3">
          {products.data.map((item) => (
            <ProductModerationItem key={item.product.id} product={item.product} shop={item.shop} />
          ))}
        </ul>
      )}
    </section>
  );
}

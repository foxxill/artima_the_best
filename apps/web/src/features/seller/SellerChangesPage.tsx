import { useState } from 'react';
import { Link } from 'react-router';
import type { SellerProduct } from '../../api/types';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { EmptyState, ErrorBox, PageLoading } from '../../ui/PageState';
import { SellerNav } from './SellerNav';
import { useSellerProducts, useSubmitProduct } from './queries';

const FIELD_LABEL: Readonly<Record<string, string>> = {
  title: 'Название',
  description: 'Описание',
  images: 'Фотографии',
  attributes: 'Характеристики',
  materials: 'Материалы',
  tags: 'Теги',
  price: 'Цена',
};

/**
 * Экран «Требует исправлений» (этап 2.3, `TS-03`): товары, возвращённые модератором
 * или не прошедшие автопроверку, с причинами по полям и повторной подачей.
 */
export function SellerChangesPage() {
  const products = useSellerProducts(true);
  const submit = useSubmitProduct();
  const [error, setError] = useState<unknown>(null);

  if (products.isPending) {
    return <PageLoading />;
  }
  if (products.error) {
    return <ErrorBox error={products.error} />;
  }

  const needsChanges = products.data.filter(
    (product) => product.reviewState === 'CHANGES_REQUESTED',
  );

  async function resubmit(productId: string): Promise<void> {
    setError(null);
    try {
      await submit.mutateAsync(productId);
    } catch (submitError) {
      setError(submitError);
    }
  }

  return (
    <section className="space-y-4">
      <SellerNav />
      <div>
        <h2 className="font-display text-xl font-extrabold uppercase tracking-[-0.02em]">
          Требует исправлений
        </h2>
        <p className="mt-1 text-sm text-muted">
          Карточки, которые вернул модератор или не прошла автопроверка. Исправьте поля и
          отправьте товар на повторную проверку.
        </p>
      </div>

      {error ? <ErrorBox error={error} /> : null}

      {needsChanges.length === 0 ? (
        <EmptyState>Товаров, требующих исправлений, нет.</EmptyState>
      ) : (
        <ul className="space-y-3">
          {needsChanges.map((product) => (
            <ChangeItem
              key={product.id}
              product={product}
              pending={submit.isPending}
              onResubmit={() => resubmit(product.id)}
            />
          ))}
        </ul>
      )}
    </section>
  );
}

function ChangeItem({
  product,
  pending,
  onResubmit,
}: {
  readonly product: SellerProduct;
  readonly pending: boolean;
  readonly onResubmit: () => Promise<void>;
}) {
  const issues = product.qualityIssues ?? [];
  const fieldReasons = product.moderationFieldReasons ?? {};
  const fields = new Set<string>([
    ...issues.map((issue) => issue.field),
    ...Object.keys(fieldReasons),
  ]);

  return (
    <li className="rounded-card border border-line bg-paper p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="font-medium">{product.title}</h3>
        <Badge tone="signal">требует исправлений</Badge>
        {typeof product.qualityScore === 'number' ? (
          <Badge tone="outline">оценка {product.qualityScore}</Badge>
        ) : null}
      </div>

      <ul className="mt-2 space-y-1 text-sm">
        {[...fields].map((field) => (
          <li key={field}>
            <span className="font-medium">{FIELD_LABEL[field] ?? field}:</span>{' '}
            {[
              ...(fieldReasons[field] ?? []),
              ...issues.filter((issue) => issue.field === field).map((issue) => issue.message),
            ].join('; ')}
          </li>
        ))}
      </ul>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Link to="/seller" className="text-sm font-bold underline underline-offset-4 hover:text-signal-strong">
          Открыть карточку в кабинете
        </Link>
        <Button size="sm" disabled={pending} onClick={() => void onResubmit()}>
          {pending ? 'Отправляем…' : 'Отправить на проверку'}
        </Button>
      </div>
    </li>
  );
}

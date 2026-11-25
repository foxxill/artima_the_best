import { useState } from 'react';
import { Link } from 'react-router';
import type { SellerProduct, SellerVariant } from '../../api/types';
import { formatMinor } from '../../lib/money';
import { EmptyState, ErrorBox, PageLoading } from '../../ui/PageState';
import { ProductEditForm } from './ProductEditForm';
import { useAdjustStock, usePublishProduct, useSellerProducts } from './queries';

export function SellerProducts({ shopSlug }: { shopSlug: string }) {
  const products = useSellerProducts(true);
  const publish = usePublishProduct();
  const [actionError, setActionError] = useState<unknown>(null);
  const [editingId, setEditingId] = useState<string | null>(null);

  if (products.isPending) {
    return <PageLoading />;
  }
  if (products.error) {
    return <ErrorBox error={products.error} />;
  }
  if (!products.data || products.data.length === 0) {
    return <EmptyState>Товаров пока нет — создайте черновик в форме ниже.</EmptyState>;
  }

  async function publishProduct(product: SellerProduct) {
    try {
      await publish.mutateAsync(product.id);
      setActionError(null);
    } catch (error) {
      setActionError(error);
    }
  }

  return (
    <div className="space-y-4">
      {actionError ? <ErrorBox error={actionError} /> : null}

      <ul className="space-y-4">
        {products.data.map((product) => (
          <li key={product.id} className="rounded-xl border border-stone-200 bg-white p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="font-medium">{product.title}</h3>
                <p className="text-sm text-stone-500">
                  {product.status} · от {formatMinor(product.priceFromMinor)} · slug: {product.slug}
                </p>
              </div>
              <div className="flex flex-col items-end gap-2 text-sm">
                {product.status === 'PUBLISHED' ? (
                  <Link to={`/shops/${shopSlug}/products/${product.slug}`}>На витрине</Link>
                ) : (
                  <button
                    type="button"
                    disabled={publish.isPending}
                    onClick={() => void publishProduct(product)}
                    className="rounded-md bg-stone-900 px-3 py-1.5 text-white hover:bg-stone-700 disabled:opacity-50"
                  >
                    Опубликовать
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setEditingId(editingId === product.id ? null : product.id)}
                  className="rounded-md border border-stone-300 px-3 py-1 text-stone-700 hover:bg-stone-100"
                >
                  {editingId === product.id ? 'Скрыть форму' : 'Изменить'}
                </button>
              </div>
            </div>

            <ul className="mt-3 space-y-2">
              {product.variants.map((variant) => (
                <StockRow
                  key={variant.id}
                  productId={product.id}
                  variant={variant}
                  onError={setActionError}
                />
              ))}
            </ul>

            {editingId === product.id ? (
              <ProductEditForm product={product} onClose={() => setEditingId(null)} />
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}

interface StockRowProps {
  readonly productId: string;
  readonly variant: SellerVariant;
  readonly onError: (error: unknown) => void;
}

function StockRow({ productId, variant, onError }: StockRowProps) {
  const adjust = useAdjustStock();
  const [unlimited, setUnlimited] = useState(variant.stockQty === null);
  const [qty, setQty] = useState(variant.stockQty === null ? '' : String(variant.stockQty));

  async function save() {
    if (!unlimited) {
      const parsed = Number.parseInt(qty, 10);
      if (!Number.isInteger(parsed) || parsed < 0) {
        onError(new Error('Остаток: целое число ≥ 0 или «безлимит»'));
        return;
      }
    }
    const stockQty = unlimited ? null : Number.parseInt(qty, 10);

    try {
      const updated = await adjust.mutateAsync({
        productId,
        variantId: variant.id,
        body: { stockQty },
      });
      setUnlimited(updated.stockQty === null);
      setQty(updated.stockQty === null ? '' : String(updated.stockQty));
      onError(null);
    } catch (error) {
      onError(error);
    }
  }

  return (
    <li className="flex flex-wrap items-center gap-3 rounded-lg bg-stone-50 px-3 py-2 text-sm">
      <span className="min-w-40 font-medium">{variant.title}</span>
      <span className="text-stone-600">{formatMinor(variant.priceMinor)}</span>
      <span className="text-stone-500">
        {variant.stockQty === null ? 'безлимит' : `${variant.stockQty} шт.`}
        {variant.reservedQty > 0 ? ` · резерв ${variant.reservedQty}` : ''}
      </span>

      <span className="ml-auto flex items-center gap-2">
        <input
          value={qty}
          onChange={(event) => setQty(event.target.value)}
          disabled={unlimited}
          inputMode="numeric"
          aria-label={`Остаток варианта ${variant.title}`}
          className="w-20 rounded-md border border-stone-300 px-2 py-1 disabled:opacity-40"
        />
        <label className="flex items-center gap-1">
          <input
            type="checkbox"
            checked={unlimited}
            onChange={(event) => setUnlimited(event.target.checked)}
          />
          безлимит
        </label>
        <button
          type="button"
          disabled={adjust.isPending}
          onClick={() => void save()}
          className="rounded-md border border-stone-300 px-2 py-1 hover:bg-stone-100 disabled:opacity-50"
        >
          {adjust.isPending ? '…' : 'Сохранить'}
        </button>
      </span>
    </li>
  );
}

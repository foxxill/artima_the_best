import { useState } from 'react';
import { Link } from 'react-router';
import type { SellerVariant } from '../../api/types';
import { formatMinor } from '../../lib/money';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { EmptyState, ErrorBox, PageLoading } from '../../ui/PageState';
import { ProductEditForm } from './ProductEditForm';
import { PRODUCT_STATUS_LABEL } from './labels';
import {
  useAdjustStock,
  useArchiveProduct,
  usePublishProduct,
  useRestoreProduct,
  useSellerProducts,
  useSetProductVisibility,
  useUnpublishProduct,
} from './queries';

export function SellerProducts({ shopSlug }: { shopSlug: string }) {
  const products = useSellerProducts(true);
  const publish = usePublishProduct();
  const unpublish = useUnpublishProduct();
  const archive = useArchiveProduct();
  const restore = useRestoreProduct();
  const visibility = useSetProductVisibility();
  const [actionError, setActionError] = useState<unknown>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const busy =
    publish.isPending ||
    unpublish.isPending ||
    archive.isPending ||
    restore.isPending ||
    visibility.isPending;

  if (products.isPending) {
    return <PageLoading />;
  }
  if (products.error) {
    return <ErrorBox error={products.error} />;
  }
  if (!products.data || products.data.length === 0) {
    return <EmptyState>Товаров пока нет — создайте черновик в форме ниже.</EmptyState>;
  }

  async function runAction(action: () => Promise<unknown>) {
    try {
      await action();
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
          <li key={product.id} className="rounded-card border border-line bg-paper p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-medium">{product.title}</h3>
                  <Badge tone={product.status === 'PUBLISHED' ? 'ink' : 'outline'}>
                    {PRODUCT_STATUS_LABEL[product.status]}
                  </Badge>
                  {product.isHidden ? <Badge tone="signal">скрыт</Badge> : null}
                  {product.moderationHiddenAt ? (
                    <Badge tone="signal">скрыт модератором</Badge>
                  ) : null}
                </div>
                <p className="text-sm text-muted">
                  от {formatMinor(product.priceFromMinor)} · slug: {product.slug}
                </p>
                {product.moderationHiddenAt ? (
                  <p className="text-sm text-muted">
                    Модератор: {product.moderationNote ?? 'сообщение не указано'}
                  </p>
                ) : null}
              </div>
              <div className="flex max-w-full flex-wrap items-center justify-end gap-2 text-sm">
                {product.status === 'PUBLISHED' &&
                !product.isHidden &&
                !product.moderationHiddenAt ? (
                  <Link
                    to={`/shops/${shopSlug}/products/${product.slug}`}
                    className="whitespace-nowrap text-sm"
                  >
                    На витрине
                  </Link>
                ) : null}

                {product.status === 'DRAFT' ? (
                  <Button
                    size="sm"
                    disabled={busy}
                    onClick={() => void runAction(() => publish.mutateAsync(product.id))}
                  >
                    Опубликовать
                  </Button>
                ) : null}

                {product.status === 'PUBLISHED' ? (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={busy}
                    onClick={() => void runAction(() => unpublish.mutateAsync(product.id))}
                  >
                    Снять с публикации
                  </Button>
                ) : null}

                {product.status === 'PUBLISHED' ? (
                  <>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={busy}
                      onClick={() =>
                        void runAction(() =>
                          visibility.mutateAsync({
                            productId: product.id,
                            isHidden: !product.isHidden,
                          }),
                        )
                      }
                    >
                      {product.isHidden ? 'Показать' : 'Скрыть'}
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={busy}
                      onClick={() => void runAction(() => archive.mutateAsync(product.id))}
                    >
                      В архив
                    </Button>
                  </>
                ) : product.status === 'DRAFT' ? (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={busy}
                    onClick={() => void runAction(() => archive.mutateAsync(product.id))}
                  >
                    В архив
                  </Button>
                ) : (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={busy}
                    onClick={() => void runAction(() => restore.mutateAsync(product.id))}
                  >
                    Восстановить
                  </Button>
                )}

                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setEditingId(editingId === product.id ? null : product.id)}
                >
                  {editingId === product.id ? 'Скрыть форму' : 'Изменить'}
                </Button>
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
    <li className="flex flex-wrap items-center gap-3 rounded-card bg-paper px-3 py-2 text-sm">
      <span className="min-w-40 font-medium">{variant.title}</span>
      <span className="text-muted">{formatMinor(variant.priceMinor)}</span>
      <span className="text-muted">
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
          className="w-20 rounded-card border border-line px-2 py-1 disabled:opacity-40"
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
          className="rounded-card border border-line px-2 py-1 hover:bg-line/30 disabled:opacity-50"
        >
          {adjust.isPending ? '…' : 'Сохранить'}
        </button>
      </span>
    </li>
  );
}

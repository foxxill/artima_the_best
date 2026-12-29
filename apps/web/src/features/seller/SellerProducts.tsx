import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { ApiError } from '../../api/client';
import type {
  BulkProductPatch,
  BulkProductsInput,
  PublicTaxonomyDefinition,
  SellerVariant,
} from '../../api/types';
import { productPath } from '../../app/paths';
import { formatMinor } from '../../lib/money';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { EmptyState, ErrorBox, PageLoading } from '../../ui/PageState';
import { useToast } from '../../ui/Toaster';
import { flattenCategories, type CategoryOption } from '../catalog/categories';
import { useCategories } from '../catalog/queries';
import { attributeNamesForCodes, missingAttributeCodes } from '../taxonomy/draft';
import { useTaxonomy } from '../taxonomy/queries';
import { ProductEditForm } from './ProductEditForm';
import { PRODUCT_STATUS_LABEL } from './labels';
import {
  useAdjustStock,
  useArchiveProduct,
  useBulkUpdateProducts,
  useDeleteProduct,
  useDuplicateProduct,
  usePublishProduct,
  useRestoreProduct,
  useSellerProducts,
  useSetProductVisibility,
  useUnpublishProduct,
} from './queries';

export function SellerProducts() {
  const products = useSellerProducts(true);
  const publish = usePublishProduct();
  const unpublish = useUnpublishProduct();
  const archive = useArchiveProduct();
  const restore = useRestoreProduct();
  const remove = useDeleteProduct();
  const visibility = useSetProductVisibility();
  const bulk = useBulkUpdateProducts();
  const duplicate = useDuplicateProduct();
  const toast = useToast();
  const categories = useCategories();
  const taxonomy = useTaxonomy();
  const categoryOptions = useMemo(() => flattenCategories(categories.data ?? []), [categories.data]);
  const [actionError, setActionError] = useState<unknown>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  /** Черновик, для которого удаление подтверждается вторым нажатием (этап 2.5). */
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<readonly string[]>([]);
  const [bulkError, setBulkError] = useState<unknown>(null);
  const [bulkFailures, setBulkFailures] = useState<
    readonly { readonly productId: string; readonly code: string }[]
  >([]);
  const busy =
    publish.isPending ||
    unpublish.isPending ||
    archive.isPending ||
    restore.isPending ||
    remove.isPending ||
    visibility.isPending ||
    bulk.isPending ||
    duplicate.isPending;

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

  function toggleSelected(productId: string) {
    setSelectedIds((current) =>
      current.includes(productId)
        ? current.filter((id) => id !== productId)
        : [...current, productId],
    );
  }

  /** Массовая операция: тост по итогу и список отказов с кодом. */
  async function runBulk(input: Omit<BulkProductsInput, 'productIds'>) {
    setBulkError(null);
    setBulkFailures([]);
    try {
      const result = await bulk.mutateAsync({ productIds: selectedIds, ...input });
      if (result.failed.length === 0) {
        toast.success(`Обновлено: ${result.updated.length}`);
        setSelectedIds([]);
      } else {
        toast.info(`Обновлено: ${result.updated.length}, ошибок: ${result.failed.length}`);
        setBulkFailures(result.failed);
        const failedIds = new Set(result.failed.map((item) => item.productId));
        setSelectedIds((current) => current.filter((id) => failedIds.has(id)));
      }
    } catch (error) {
      setBulkError(error);
    }
  }

  async function copyProduct(productId: string) {
    try {
      const copy = await duplicate.mutateAsync(productId);
      toast.success(`Копия «${copy.title}» создана черновиком`);
      setActionError(null);
    } catch (error) {
      setActionError(error);
    }
  }

  /** Удаление черновика (этап 2.5): товар с заказами вернёт `409 PRODUCT_HAS_ORDERS`. */
  async function removeProduct(productId: string) {
    try {
      await remove.mutateAsync(productId);
      setConfirmDeleteId(null);
      setActionError(null);
      toast.success('Черновик удалён');
    } catch (error) {
      setActionError(error);
    }
  }

  return (
    <div className="space-y-4">
      {actionError ? (
        <ActionError error={actionError} definitions={taxonomy.data?.definitions ?? []} />
      ) : null}

      {selectedIds.length > 0 ? (
        <BulkPanel
          count={selectedIds.length}
          pending={bulk.isPending}
          categories={categoryOptions}
          error={bulkError}
          failures={bulkFailures}
          onClear={() => {
            setSelectedIds([]);
            setBulkFailures([]);
            setBulkError(null);
          }}
          onPatch={(patch) => void runBulk({ patch })}
          onAction={(action) => void runBulk({ action })}
        />
      ) : null}

      <ul className="space-y-4">
        {products.data.map((product) => (
          <li key={product.id} className="rounded-card border border-line bg-paper p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="checkbox"
                    className="h-4 w-4"
                    aria-label={`Выбрать ${product.title}`}
                    checked={selectedIds.includes(product.id)}
                    onChange={() => toggleSelected(product.id)}
                  />
                  <h3 className="font-medium">{product.title}</h3>
                  <Badge tone={product.status === 'PUBLISHED' ? 'ink' : 'outline'}>
                    {PRODUCT_STATUS_LABEL[product.status]}
                  </Badge>
                  {product.isHidden ? <Badge tone="signal">скрыт</Badge> : null}
                  {product.moderationHiddenAt ? (
                    <Badge tone="signal">скрыт модератором</Badge>
                  ) : null}
                  {product.status === 'DRAFT' && product.scheduledPublishAt ? (
                    <Badge tone="outline">
                      Запланирован: {new Date(product.scheduledPublishAt).toLocaleString('ru-RU')}
                    </Badge>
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
                    to={productPath(product.slug, product.id)}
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
                  disabled={busy}
                  onClick={() => void copyProduct(product.id)}
                >
                  Копировать
                </Button>
                {product.status === 'DRAFT' ? (
                  confirmDeleteId === product.id ? (
                    <>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={busy}
                        onClick={() => void removeProduct(product.id)}
                      >
                        Удалить навсегда
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setConfirmDeleteId(null)}
                      >
                        Отмена
                      </Button>
                    </>
                  ) : (
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={busy}
                      onClick={() => setConfirmDeleteId(product.id)}
                    >
                      Удалить
                    </Button>
                  )
                ) : null}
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

interface BulkPanelProps {
  readonly count: number;
  readonly pending: boolean;
  readonly categories: readonly CategoryOption[];
  readonly error: unknown;
  readonly failures: readonly { readonly productId: string; readonly code: string }[];
  readonly onClear: () => void;
  readonly onPatch: (patch: BulkProductPatch) => void;
  readonly onAction: (action: 'publish' | 'unpublish' | 'archive') => void;
}

/** Панель массовых действий (этап 6): показывается, когда выбраны товары. */
function BulkPanel({
  count,
  pending,
  categories,
  error,
  failures,
  onClear,
  onPatch,
  onAction,
}: BulkPanelProps) {
  const [leadTime, setLeadTime] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);

  function applyLeadTime() {
    const value = leadTime.trim();
    if (value.length === 0) {
      setLocalError(null);
      onPatch({ leadTimeDays: null });
      return;
    }
    const parsed = Number.parseInt(value, 10);
    if (!Number.isInteger(parsed) || parsed < 0 || parsed > 60 || String(parsed) !== value) {
      setLocalError('Срок: целое число 0–60 или пусто (срок не указан)');
      return;
    }
    setLocalError(null);
    onPatch({ leadTimeDays: parsed });
  }

  return (
    <section
      aria-label="Массовые действия"
      className="space-y-3 rounded-card border border-line bg-card p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-bold">Выбрано товаров: {count}</p>
        <Button size="sm" variant="outline" disabled={pending} onClick={onClear}>
          Снять выделение
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" disabled={pending} onClick={() => onAction('publish')}>
          Опубликовать
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={pending}
          onClick={() => onAction('unpublish')}
        >
          Снять с публикации
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={pending}
          onClick={() => onPatch({ isHidden: true })}
        >
          Скрыть с витрины
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={pending}
          onClick={() => onPatch({ isHidden: false })}
        >
          Показать на витрине
        </Button>
        <Button size="sm" variant="outline" disabled={pending} onClick={() => onAction('archive')}>
          В архив
        </Button>
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <label className="block text-sm" htmlFor="bulk-lead-time">
          Срок изготовления, дней
          <input
            id="bulk-lead-time"
            value={leadTime}
            onChange={(event) => setLeadTime(event.target.value)}
            inputMode="numeric"
            placeholder="0–60 или пусто"
            className="mt-1 w-36 rounded-card border border-line px-2 py-1.5 text-sm"
          />
        </label>
        <Button size="sm" variant="outline" disabled={pending} onClick={applyLeadTime}>
          Применить срок
        </Button>

        <label className="block text-sm" htmlFor="bulk-category">
          Категория
          <select
            id="bulk-category"
            value={categoryId}
            onChange={(event) => setCategoryId(event.target.value)}
            className="mt-1 w-56 rounded-card border border-line bg-white px-2 py-1.5 text-sm"
          >
            <option value="">Выберите категорию</option>
            {categories.map((option) => (
              <option key={option.id} value={option.id}>
                {`${'— '.repeat(option.depth)}${option.name}`}
              </option>
            ))}
          </select>
        </label>
        <Button
          size="sm"
          variant="outline"
          disabled={pending || categoryId.length === 0}
          onClick={() => onPatch({ categoryId })}
        >
          Сменить категорию
        </Button>
      </div>

      {localError ? <p className="text-xs font-medium text-signal-strong">{localError}</p> : null}
      {error ? <ErrorBox error={error} /> : null}
      {failures.length > 0 ? (
        <div className="space-y-1 text-xs text-signal-strong">
          <p className="font-medium">Не удалось обновить:</p>
          <ul className="space-y-0.5">
            {failures.map((failure) => (
              <li key={failure.productId}>
                {failure.productId}: {failure.code}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}


/**
 * Ошибка действия в списке: `422 ATTRIBUTE_REQUIRED` показываем названиями характеристик
 * (`details.missing` → `name` из живого словаря), остальное — обычным `ErrorBox`.
 */
function ActionError({
  error,
  definitions,
}: {
  readonly error: unknown;
  readonly definitions: readonly PublicTaxonomyDefinition[];
}) {
  if (error instanceof ApiError && error.code === 'ATTRIBUTE_REQUIRED') {
    const names = attributeNamesForCodes(definitions, missingAttributeCodes(error.details));
    return (
      <div
        role="alert"
        className="rounded-card border border-signal/30 bg-white px-4 py-3 text-sm text-ink"
      >
        Для публикации заполните характеристики:{' '}
        {names.length > 0 ? names.join(', ') : 'обязательные поля категории'}. Черновик можно
        сохранить и так.
      </div>
    );
  }
  return <ErrorBox error={error} />;
}


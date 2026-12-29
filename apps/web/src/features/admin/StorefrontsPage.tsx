import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { listBrandDirectory } from '../../api/brands';
import { listAdminCollections } from '../../api/collections';
import { getAdminStorefront, saveAdminStorefront } from '../../api/home';
import type {
  AdminStorefrontSlot,
  StorefrontPlace,
  StorefrontSlotInput,
  StorefrontSlotTarget,
} from '../../api/types';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { EmptyState, ErrorBox, PageLoading } from '../../ui/PageState';
import { useToast } from '../../ui/Toaster';
import { useCategories } from '../catalog/queries';
import { useSearchProducts } from '../search/queries';

const TARGET_LABEL: Readonly<Record<StorefrontSlotTarget, string>> = {
  COLLECTION: 'Подборка',
  PRODUCT: 'Товар',
  BRAND: 'Бренд',
  CATEGORY: 'Раздел',
};

/** Черновик слота в форме: даты — `YYYY-MM-DD`, порядок задаёт позиция в массиве. */
interface DraftSlot {
  readonly key: string;
  readonly targetType: StorefrontSlotTarget;
  readonly targetId: string;
  readonly targetTitle: string | null;
  readonly title: string;
  readonly startsAt: string;
  readonly endsAt: string;
}

function toDateInput(value: string | null): string {
  return value ? value.slice(0, 10) : '';
}

function toIso(value: string): string | null {
  return value ? new Date(`${value}T00:00:00.000Z`).toISOString() : null;
}

function toDraft(slot: AdminStorefrontSlot): DraftSlot {
  return {
    key: slot.id,
    targetType: slot.targetType,
    targetId: slot.targetId,
    targetTitle: slot.targetTitle,
    title: slot.title ?? '',
    startsAt: toDateInput(slot.startsAt),
    endsAt: toDateInput(slot.endsAt),
  };
}

/**
 * Конструктор витрины (`ADM-27`, этап 4.6): слоты главной и категорий. Порядок блоков
 * задаёт порядок списка; период — даты начала и окончания; слоты «продвижение» не
 * создаются (`D-14`). Доступно `ADMIN` и `EDITOR`.
 */
export function StorefrontsPage() {
  const client = useQueryClient();
  const toast = useToast();
  const categories = useCategories();
  const [place, setPlace] = useState<StorefrontPlace>('HOME');
  const [categorySlug, setCategorySlug] = useState('');
  const [drafts, setDrafts] = useState<DraftSlot[]>([]);
  const [loadedKey, setLoadedKey] = useState('');
  const [error, setError] = useState<unknown>(null);

  const activeCategory = place === 'CATEGORY' ? categorySlug : undefined;
  const storefront = useQuery({
    queryKey: ['admin-storefront', place, activeCategory ?? ''] as const,
    queryFn: () => getAdminStorefront(place, activeCategory),
    enabled: place === 'HOME' || categorySlug.length > 0,
  });

  // Черновик пересобирается из ответа сервера при смене места или после сохранения:
  // состояние подстраивается под новые данные в рендере, без эффекта и лишнего кадра.
  const dataKey = `${place}:${activeCategory ?? ''}:${String(storefront.dataUpdatedAt)}`;
  if (storefront.data && loadedKey !== dataKey) {
    setLoadedKey(dataKey);
    setDrafts(storefront.data.slots.map(toDraft));
  }

  const [targetType, setTargetType] = useState<StorefrontSlotTarget>('COLLECTION');
  const [targetId, setTargetId] = useState('');
  const [targetTitle, setTargetTitle] = useState('');
  const [slotTitle, setSlotTitle] = useState('');
  const [startsAt, setStartsAt] = useState('');
  const [endsAt, setEndsAt] = useState('');
  const [productQuery, setProductQuery] = useState('');
  const [appliedQuery, setAppliedQuery] = useState('');

  const collections = useQuery({ queryKey: ['admin-collections'], queryFn: listAdminCollections });
  const brands = useQuery({
    queryKey: ['brand-directory', 'all'],
    queryFn: () => listBrandDirectory(),
  });
  const search = useSearchProducts({ q: appliedQuery, inStock: false });

  function resetPicker(): void {
    setTargetId('');
    setTargetTitle('');
  }

  function addSlot(): void {
    if (targetId === '') {
      return;
    }
    setDrafts((current) => [
      ...current,
      {
        key: `new-${String(Date.now())}-${String(current.length)}`,
        targetType,
        targetId,
        targetTitle: targetTitle.length > 0 ? targetTitle : null,
        title: slotTitle.trim(),
        startsAt,
        endsAt,
      },
    ]);
    resetPicker();
    setSlotTitle('');
    setStartsAt('');
    setEndsAt('');
  }

  function move(index: number, delta: -1 | 1): void {
    setDrafts((current) => {
      const target = index + delta;
      if (target < 0 || target >= current.length) {
        return current;
      }
      const next = [...current];
      const [item] = next.splice(index, 1);
      if (item) {
        next.splice(target, 0, item);
      }
      return next;
    });
  }

  function removeSlot(key: string): void {
    setDrafts((current) => current.filter((slot) => slot.key !== key));
  }

  const saveMutation = useMutation({
    mutationFn: () =>
      saveAdminStorefront(
        place,
        activeCategory,
        drafts.map<StorefrontSlotInput>((slot) => ({
          source: 'EDITORIAL',
          targetType: slot.targetType,
          targetId: slot.targetId,
          title: slot.title.trim().length > 0 ? slot.title.trim() : null,
          startsAt: toIso(slot.startsAt),
          endsAt: toIso(slot.endsAt),
        })),
      ),
    onSuccess: async () => {
      toast.success('Витрина сохранена');
      await client.invalidateQueries({ queryKey: ['admin-storefront'] });
      await client.invalidateQueries({ queryKey: ['home'] });
    },
  });

  function submit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setError(null);
    saveMutation.mutateAsync().catch((failure: unknown) => setError(failure));
  }

  const needsCategory = place === 'CATEGORY' && categorySlug.length === 0;

  return (
    <section className="space-y-6">
      <div>
        <h2 className="font-display text-xl font-extrabold uppercase tracking-[-0.02em]">
          Витрина
        </h2>
        <p className="mt-1 text-sm text-muted">
          Слоты главной и категорий: порядок блоков, период показа и объект. Скрытый товар
          или бренд выпадает из выдачи, а пустой слот заменяется фолбэком (новинки, новые
          бренды, подборки). Слоты «продвижение» не создаются.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-4 text-sm">
        <label className="flex items-center gap-2">
          <input
            type="radio"
            name="place"
            checked={place === 'HOME'}
            onChange={() => setPlace('HOME')}
          />
          Главная
        </label>
        <label className="flex items-center gap-2">
          <input
            type="radio"
            name="place"
            checked={place === 'CATEGORY'}
            onChange={() => setPlace('CATEGORY')}
          />
          Категория
        </label>
        {place === 'CATEGORY' ? (
          <label className="flex items-center gap-2">
            Раздел
            <select
              value={categorySlug}
              onChange={(event) => setCategorySlug(event.target.value)}
              aria-label="Раздел витрины"
              className="rounded-card border border-line px-3 py-2"
            >
              <option value="">Выберите раздел</option>
              {(categories.data ?? []).map((node) => (
                <option key={node.slug} value={node.slug}>
                  {node.name}
                </option>
              ))}
            </select>
          </label>
        ) : null}
      </div>

      {needsCategory ? (
        <EmptyState>Выберите раздел — слоты категории хранятся отдельно для каждого.</EmptyState>
      ) : storefront.isPending ? (
        <PageLoading />
      ) : storefront.error ? (
        <ErrorBox error={storefront.error} />
      ) : (
        <form onSubmit={submit} className="space-y-4">
          {drafts.length === 0 ? (
            <EmptyState>Слотов нет — на витрине работает фолбэк.</EmptyState>
          ) : (
            <ol className="divide-y divide-line rounded-card border border-line bg-paper">
              {drafts.map((slot, index) => (
                <li
                  key={slot.key}
                  className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3"
                >
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
                      {slot.targetTitle ?? `Недоступный объект · ${slot.targetId}`}
                      <Badge tone="outline">{TARGET_LABEL[slot.targetType]}</Badge>
                      {slot.title ? <Badge tone="ink">{slot.title}</Badge> : null}
                    </p>
                    <p className="text-xs text-muted">
                      {slot.startsAt || slot.endsAt
                        ? `Период: ${slot.startsAt || '…'} — ${slot.endsAt || '…'}`
                        : 'Без ограничения по периоду'}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={index === 0}
                      onClick={() => move(index, -1)}
                      aria-label="Выше"
                    >
                      ↑
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={index === drafts.length - 1}
                      onClick={() => move(index, 1)}
                      aria-label="Ниже"
                    >
                      ↓
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => removeSlot(slot.key)}
                    >
                      Убрать
                    </Button>
                  </div>
                </li>
              ))}
            </ol>
          )}

          <div className="space-y-3 rounded-card border border-line bg-paper p-4">
            <h3 className="text-sm font-bold">Новый слот</h3>
            <div className="flex flex-wrap gap-3 text-sm">
              <label className="flex items-center gap-2">
                Объект
                <select
                  value={targetType}
                  onChange={(event) => {
                    setTargetType(event.target.value as StorefrontSlotTarget);
                    resetPicker();
                  }}
                  aria-label="Тип объекта слота"
                  className="rounded-card border border-line px-3 py-2"
                >
                  {(Object.keys(TARGET_LABEL) as StorefrontSlotTarget[]).map((type) => (
                    <option key={type} value={type}>
                      {TARGET_LABEL[type]}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {targetType === 'COLLECTION' ? (
              <label className="block text-sm">
                Подборка
                <select
                  value={targetId}
                  onChange={(event) => {
                    const id = event.target.value;
                    const found = (collections.data ?? []).find((item) => item.id === id);
                    setTargetId(id);
                    setTargetTitle(found?.title ?? '');
                  }}
                  className="mt-1 w-full rounded-card border border-line px-3 py-2"
                >
                  <option value="">Выберите подборку</option>
                  {(collections.data ?? [])
                    .filter((item) => item.status === 'PUBLISHED')
                    .map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.title}
                      </option>
                    ))}
                </select>
              </label>
            ) : null}

            {targetType === 'PRODUCT' ? (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <input
                    value={productQuery}
                    onChange={(event) => setProductQuery(event.target.value)}
                    placeholder="Название товара для поиска"
                    aria-label="Поиск товара для слота"
                    className="min-w-60 flex-1 rounded-card border border-line px-3 py-2"
                  />
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => setAppliedQuery(productQuery.trim())}
                  >
                    Найти
                  </Button>
                </div>
                {appliedQuery.length === 0 ? (
                  <p className="text-xs text-muted">
                    Найдите товар: поиск идёт по опубликованным.
                  </p>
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
                          onClick={() => {
                            setTargetId(item.id);
                            setTargetTitle(item.title);
                          }}
                        >
                          {targetId === item.id ? 'Выбран' : 'Выбрать'}
                        </Button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ) : null}

            {targetType === 'BRAND' ? (
              <label className="block text-sm">
                Бренд
                <select
                  value={targetId}
                  onChange={(event) => {
                    const id = event.target.value;
                    const found = (brands.data?.items ?? []).find((item) => item.shop.id === id);
                    setTargetId(id);
                    setTargetTitle(found?.shop.name ?? '');
                  }}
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
            ) : null}

            {targetType === 'CATEGORY' ? (
              <label className="block text-sm">
                Раздел
                <select
                  value={targetId}
                  onChange={(event) => {
                    const slug = event.target.value;
                    const found = (categories.data ?? []).find((node) => node.slug === slug);
                    setTargetId(slug);
                    setTargetTitle(found?.name ?? '');
                  }}
                  className="mt-1 w-full rounded-card border border-line px-3 py-2"
                >
                  <option value="">Выберите раздел</option>
                  {(categories.data ?? []).map((node) => (
                    <option key={node.slug} value={node.slug}>
                      {node.name}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}

            <div className="grid gap-3 sm:grid-cols-3">
              <label className="block text-sm">
                Заголовок блока (необязательно)
                <input
                  value={slotTitle}
                  onChange={(event) => setSlotTitle(event.target.value)}
                  maxLength={120}
                  className="mt-1 w-full rounded-card border border-line px-3 py-2"
                />
              </label>
              <label className="block text-sm">
                Начало показа
                <input
                  type="date"
                  value={startsAt}
                  onChange={(event) => setStartsAt(event.target.value)}
                  className="mt-1 w-full rounded-card border border-line px-3 py-2"
                />
              </label>
              <label className="block text-sm">
                Окончание показа
                <input
                  type="date"
                  value={endsAt}
                  onChange={(event) => setEndsAt(event.target.value)}
                  className="mt-1 w-full rounded-card border border-line px-3 py-2"
                />
              </label>
            </div>

            <Button type="button" size="sm" disabled={targetId === ''} onClick={addSlot}>
              Добавить слот
            </Button>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" disabled={saveMutation.isPending}>
              {saveMutation.isPending ? 'Сохраняем…' : 'Сохранить витрину'}
            </Button>
            <Link to="/" className="text-sm font-bold underline underline-offset-4">
              Открыть главную
            </Link>
          </div>
          {error ? <ErrorBox error={error} /> : null}
        </form>
      )}
    </section>
  );
}


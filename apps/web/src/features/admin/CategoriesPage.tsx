import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import {
  createCategory,
  deleteCategory,
  listAdminCategories,
  updateCategory,
} from '../../api/catalog';
import type { AdminCategory, CreateCategoryInput, UpdateCategoryInput } from '../../api/types';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { EmptyState, ErrorBox, PageLoading } from '../../ui/PageState';
import { useToast } from '../../ui/Toaster';

const ADMIN_CATEGORIES_KEY = ['admin-categories'] as const;

function invalidateCategories(client: QueryClient): Promise<unknown> {
  return Promise.all([
    client.invalidateQueries({ queryKey: ADMIN_CATEGORIES_KEY }),
    client.invalidateQueries({ queryKey: ['categories'] }),
    client.invalidateQueries({ queryKey: ['products'] }),
    client.invalidateQueries({ queryKey: ['search'] }),
    // Скрытие категории меняет живой словарь характеристик (этап 1.2).
    client.invalidateQueries({ queryKey: ['taxonomy'] }),
  ]);
}

/** Пустое поле в форме правки означает «очистить»: сервер ждёт `null`. */
function emptyToNull(value: string): string | null {
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

interface ParentOption {
  readonly id: string;
  readonly name: string;
  readonly depth: number;
}

/** Плоский список для `<select>`; `skipId` исключает категорию и всё её поддерево. */
function flattenForParent(
  nodes: readonly AdminCategory[],
  depth = 0,
  skipId?: string,
): ParentOption[] {
  const options: ParentOption[] = [];
  for (const node of nodes) {
    if (node.id === skipId) {
      continue;
    }
    options.push({ id: node.id, name: node.name, depth });
    options.push(...flattenForParent(node.children, depth + 1, skipId));
  }
  return options;
}

function parentLabel(option: ParentOption): string {
  return `${'— '.repeat(option.depth)}${option.name}`;
}

/**
 * Категории (этап 4 «Демо v2», только `ADMIN`): дерево со счётчиком товаров,
 * создание, переименование/перенос, порядок и удаление пустых. Витрина читает
 * `GET /api/categories` и обновляется инвалидацией кэша.
 */
export function CategoriesPage() {
  const client = useQueryClient();
  const toast = useToast();
  const categories = useQuery({
    queryKey: ADMIN_CATEGORIES_KEY,
    queryFn: listAdminCategories,
  });
  const [name, setName] = useState('');
  const [parentId, setParentId] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [seoTitle, setSeoTitle] = useState('');
  const [seoDescription, setSeoDescription] = useState('');
  const [heroText, setHeroText] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<unknown>(null);

  const createMutation = useMutation({
    mutationFn: (input: CreateCategoryInput) => createCategory(input),
    onSuccess: async (created) => {
      toast.success(`Категория «${created.name}» создана`);
      setName('');
      setParentId('');
      setIsActive(true);
      setSeoTitle('');
      setSeoDescription('');
      setHeroText('');
      await invalidateCategories(client);
    },
  });

  async function submitCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitError(null);
    const trimmedName = name.trim();
    if (trimmedName.length < 2) {
      setFormError('Название: минимум 2 символа');
      return;
    }
    setFormError(null);
    const input: CreateCategoryInput = {
      name: trimmedName,
      ...(parentId ? { parentId } : {}),
      ...(isActive ? {} : { isActive: false }),
      ...(emptyToNull(seoTitle) === null ? {} : { seoTitle: emptyToNull(seoTitle) }),
      ...(emptyToNull(seoDescription) === null
        ? {}
        : { seoDescription: emptyToNull(seoDescription) }),
      ...(emptyToNull(heroText) === null ? {} : { heroText: emptyToNull(heroText) }),
    };
    try {
      await createMutation.mutateAsync(input);
    } catch (error) {
      setSubmitError(error);
    }
  }

  if (categories.isPending) {
    return <PageLoading />;
  }
  if (categories.error) {
    return <ErrorBox error={categories.error} />;
  }

  const tree = categories.data;

  return (
    <section className="space-y-6">
      <div>
        <h2 className="font-display text-xl font-extrabold uppercase tracking-[-0.02em]">
          Категории
        </h2>
        <p className="mt-1 text-sm text-muted">
          Дерево разделов витрины. Переименование и перенос сразу меняют путь и поиск;
          адрес категории не меняется. Удалить можно только категорию без товаров и
          подкатегорий.
        </p>
      </div>

      <form
        onSubmit={(event) => void submitCreate(event)}
        className="space-y-3 rounded-card border border-line bg-paper p-4"
      >
        <h3 className="text-sm font-bold">Новая категория</h3>
        <p className="text-xs text-muted">
          Адрес категории создастся из названия автоматически.
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-sm">
            Название
            <input
              value={name}
              aria-label="Название новой категории"
              placeholder="Например, Светильники"
              onChange={(event) => setName(event.target.value)}
              className="mt-1 w-full rounded-card border border-line px-3 py-2"
            />
          </label>
          <label className="block text-sm">
            Родитель
            <select
              value={parentId}
              aria-label="Родитель новой категории"
              onChange={(event) => setParentId(event.target.value)}
              className="mt-1 w-full rounded-card border border-line px-3 py-2"
            >
              <option value="">Без родителя</option>
              {flattenForParent(tree).map((option) => (
                <option key={option.id} value={option.id}>
                  {parentLabel(option)}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={isActive}
            aria-label="Показывать новую категорию на витрине"
            onChange={(event) => setIsActive(event.target.checked)}
          />
          Показывать на витрине
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-sm">
            SEO-заголовок
            <input
              value={seoTitle}
              maxLength={120}
              aria-label="SEO-заголовок новой категории"
              onChange={(event) => setSeoTitle(event.target.value)}
              className="mt-1 w-full rounded-card border border-line px-3 py-2"
            />
          </label>
          <label className="block text-sm">
            Текст на странице категории
            <textarea
              rows={2}
              value={heroText}
              maxLength={500}
              aria-label="Текст новой категории"
              onChange={(event) => setHeroText(event.target.value)}
              className="mt-1 w-full rounded-card border border-line px-3 py-2"
            />
          </label>
          <label className="block text-sm sm:col-span-2">
            SEO-описание
            <textarea
              rows={2}
              value={seoDescription}
              maxLength={300}
              aria-label="SEO-описание новой категории"
              onChange={(event) => setSeoDescription(event.target.value)}
              className="mt-1 w-full rounded-card border border-line px-3 py-2"
            />
          </label>
        </div>
        {formError ? (
          <p role="alert" className="text-sm text-signal-strong">
            {formError}
          </p>
        ) : null}
        {submitError ? <ErrorBox error={submitError} /> : null}
        <Button type="submit" disabled={createMutation.isPending}>
          {createMutation.isPending ? 'Создаём…' : 'Создать категорию'}
        </Button>
      </form>

      {tree.length === 0 ? (
        <EmptyState>Категорий пока нет — создайте первый раздел.</EmptyState>
      ) : (
        <ul className="space-y-2">
          {tree.map((node, index) => (
            <CategoryRow
              key={node.id}
              node={node}
              depth={0}
              siblings={tree}
              index={index}
              all={tree}
            />
          ))}
        </ul>
      )}
    </section>
  );
}

interface CategoryRowProps {
  readonly node: AdminCategory;
  readonly depth: number;
  readonly siblings: readonly AdminCategory[];
  readonly index: number;
  /** Полное дерево: для выбора нового родителя в форме правки. */
  readonly all: readonly AdminCategory[];
}

/** Строка дерева: действия, форма правки/переноса, подтверждение удаления и дети. */
function CategoryRow({ node, depth, siblings, index, all }: CategoryRowProps) {
  const client = useQueryClient();
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [name, setName] = useState(node.name);
  const [parentId, setParentId] = useState(node.parentId ?? '');
  const [isActive, setIsActive] = useState(node.isActive);
  const [seoTitle, setSeoTitle] = useState(node.seoTitle ?? '');
  const [seoDescription, setSeoDescription] = useState(node.seoDescription ?? '');
  const [heroText, setHeroText] = useState(node.heroText ?? '');
  const [editError, setEditError] = useState<string | null>(null);

  const updateMutation = useMutation({
    mutationFn: (input: UpdateCategoryInput) => updateCategory(node.id, input),
    onSuccess: async (updated) => {
      toast.success(`Категория «${updated.name}» сохранена`);
      setEditing(false);
      await invalidateCategories(client);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: () => deleteCategory(node.id),
    onSuccess: async () => {
      toast.success(`Категория «${node.name}» удалена`);
      setConfirming(false);
      await invalidateCategories(client);
    },
  });

  const orderMutation = useMutation({
    mutationFn: async (direction: -1 | 1): Promise<boolean> => {
      const next = index + direction;
      if (next < 0 || next >= siblings.length) {
        return false;
      }
      const order = [...siblings];
      const current = order[index];
      const neighbor = order[next];
      if (!current || !neighbor) {
        return false;
      }
      order[index] = neighbor;
      order[next] = current;
      // Порядок выравниваем по индексам: дубли позиций у старых записей не мешают.
      for (const [position, item] of order.entries()) {
        if (item.position !== position) {
          await updateCategory(item.id, { position });
        }
      }
      return true;
    },
    onSuccess: async (moved) => {
      if (!moved) {
        return;
      }
      toast.success('Порядок сохранён');
      await invalidateCategories(client);
    },
  });

  function toggleEdit() {
    setEditing((current) => !current);
    setName(node.name);
    setParentId(node.parentId ?? '');
    setIsActive(node.isActive);
    setSeoTitle(node.seoTitle ?? '');
    setSeoDescription(node.seoDescription ?? '');
    setHeroText(node.heroText ?? '');
    setEditError(null);
    updateMutation.reset();
  }

  function submitEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmedName = name.trim();
    if (trimmedName.length < 2) {
      setEditError('Название: минимум 2 символа');
      return;
    }
    setEditError(null);
    const changes: {
      name?: string;
      parentId?: string | null;
      isActive?: boolean;
      seoTitle?: string | null;
      seoDescription?: string | null;
      heroText?: string | null;
    } = {};
    if (trimmedName !== node.name) {
      changes.name = trimmedName;
    }
    const nextParentId = parentId === '' ? null : parentId;
    if (nextParentId !== node.parentId) {
      changes.parentId = nextParentId;
    }
    if (isActive !== node.isActive) {
      changes.isActive = isActive;
    }
    const nextSeoTitle = emptyToNull(seoTitle);
    if (nextSeoTitle !== node.seoTitle) {
      changes.seoTitle = nextSeoTitle;
    }
    const nextSeoDescription = emptyToNull(seoDescription);
    if (nextSeoDescription !== node.seoDescription) {
      changes.seoDescription = nextSeoDescription;
    }
    const nextHeroText = emptyToNull(heroText);
    if (nextHeroText !== node.heroText) {
      changes.heroText = nextHeroText;
    }
    if (Object.keys(changes).length === 0) {
      setEditing(false);
      return;
    }
    updateMutation.mutate(changes);
  }

  return (
    <li className="space-y-2">
      <div className="rounded-card border border-line bg-paper p-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-medium">{node.name}</h3>
              <span className="text-xs text-muted">/{node.slug}</span>
              {depth === 0 ? <Badge tone="outline">раздел</Badge> : null}
              {node.isActive ? null : <Badge tone="signal">скрыта</Badge>}
            </div>
            <p className="text-xs text-muted">
              {node.path} · товаров: {node.productCount}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              aria-label={`Поднять ${node.name}`}
              disabled={index === 0 || orderMutation.isPending}
              onClick={() => orderMutation.mutate(-1)}
            >
              Вверх
            </Button>
            <Button
              variant="outline"
              size="sm"
              aria-label={`Опустить ${node.name}`}
              disabled={index === siblings.length - 1 || orderMutation.isPending}
              onClick={() => orderMutation.mutate(1)}
            >
              Вниз
            </Button>
            <Button
              variant="outline"
              size="sm"
              aria-label={`Изменить ${node.name}`}
              onClick={toggleEdit}
            >
              {editing ? 'Закрыть' : 'Изменить'}
            </Button>
            <Button
              variant="outline"
              size="sm"
              aria-label={`Удалить ${node.name}`}
              onClick={() => {
                setConfirming(!confirming);
                deleteMutation.reset();
              }}
            >
              {confirming ? 'Отмена' : 'Удалить'}
            </Button>
          </div>
        </div>

        {orderMutation.error ? <ErrorBox error={orderMutation.error} /> : null}
        {editing ? (
          <form
            onSubmit={submitEdit}
            className="mt-3 space-y-3 rounded-card border border-line bg-white/60 p-4"
          >
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-sm">
                Название
                <input
                  value={name}
                  aria-label={`Название: ${node.name}`}
                  onChange={(event) => setName(event.target.value)}
                  className="mt-1 w-full rounded-card border border-line px-3 py-2"
                />
              </label>
              <label className="block text-sm">
                Родительская категория
                <select
                  value={parentId}
                  aria-label={`Родитель: ${node.name}`}
                  onChange={(event) => setParentId(event.target.value)}
                  className="mt-1 w-full rounded-card border border-line px-3 py-2"
                >
                  <option value="">Без родителя</option>
                  {flattenForParent(all, 0, node.id).map((option) => (
                    <option key={option.id} value={option.id}>
                      {parentLabel(option)}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={isActive}
                aria-label={`Витрина: ${node.name}`}
                onChange={(event) => setIsActive(event.target.checked)}
              />
              Показывать на витрине
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-sm">
                SEO-заголовок
                <input
                  value={seoTitle}
                  maxLength={120}
                  aria-label={`SEO-заголовок: ${node.name}`}
                  onChange={(event) => setSeoTitle(event.target.value)}
                  className="mt-1 w-full rounded-card border border-line px-3 py-2"
                />
              </label>
              <label className="block text-sm">
                Текст на странице категории
                <textarea
                  rows={2}
                  value={heroText}
                  maxLength={500}
                  aria-label={`Текст категории: ${node.name}`}
                  onChange={(event) => setHeroText(event.target.value)}
                  className="mt-1 w-full rounded-card border border-line px-3 py-2"
                />
              </label>
              <label className="block text-sm sm:col-span-2">
                SEO-описание
                <textarea
                  rows={2}
                  value={seoDescription}
                  maxLength={300}
                  aria-label={`SEO-описание: ${node.name}`}
                  onChange={(event) => setSeoDescription(event.target.value)}
                  className="mt-1 w-full rounded-card border border-line px-3 py-2"
                />
              </label>
            </div>
            <p className="text-xs text-muted">
              Адрес категории не меняется: /{node.slug}
            </p>
            {editError ? (
              <p role="alert" className="text-sm text-signal-strong">
                {editError}
              </p>
            ) : null}
            {updateMutation.error ? <ErrorBox error={updateMutation.error} /> : null}
            <div className="flex flex-wrap items-center gap-2">
              <Button type="submit" size="sm" disabled={updateMutation.isPending}>
                {updateMutation.isPending ? 'Сохраняем…' : 'Сохранить'}
              </Button>
              <Button variant="outline" size="sm" onClick={() => setEditing(false)}>
                Отмена
              </Button>
            </div>
          </form>
        ) : null}

        {confirming ? (
          <div className="mt-3 space-y-2 rounded-card border border-line bg-white/60 p-4 text-sm">
            <p>
              Удалить категорию «{node.name}»? Удаление возможно, только если в ней нет
              товаров и подкатегорий.
            </p>
            {deleteMutation.error ? <ErrorBox error={deleteMutation.error} /> : null}
            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                disabled={deleteMutation.isPending}
                onClick={() => deleteMutation.mutate()}
              >
                {deleteMutation.isPending ? 'Удаляем…' : 'Подтвердить удаление'}
              </Button>
              <Button variant="outline" size="sm" onClick={() => setConfirming(false)}>
                Отмена
              </Button>
            </div>
          </div>
        ) : null}
      </div>

      {node.children.length > 0 ? (
        <ul className="ml-4 space-y-2 border-l border-line pl-3">
          {node.children.map((child, childIndex) => (
            <CategoryRow
              key={child.id}
              node={child}
              depth={depth + 1}
              siblings={node.children}
              index={childIndex}
              all={all}
            />
          ))}
        </ul>
      ) : null}
    </li>
  );
}
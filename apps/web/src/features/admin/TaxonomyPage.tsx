import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { ApiError } from '../../api/client';
import { listAdminCategories } from '../../api/catalog';
import {
  createAttribute,
  createAttributeOption,
  deleteAttribute,
  deleteAttributeOption,
  listAdminAttributes,
  updateAttribute,
  updateAttributeOption,
} from '../../api/taxonomy';
import type {
  AdminAttribute,
  AdminAttributeOption,
  AdminCategory,
  AttributeOptionDraft,
  AttributeValueType,
  CreateAttributeInput,
  CreateAttributeOptionInput,
  UpdateAttributeInput,
  UpdateAttributeOptionInput,
} from '../../api/types';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { ConfirmDialog } from '../../ui/ConfirmDialog';
import { EmptyState, ErrorBox, PageLoading } from '../../ui/PageState';
import { useToast } from '../../ui/Toaster';

const ADMIN_CATEGORIES_KEY = ['admin-categories'] as const;
export const ADMIN_ATTRIBUTES_KEY = ['admin-attributes'] as const;

const TYPE_LABELS: Record<AttributeValueType, string> = {
  SELECT: 'Справочник: одно значение',
  MULTISELECT: 'Справочник: несколько значений',
  NUMBER: 'Число',
  TEXT: 'Текст',
  BOOL: 'Да/Нет',
  DIMENSIONS: 'Габариты',
};

const DICTIONARY_TYPES: readonly AttributeValueType[] = ['SELECT', 'MULTISELECT'];
const UNIT_TYPES: readonly AttributeValueType[] = ['NUMBER', 'DIMENSIONS'];

interface FlatCategory {
  readonly id: string;
  readonly name: string;
  readonly path: string;
  readonly depth: number;
  readonly isActive: boolean;
}

function flattenAdminCategories(nodes: readonly AdminCategory[], depth = 0): FlatCategory[] {
  return nodes.flatMap((node) => [
    { id: node.id, name: node.name, path: node.path, depth, isActive: node.isActive },
    ...flattenAdminCategories(node.children, depth + 1),
  ]);
}

function isDictionary(type: AttributeValueType): boolean {
  return DICTIONARY_TYPES.includes(type);
}

function needsUnit(type: AttributeValueType): boolean {
  return UNIT_TYPES.includes(type);
}

/** После любой правки словаря обновляем и админский список, и публичный кэш. */
function invalidateTaxonomy(client: QueryClient): Promise<unknown> {
  return Promise.all([
    client.invalidateQueries({ queryKey: ADMIN_ATTRIBUTES_KEY }),
    client.invalidateQueries({ queryKey: ['taxonomy'] }),
    client.invalidateQueries({ queryKey: ['product'] }),
  ]);
}

/** Ошибки словаря (`409`/`422`) — человекочитаемо; остальное покажет `ErrorBox`. */
function attributeErrorMessage(error: unknown): string | null {
  if (!(error instanceof ApiError)) {
    return null;
  }
  switch (error.code) {
    case 'ATTRIBUTE_IN_USE': {
      const usageCount = pickUsageCount(error.details);
      return usageCount === null
        ? 'Характеристика используется в товарах — удалить нельзя'
        : `Характеристика используется в ${usageCount} товарах — удалить нельзя`;
    }
    case 'ATTRIBUTE_CODE_TAKEN':
      return 'Такой код уже есть в этой категории — выберите другой';
    case 'ATTRIBUTE_DEFINITION_INVALID':
      return error.message;
    case 'SLUG_TAKEN':
      return 'Такой адрес значения уже занят в этом справочнике';
    case 'ATTRIBUTE_DEFINITION_NOT_FOUND':
      return 'Характеристика не найдена — обновите список';
    case 'ATTRIBUTE_OPTION_NOT_FOUND':
      return 'Значение справочника не найдено — обновите список';
    default:
      return null;
  }
}

function pickUsageCount(details: unknown): number | null {
  if (typeof details !== 'object' || details === null) {
    return null;
  }
  const value = (details as Record<string, unknown>).usageCount;
  return typeof value === 'number' ? value : null;
}

function AttributeErrorBox({ error }: { readonly error: unknown }) {
  const message = attributeErrorMessage(error);
  if (message === null) {
    return <ErrorBox error={error} />;
  }
  return (
    <p role="alert" className="text-sm text-signal-strong">
      {message}
    </p>
  );
}

/**
 * Словарь характеристик (`ADM-29`, только `ADMIN`): слева категории, справа определения
 * выбранной категории и их справочники. `code`/`type` неизменяемы, используемое
 * определение или значение удалить нельзя (`409 ATTRIBUTE_IN_USE`).
 */
export function TaxonomyPage() {
  const categories = useQuery({
    queryKey: ADMIN_CATEGORIES_KEY,
    queryFn: listAdminCategories,
  });
  const [selectedId, setSelectedId] = useState('');
  const attributes = useQuery({
    queryKey: [...ADMIN_ATTRIBUTES_KEY, selectedId],
    queryFn: () => listAdminAttributes(selectedId),
    enabled: selectedId !== '',
  });

  if (categories.isPending) {
    return <PageLoading />;
  }
  if (categories.error) {
    return <ErrorBox error={categories.error} />;
  }

  const flat = flattenAdminCategories(categories.data);
  const selected = flat.find((item) => item.id === selectedId);

  return (
    <section className="space-y-6">
      <div>
        <h2 className="font-display text-xl font-extrabold uppercase tracking-[-0.02em]">
          Характеристики
        </h2>
        <p className="mt-1 text-sm text-muted">
          Словарь категорий: типы значений, справочники и обязательность. Витрина и редактор
          товара читают его без деплоя; используемое определение или значение удалить нельзя.
        </p>
      </div>

      {flat.length === 0 ? (
        <EmptyState>Сначала создайте категорию в разделе «Категории».</EmptyState>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[260px_1fr]">
          <nav aria-label="Категории словаря" className="space-y-1">
            {flat.map((item) => (
              <button
                key={item.id}
                type="button"
                aria-pressed={item.id === selectedId}
                onClick={() => setSelectedId(item.id)}
                className={`flex w-full flex-wrap items-center gap-2 rounded-card px-2 py-1 text-left text-sm ${
                  item.id === selectedId ? 'bg-ink text-paper' : 'hover:bg-line/30'
                }`}
              >
                <span>{`${'— '.repeat(item.depth)}${item.name}`}</span>
                {item.isActive ? null : <Badge tone="signal">скрыта</Badge>}
              </button>
            ))}
          </nav>

          <div className="space-y-4">
            {selected === undefined ? (
              <EmptyState>Выберите категорию слева — покажем её характеристики.</EmptyState>
            ) : (
              <>
                <div>
                  <h3 className="text-sm font-bold">{selected.name}</h3>
                  <p className="text-xs text-muted">{selected.path}</p>
                </div>

                <DefinitionCreateForm categoryId={selected.id} />

                {attributes.isPending ? <PageLoading /> : null}
                {attributes.error ? <ErrorBox error={attributes.error} /> : null}
                {attributes.data && attributes.data.length === 0 ? (
                  <EmptyState>В этой категории пока нет характеристик.</EmptyState>
                ) : null}

                <ul className="space-y-3">
                  {attributes.data?.map((definition) => (
                    <DefinitionRow key={definition.id} definition={definition} />
                  ))}
                </ul>
              </>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

/**
 * Строки справочника → опции: `значение | slug | синоним, синоним`.
 * Slug можно опустить — сервер построит его из значения транслитом.
 */
function parseOptions(text: string): AttributeOptionDraft[] {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .flatMap((line) => {
      const [value = '', slug = '', synonyms = ''] = line.split('|').map((part) => part.trim());
      if (value.length === 0) {
        return [];
      }
      const synonymList = synonyms
        .split(',')
        .map((item) => item.trim())
        .filter((item) => item.length > 0);
      return [
        {
          value,
          ...(slug.length > 0 ? { slug } : {}),
          ...(synonymList.length > 0 ? { synonyms: synonymList } : {}),
        },
      ];
    });
}

/** Создание определения: `code` и `type` задаются один раз, опции — строками. */
function DefinitionCreateForm({ categoryId }: { readonly categoryId: string }) {
  const client = useQueryClient();
  const toast = useToast();
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [help, setHelp] = useState('');
  const [type, setType] = useState<AttributeValueType>('SELECT');
  const [unit, setUnit] = useState('');
  const [isRequired, setIsRequired] = useState(false);
  const [isFilterable, setIsFilterable] = useState(false);
  const [includeDescendants, setIncludeDescendants] = useState(true);
  const [optionsText, setOptionsText] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const create = useMutation({
    mutationFn: (input: CreateAttributeInput) => createAttribute(input),
    onSuccess: async (created) => {
      toast.success(`Характеристика «${created.name}» создана`);
      setCode('');
      setName('');
      setHelp('');
      setType('SELECT');
      setUnit('');
      setIsRequired(false);
      setIsFilterable(false);
      setIncludeDescendants(true);
      setOptionsText('');
      await invalidateTaxonomy(client);
    },
  });

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    const trimmedCode = code.trim();
    const trimmedName = name.trim();
    if (!/^[a-z][a-z0-9_-]{1,40}$/.test(trimmedCode)) {
      setFormError('Код: латиница, цифры, дефис и подчёркивание, начинается с буквы (2–41)');
      return;
    }
    if (trimmedName.length < 2) {
      setFormError('Название: минимум 2 символа');
      return;
    }
    if (needsUnit(type) && unit.trim().length === 0) {
      setFormError('Для числовой характеристики нужна единица измерения');
      return;
    }
    if (!needsUnit(type) && unit.trim().length > 0) {
      setFormError('Единица измерения допустима только у числовых характеристик');
      return;
    }
    const options = isDictionary(type) ? parseOptions(optionsText) : [];
    if (!isDictionary(type) && optionsText.trim().length > 0) {
      setFormError('Справочник значений допустим только у SELECT и MULTISELECT');
      return;
    }

    try {
      await create.mutateAsync({
        categoryId,
        code: trimmedCode,
        name: trimmedName,
        ...(help.trim().length > 0 ? { help: help.trim() } : {}),
        type,
        ...(needsUnit(type) ? { unit: unit.trim() } : {}),
        isRequired,
        isFilterable,
        includeDescendants,
        ...(options.length > 0 ? { options } : {}),
      });
    } catch {
      // Ошибка мутации показывается ниже: форма остаётся заполненной.
    }
  }

  return (
    <form
      onSubmit={(event) => void submit(event)}
      className="space-y-3 rounded-card border border-line bg-paper p-4"
    >
      <h3 className="text-sm font-bold">Новая характеристика</h3>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm">
          Код
          <input
            value={code}
            aria-label="Код новой характеристики"
            placeholder="material"
            onChange={(event) => setCode(event.target.value)}
            className="mt-1 w-full rounded-card border border-line px-3 py-2"
          />
        </label>
        <label className="block text-sm">
          Название
          <input
            value={name}
            aria-label="Название новой характеристики"
            placeholder="Материал"
            onChange={(event) => setName(event.target.value)}
            className="mt-1 w-full rounded-card border border-line px-3 py-2"
          />
        </label>
        <label className="block text-sm">
          Тип
          <select
            value={type}
            aria-label="Тип новой характеристики"
            onChange={(event) => setType(event.target.value as AttributeValueType)}
            className="mt-1 w-full rounded-card border border-line px-3 py-2"
          >
            {(Object.keys(TYPE_LABELS) as AttributeValueType[]).map((value) => (
              <option key={value} value={value}>
                {TYPE_LABELS[value]}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm">
          Единица измерения
          <input
            value={unit}
            aria-label="Единица измерения"
            placeholder={needsUnit(type) ? 'см' : 'только для числа'}
            disabled={!needsUnit(type)}
            onChange={(event) => setUnit(event.target.value)}
            className="mt-1 w-full rounded-card border border-line px-3 py-2 disabled:opacity-40"
          />
        </label>
        <label className="block text-sm sm:col-span-2">
          Подсказка покупателю
          <input
            value={help}
            aria-label="Подсказка новой характеристики"
            onChange={(event) => setHelp(event.target.value)}
            className="mt-1 w-full rounded-card border border-line px-3 py-2"
          />
        </label>
      </div>
      <div className="flex flex-wrap gap-4 text-sm">
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={isRequired}
            aria-label="Обязательная характеристика"
            onChange={(event) => setIsRequired(event.target.checked)}
          />
          обязательное
        </label>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={isFilterable}
            aria-label="Показывать в фильтрах"
            onChange={(event) => setIsFilterable(event.target.checked)}
          />
          в фильтрах
        </label>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={includeDescendants}
            aria-label="Действует в подкатегориях"
            onChange={(event) => setIncludeDescendants(event.target.checked)}
          />
          в подкатегориях
        </label>
      </div>
      {isDictionary(type) ? (
        <label className="block text-sm">
          Значения справочника — по одному в строке: значение | slug | синонимы
          <textarea
            rows={3}
            value={optionsText}
            aria-label="Значения нового справочника"
            placeholder={'Хлопок | hlopok | хлопок, коттон\nЛён | len'}
            onChange={(event) => setOptionsText(event.target.value)}
            className="mt-1 w-full rounded-card border border-line px-3 py-2"
          />
        </label>
      ) : null}
      {formError ? (
        <p role="alert" className="text-sm text-signal-strong">
          {formError}
        </p>
      ) : null}
      {create.error ? <AttributeErrorBox error={create.error} /> : null}
      <Button type="submit" size="sm" disabled={create.isPending}>
        {create.isPending ? 'Создаём…' : 'Создать характеристику'}
      </Button>
    </form>
  );
}

/** Определение в списке: свойства, справочник, правка и удаление с подтверждением. */
function DefinitionRow({ definition }: { readonly definition: AdminAttribute }) {
  const client = useQueryClient();
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);

  const remove = useMutation({
    mutationFn: () => deleteAttribute(definition.id),
    onSuccess: async () => {
      toast.success(`Характеристика «${definition.name}» удалена`);
      setConfirming(false);
      await invalidateTaxonomy(client);
    },
  });

  return (
    <li className="space-y-3 rounded-card border border-line bg-paper p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h4 className="font-medium">{definition.name}</h4>
            <span className="text-xs text-muted">{definition.code}</span>
          </div>
          <p className="text-xs text-muted">
            {TYPE_LABELS[definition.type]}
            {definition.unit === null ? '' : ` · ${definition.unit}`} · товаров:{' '}
            {definition.usageCount} · позиция {definition.position}
          </p>
          <div className="flex flex-wrap gap-1 pt-1">
            {definition.isRequired ? <Badge tone="ink">обязательная</Badge> : null}
            {definition.isFilterable ? <Badge tone="outline">фильтр</Badge> : null}
            {definition.includeDescendants ? <Badge tone="outline">подкатегории</Badge> : null}
            {definition.isActive ? null : <Badge tone="signal">выключена</Badge>}
          </div>
          {definition.help === null ? null : (
            <p className="text-xs text-muted">{definition.help}</p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            aria-label={`Изменить ${definition.name}`}
            onClick={() => setEditing((current) => !current)}
          >
            {editing ? 'Закрыть' : 'Изменить'}
          </Button>
          <Button
            variant="outline"
            size="sm"
            aria-label={`Удалить ${definition.name}`}
            onClick={() => setConfirming(true)}
          >
            Удалить
          </Button>
        </div>
      </div>

      {editing ? (
        <DefinitionEditForm definition={definition} onClose={() => setEditing(false)} />
      ) : null}

      {isDictionary(definition.type) ? (
        <div className="space-y-2">
          <h5 className="text-xs font-bold uppercase tracking-wide text-muted">Значения</h5>
          {definition.options.length === 0 ? (
            <p className="text-sm text-muted">Справочник пуст — добавьте первое значение.</p>
          ) : (
            <ul className="space-y-1">
              {definition.options.map((option) => (
                <OptionRow key={option.id} definition={definition} option={option} />
              ))}
            </ul>
          )}
          <OptionCreateForm definition={definition} />
        </div>
      ) : null}

      {confirming ? (
        <ConfirmDialog
          title={`Удалить «${definition.name}»?`}
          description="Определение удалится, только если его не использует ни один товар."
          confirmLabel="Удалить характеристику"
          pending={remove.isPending}
          error={remove.error}
          onCancel={() => setConfirming(false)}
          onConfirm={() => remove.mutate()}
        />
      ) : null}
    </li>
  );
}

/** Правка определения: `code`, `type` и категория не меняются (на них ссылаются значения). */
function DefinitionEditForm({
  definition,
  onClose,
}: {
  readonly definition: AdminAttribute;
  readonly onClose: () => void;
}) {
  const client = useQueryClient();
  const toast = useToast();
  const [name, setName] = useState(definition.name);
  const [help, setHelp] = useState(definition.help ?? '');
  const [unit, setUnit] = useState(definition.unit ?? '');
  const [isRequired, setIsRequired] = useState(definition.isRequired);
  const [isFilterable, setIsFilterable] = useState(definition.isFilterable);
  const [includeDescendants, setIncludeDescendants] = useState(definition.includeDescendants);
  const [position, setPosition] = useState(String(definition.position));
  const [isActive, setIsActive] = useState(definition.isActive);
  const [formError, setFormError] = useState<string | null>(null);

  const update = useMutation({
    mutationFn: (input: UpdateAttributeInput) => updateAttribute(definition.id, input),
    onSuccess: async () => {
      toast.success('Характеристика сохранена');
      onClose();
      await invalidateTaxonomy(client);
    },
  });

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmedName = name.trim();
    if (trimmedName.length < 2) {
      setFormError('Название: минимум 2 символа');
      return;
    }
    if (needsUnit(definition.type) && unit.trim().length === 0) {
      setFormError('Для числовой характеристики нужна единица измерения');
      return;
    }
    if (!needsUnit(definition.type) && unit.trim().length > 0) {
      setFormError('Единица измерения допустима только у числовых характеристик');
      return;
    }
    const parsedPosition = Number.parseInt(position, 10);
    if (!Number.isInteger(parsedPosition) || parsedPosition < 0 || parsedPosition > 9999) {
      setFormError('Позиция: целое число от 0 до 9999');
      return;
    }
    setFormError(null);

    try {
      await update.mutateAsync({
        name: trimmedName,
        help: help.trim().length > 0 ? help.trim() : null,
        ...(needsUnit(definition.type) ? { unit: unit.trim() } : {}),
        isRequired,
        isFilterable,
        includeDescendants,
        position: parsedPosition,
        isActive,
      });
    } catch {
      // Ошибка мутации показывается ниже, значения формы не теряются.
    }
  }

  return (
    <form
      onSubmit={(event) => void submit(event)}
      className="space-y-3 rounded-card border border-line bg-white/60 p-3"
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm">
          Название
          <input
            value={name}
            aria-label={`Название: ${definition.name}`}
            onChange={(event) => setName(event.target.value)}
            className="mt-1 w-full rounded-card border border-line px-3 py-2"
          />
        </label>
        <label className="block text-sm">
          Единица измерения
          <input
            value={unit}
            aria-label={`Единица: ${definition.name}`}
            disabled={!needsUnit(definition.type)}
            onChange={(event) => setUnit(event.target.value)}
            className="mt-1 w-full rounded-card border border-line px-3 py-2 disabled:opacity-40"
          />
        </label>
        <label className="block text-sm sm:col-span-2">
          Подсказка покупателю
          <input
            value={help}
            aria-label={`Подсказка: ${definition.name}`}
            onChange={(event) => setHelp(event.target.value)}
            className="mt-1 w-full rounded-card border border-line px-3 py-2"
          />
        </label>
        <label className="block text-sm">
          Позиция
          <input
            value={position}
            inputMode="numeric"
            aria-label={`Позиция: ${definition.name}`}
            onChange={(event) => setPosition(event.target.value)}
            className="mt-1 w-full rounded-card border border-line px-3 py-2"
          />
        </label>
      </div>
      <div className="flex flex-wrap gap-4 text-sm">
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={isRequired}
            aria-label={`Обязательная: ${definition.name}`}
            onChange={(event) => setIsRequired(event.target.checked)}
          />
          обязательная
        </label>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={isFilterable}
            aria-label={`В фильтрах: ${definition.name}`}
            onChange={(event) => setIsFilterable(event.target.checked)}
          />
          в фильтрах
        </label>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={includeDescendants}
            aria-label={`В подкатегориях: ${definition.name}`}
            onChange={(event) => setIncludeDescendants(event.target.checked)}
          />
          в подкатегориях
        </label>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={isActive}
            aria-label={`Активна: ${definition.name}`}
            onChange={(event) => setIsActive(event.target.checked)}
          />
          активна
        </label>
      </div>
      <p className="text-xs text-muted">
        Код и тип не меняются: на них ссылаются значения товаров и фильтры.
      </p>
      {formError ? (
        <p role="alert" className="text-sm text-signal-strong">
          {formError}
        </p>
      ) : null}
      {update.error ? <AttributeErrorBox error={update.error} /> : null}
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" size="sm" disabled={update.isPending}>
          {update.isPending ? 'Сохраняем…' : 'Сохранить характеристику'}
        </Button>
        <Button variant="outline" size="sm" onClick={onClose}>
          Отмена
        </Button>
      </div>
    </form>
  );
}

/** Значение справочника: правка названия/синонимов/активности и удаление. */
function OptionRow({
  definition,
  option,
}: {
  readonly definition: AdminAttribute;
  readonly option: AdminAttributeOption;
}) {
  const client = useQueryClient();
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [value, setValue] = useState(option.value);
  const [synonyms, setSynonyms] = useState(option.synonyms.join(', '));
  const [isActive, setIsActive] = useState(option.isActive);
  const [formError, setFormError] = useState<string | null>(null);

  const update = useMutation({
    mutationFn: (input: UpdateAttributeOptionInput) =>
      updateAttributeOption(definition.id, option.id, input),
    onSuccess: async () => {
      toast.success('Значение сохранено');
      setEditing(false);
      await invalidateTaxonomy(client);
    },
  });

  const remove = useMutation({
    mutationFn: () => deleteAttributeOption(definition.id, option.id),
    onSuccess: async () => {
      toast.success(`Значение «${option.value}» удалено`);
      setConfirming(false);
      await invalidateTaxonomy(client);
    },
  });

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = value.trim();
    if (trimmed.length === 0) {
      setFormError('Значение: минимум 1 символ');
      return;
    }
    setFormError(null);
    try {
      await update.mutateAsync({
        value: trimmed,
        synonyms: splitSynonyms(synonyms),
        isActive,
      });
    } catch {
      // Ошибка мутации показывается ниже.
    }
  }

  return (
    <li className="rounded-card border border-line bg-white/50 px-3 py-2 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-2 font-medium">
            {option.value}
            <span className="text-xs text-muted">/{option.slug}</span>
            {option.isActive ? null : <Badge tone="signal">выключено</Badge>}
          </p>
          <p className="text-xs text-muted">
            товаров: {option.usageCount} · позиция {option.position}
            {option.synonyms.length > 0 ? ` · синонимы: ${option.synonyms.join(', ')}` : ''}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            aria-label={`Изменить значение ${option.value}`}
            onClick={() => setEditing((current) => !current)}
          >
            {editing ? 'Закрыть' : 'Изменить'}
          </Button>
          <Button
            variant="outline"
            size="sm"
            aria-label={`Удалить значение ${option.value}`}
            onClick={() => setConfirming(true)}
          >
            Удалить
          </Button>
        </div>
      </div>

      {editing ? (
        <form onSubmit={(event) => void submit(event)} className="mt-2 space-y-2">
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="block text-xs">
              Значение
              <input
                value={value}
                aria-label={`Значение: ${option.value}`}
                onChange={(event) => setValue(event.target.value)}
                className="mt-1 w-full rounded-card border border-line px-2 py-1"
              />
            </label>
            <label className="block text-xs">
              Синонимы через запятую
              <input
                value={synonyms}
                aria-label={`Синонимы: ${option.value}`}
                onChange={(event) => setSynonyms(event.target.value)}
                className="mt-1 w-full rounded-card border border-line px-2 py-1"
              />
            </label>
          </div>
          <label className="flex items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={isActive}
              aria-label={`Активно: ${option.value}`}
              onChange={(event) => setIsActive(event.target.checked)}
            />
            доступно для выбора
          </label>
          {formError ? (
            <p role="alert" className="text-sm text-signal-strong">
              {formError}
            </p>
          ) : null}
          {update.error ? <AttributeErrorBox error={update.error} /> : null}
          <div className="flex flex-wrap gap-2">
            <Button type="submit" size="sm" disabled={update.isPending}>
              {update.isPending ? 'Сохраняем…' : 'Сохранить значение'}
            </Button>
            <Button variant="outline" size="sm" onClick={() => setEditing(false)}>
              Отмена
            </Button>
          </div>
        </form>
      ) : null}

      {confirming ? (
        <ConfirmDialog
          title={`Удалить «${option.value}»?`}
          description="Значение удалится, только если его не использует ни один товар. Иначе выключите его — оно исчезнет из выбора."
          confirmLabel="Удалить значение"
          pending={remove.isPending}
          error={remove.error}
          onCancel={() => setConfirming(false)}
          onConfirm={() => remove.mutate()}
        />
      ) : null}
    </li>
  );
}

/** «Синонимы через запятую» → нормализованный список без пустых строк. */
function splitSynonyms(text: string): string[] {
  return text
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
}

/** Добавление значения в справочник: `slug` необязателен, сервер построит его сам. */
function OptionCreateForm({ definition }: { readonly definition: AdminAttribute }) {
  const client = useQueryClient();
  const [value, setValue] = useState('');
  const [slug, setSlug] = useState('');
  const [synonyms, setSynonyms] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const create = useMutation({
    mutationFn: (input: CreateAttributeOptionInput) =>
      createAttributeOption(definition.id, input),
    onSuccess: async () => {
      setValue('');
      setSlug('');
      setSynonyms('');
      await invalidateTaxonomy(client);
    },
  });

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = value.trim();
    if (trimmed.length === 0) {
      setFormError('Значение: минимум 1 символ');
      return;
    }
    setFormError(null);
    const synonymList = splitSynonyms(synonyms);
    try {
      await create.mutateAsync({
        value: trimmed,
        ...(slug.trim().length > 0 ? { slug: slug.trim() } : {}),
        ...(synonymList.length > 0 ? { synonyms: synonymList } : {}),
      });
    } catch {
      // Ошибка мутации показывается ниже.
    }
  }

  return (
    <form
      onSubmit={(event) => void submit(event)}
      className="flex flex-wrap items-end gap-2 text-xs"
    >
      <label className="block">
        Новое значение
        <input
          value={value}
          aria-label={`Новое значение: ${definition.name}`}
          onChange={(event) => setValue(event.target.value)}
          className="mt-1 w-40 rounded-card border border-line px-2 py-1"
        />
      </label>
      <label className="block">
        Slug (необязательно)
        <input
          value={slug}
          aria-label={`Slug значения: ${definition.name}`}
          onChange={(event) => setSlug(event.target.value)}
          className="mt-1 w-32 rounded-card border border-line px-2 py-1"
        />
      </label>
      <label className="block">
        Синонимы через запятую
        <input
          value={synonyms}
          aria-label={`Синонимы нового значения: ${definition.name}`}
          onChange={(event) => setSynonyms(event.target.value)}
          className="mt-1 w-48 rounded-card border border-line px-2 py-1"
        />
      </label>
      <Button type="submit" size="sm" disabled={create.isPending}>
        {create.isPending ? 'Добавляем…' : 'Добавить значение'}
      </Button>
      {formError ? (
        <p role="alert" className="text-sm text-signal-strong">
          {formError}
        </p>
      ) : null}
      {create.error ? <AttributeErrorBox error={create.error} /> : null}
    </form>
  );
}









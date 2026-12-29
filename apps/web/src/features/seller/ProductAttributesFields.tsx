import type { PublicTaxonomyDefinition } from '../../api/types';
import { emptyAttributeDraft, type AttributeDraftValue } from '../taxonomy/draft';

interface ProductAttributesFieldsProps {
  readonly definitions: readonly PublicTaxonomyDefinition[];
  readonly drafts: Readonly<Record<string, AttributeDraftValue>>;
  readonly missingNames?: readonly string[];
  readonly disabled?: boolean;
  readonly onChange: (code: string, value: AttributeDraftValue) => void;
}

/**
 * Шаг характеристик в редакторе товара (`STU-08`): контрол по типу определения,
 * отметка обязательных и кнопка «Очистить». Значения живут в черновике формы,
 * в API уходят только заполненные (`toAttributesPayload`).
 */
export function ProductAttributesFields({
  definitions,
  drafts,
  missingNames = [],
  disabled = false,
  onChange,
}: ProductAttributesFieldsProps) {
  if (definitions.length === 0) {
    return (
      <p className="text-xs text-muted">
        Характеристик для этой категории нет — словарь ведёт администратор.
      </p>
    );
  }

  return (
    <section className="space-y-3">
      <h3 className="text-sm font-semibold uppercase tracking-wide text-muted">
        Характеристики
      </h3>
      <div className="grid gap-4 sm:grid-cols-2">
        {definitions.map((definition) => (
          <AttributeField
            key={definition.code}
            definition={definition}
            draft={drafts[definition.code] ?? emptyAttributeDraft(definition.type)}
            disabled={disabled}
            onChange={(value) => onChange(definition.code, value)}
          />
        ))}
      </div>
      {missingNames.length > 0 ? (
        <p className="text-xs text-muted">
          Для публикации заполните: {missingNames.join(', ')}. Черновик можно сохранить и так.
        </p>
      ) : null}
    </section>
  );
}

interface AttributeFieldProps {
  readonly definition: PublicTaxonomyDefinition;
  readonly draft: AttributeDraftValue;
  readonly disabled: boolean;
  readonly onChange: (value: AttributeDraftValue) => void;
}

function AttributeField({ definition, draft, disabled, onChange }: AttributeFieldProps) {
  return (
    <div className={definition.type === 'DIMENSIONS' ? 'space-y-1 sm:col-span-2' : 'space-y-1'}>
      <div className="flex items-start justify-between gap-2">
        <span className="block text-sm">
          {definition.name}
          {definition.isRequired ? <span className="text-signal-strong"> *</span> : null}
          {definition.unit === null ? null : (
            <span className="text-muted">, {definition.unit}</span>
          )}
        </span>
        <button
          type="button"
          disabled={disabled}
          aria-label={`Очистить ${definition.name}`}
          onClick={() => onChange(emptyAttributeDraft(definition.type))}
          className="shrink-0 text-xs text-muted underline disabled:opacity-40"
        >
          Очистить
        </button>
      </div>
      {definition.help === null ? null : (
        <p className="text-xs text-muted">{definition.help}</p>
      )}
      <AttributeControl
        definition={definition}
        draft={draft}
        disabled={disabled}
        onChange={onChange}
      />
    </div>
  );
}

function AttributeControl({ definition, draft, disabled, onChange }: AttributeFieldProps) {
  const className = 'w-full rounded-card border border-line px-3 py-2';

  switch (definition.type) {
    case 'SELECT':
      return (
        <select
          aria-label={definition.name}
          value={draft.option ?? ''}
          disabled={disabled}
          onChange={(event) => onChange({ option: event.target.value })}
          className={className}
        >
          <option value="">— не задано —</option>
          {definition.options.map((option) => (
            <option key={option.slug} value={option.slug}>
              {option.value}
            </option>
          ))}
        </select>
      );
    case 'MULTISELECT': {
      const selected = draft.options ?? [];
      if (definition.options.length === 0) {
        return <p className="text-xs text-muted">Справочник пока пуст.</p>;
      }
      return (
        <div role="group" aria-label={definition.name} className="flex flex-wrap gap-3 text-sm">
          {definition.options.map((option) => (
            <label key={option.slug} className="flex items-center gap-1">
              <input
                type="checkbox"
                checked={selected.includes(option.slug)}
                disabled={disabled}
                onChange={(event) =>
                  onChange({
                    options: event.target.checked
                      ? [...selected, option.slug]
                      : selected.filter((slug) => slug !== option.slug),
                  })
                }
              />
              {option.value}
            </label>
          ))}
        </div>
      );
    }
    case 'NUMBER':
      return (
        <input
          type="number"
          step="any"
          aria-label={definition.name}
          value={draft.number ?? ''}
          disabled={disabled}
          onChange={(event) => onChange({ number: event.target.value })}
          className={className}
        />
      );
    case 'TEXT':
      return (
        <input
          type="text"
          aria-label={definition.name}
          value={draft.text ?? ''}
          disabled={disabled}
          onChange={(event) => onChange({ text: event.target.value })}
          className={className}
        />
      );
    case 'BOOL':
      return (
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            aria-label={definition.name}
            checked={draft.bool === true}
            disabled={disabled}
            onChange={(event) => onChange({ bool: event.target.checked })}
          />
          да
        </label>
      );
    case 'DIMENSIONS':
      return (
        <div className="grid gap-2 sm:grid-cols-3">
          {(
            [
              ['length', 'длина', draft.length],
              ['width', 'ширина', draft.width],
              ['height', 'высота', draft.height],
            ] as const
          ).map(([key, label, value]) => (
            <label key={key} className="block text-xs text-muted">
              {label}
              <input
                type="number"
                step="any"
                aria-label={`${definition.name}: ${label}`}
                value={value ?? ''}
                disabled={disabled}
                onChange={(event) => onChange({ ...draft, [key]: event.target.value })}
                className="mt-1 w-full rounded-card border border-line px-2 py-1 text-sm text-ink"
              />
            </label>
          ))}
        </div>
      );
    default:
      return null;
  }
}


import { MAX_VARIANT_AXES, type AxisDraftInput } from './variantAxes';

/**
 * Редактор осей вариантов (этап 2.4): до трёх осей, значения — через запятую.
 * Кнопка «Собрать комбинации» пересобирает строки вариантов в родительской форме.
 */
export function VariantAxesEditor({
  axes,
  disabled = false,
  onChange,
  onGenerate,
}: {
  readonly axes: readonly AxisDraftInput[];
  readonly disabled?: boolean;
  readonly onChange: (axes: AxisDraftInput[]) => void;
  readonly onGenerate: () => void;
}) {
  function update(index: number, patch: Partial<AxisDraftInput>) {
    onChange(axes.map((axis, current) => (current === index ? { ...axis, ...patch } : axis)));
  }

  return (
    <section className="space-y-3 rounded-card border border-line bg-paper p-3">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold uppercase tracking-wide text-muted">Оси вариантов</h3>
        <button
          type="button"
          disabled={disabled || axes.length >= MAX_VARIANT_AXES}
          onClick={() => onChange([...axes, { name: '', values: '' }])}
          className="rounded-card border border-line px-3 py-1 text-sm hover:bg-line/30 disabled:opacity-40"
        >
          + Ось
        </button>
      </div>
      <p className="text-xs text-muted">
        До {MAX_VARIANT_AXES} осей, до 20 комбинаций. Фото варианта — только из загруженных файлов.
      </p>

      {axes.map((axis, index) => (
        <div
          key={index}
          className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]"
        >
          <input
            aria-label={`Название оси ${index + 1}`}
            placeholder="Цвет"
            disabled={disabled}
            value={axis.name}
            onChange={(event) => update(index, { name: event.target.value })}
            className="rounded-card border border-line px-2 py-1 text-sm"
          />
          <input
            aria-label={`Значения оси ${index + 1}`}
            placeholder="Белый, Чёрный"
            disabled={disabled}
            value={axis.values}
            onChange={(event) => update(index, { values: event.target.value })}
            className="rounded-card border border-line px-2 py-1 text-sm"
          />
          <button
            type="button"
            disabled={disabled}
            onClick={() => onChange(axes.filter((_, current) => current !== index))}
            className="rounded-card border border-line px-2 py-1 text-xs hover:bg-line/30 disabled:opacity-40"
          >
            Убрать ось
          </button>
        </div>
      ))}

      <button
        type="button"
        disabled={disabled || axes.length === 0}
        onClick={onGenerate}
        className="rounded-card border border-line px-3 py-1 text-sm hover:bg-line/30 disabled:opacity-40"
      >
        Собрать комбинации
      </button>
    </section>
  );
}

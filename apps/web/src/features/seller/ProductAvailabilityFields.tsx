import type { AvailabilityMode } from '../../api/types';
import {
  AVAILABILITY_MODE_LABELS,
  type AvailabilityFormValues,
} from './availability';

interface ProductAvailabilityFieldsProps {
  readonly values: AvailabilityFormValues;
  readonly disabled?: boolean;
  readonly onChange: (patch: Partial<AvailabilityFormValues>) => void;
}

/**
 * Секция «Наличие и сроки» в редакторе товара (`STU-10`, этап 2.1): режим продажи
 * и только его поля. Инварианты проверяет `validateAvailabilityForm` перед отправкой.
 */
export function ProductAvailabilityFields({
  values,
  disabled = false,
  onChange,
}: ProductAvailabilityFieldsProps) {
  const inputClass =
    'mt-1 w-full rounded-card border border-line px-3 py-2 disabled:opacity-40';

  return (
    <section className="space-y-3">
      <h3 className="text-sm font-semibold uppercase tracking-wide text-muted">
        Наличие и сроки
      </h3>
      <label className="block text-sm">
        Способ наличия
        <select
          aria-label="Способ наличия"
          value={values.availabilityMode}
          disabled={disabled}
          onChange={(event) =>
            onChange({ availabilityMode: event.target.value as AvailabilityMode })
          }
          className={inputClass}
        >
          {(Object.keys(AVAILABILITY_MODE_LABELS) as AvailabilityMode[]).map((mode) => (
            <option key={mode} value={mode}>
              {AVAILABILITY_MODE_LABELS[mode]}
            </option>
          ))}
        </select>
      </label>

      {values.availabilityMode === 'MADE_TO_ORDER' ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-sm">
            Изготовление, от (дней)
            <input
              inputMode="numeric"
              aria-label="Срок изготовления, от"
              value={values.productionDaysMin}
              disabled={disabled}
              onChange={(event) => onChange({ productionDaysMin: event.target.value })}
              className={inputClass}
            />
          </label>
          <label className="block text-sm">
            Изготовление, до (дней)
            <input
              inputMode="numeric"
              aria-label="Срок изготовления, до"
              value={values.productionDaysMax}
              disabled={disabled}
              onChange={(event) => onChange({ productionDaysMax: event.target.value })}
              className={inputClass}
            />
          </label>
        </div>
      ) : null}

      {values.availabilityMode === 'PREORDER' ? (
        <label className="block text-sm">
          Дата отправки предзаказа
          <input
            type="date"
            aria-label="Дата отправки предзаказа"
            value={values.preorderShipDate}
            disabled={disabled}
            onChange={(event) => onChange({ preorderShipDate: event.target.value })}
            className={inputClass}
          />
        </label>
      ) : null}

      {values.availabilityMode === 'LIMITED_EDITION' ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-sm">
            Размер тиража
            <input
              inputMode="numeric"
              aria-label="Размер тиража"
              value={values.editionSize}
              disabled={disabled}
              onChange={(event) => onChange({ editionSize: event.target.value })}
              className={inputClass}
            />
          </label>
          <label className="block text-sm">
            Номер экземпляра
            <input
              inputMode="numeric"
              aria-label="Номер экземпляра"
              value={values.editionNumber}
              disabled={disabled}
              onChange={(event) => onChange({ editionNumber: event.target.value })}
              className={inputClass}
            />
          </label>
        </div>
      ) : null}

      <p className="text-xs text-muted">{hintFor(values.availabilityMode)}</p>
    </section>
  );
}

function hintFor(mode: AvailabilityMode): string {
  switch (mode) {
    case 'IN_STOCK':
      return 'Продаётся из остатка вариантов: остаток ведётся в блоке вариантов.';
    case 'MADE_TO_ORDER':
      return 'Остаток не ограничен: покупатель видит срок изготовления и дату отправки.';
    case 'PREORDER':
      return 'Покупка открыта до даты отправки; дата должна быть в будущем.';
    case 'ONE_OF_A_KIND':
      return 'Единственный экземпляр: суммарный остаток активных вариантов — не больше 1 шт.';
    case 'LIMITED_EDITION':
      return 'Тираж: остаток ограничен вариантами, номер экземпляра не больше размера тиража.';
    default:
      return '';
  }
}

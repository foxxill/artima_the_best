import type { ButtonHTMLAttributes } from 'react';

interface ChipProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  readonly active?: boolean;
}

/** Чип-переключатель: категории, коллекции, быстрые фильтры. */
export function Chip({ active = false, className = '', type = 'button', ...rest }: ChipProps) {
  return (
    <button
      type={type}
      aria-pressed={active}
      className={[
        'shrink-0 rounded-card border px-3 py-1.5 text-sm transition-colors',
        active
          ? 'border-ink bg-ink text-paper'
          : 'border-line bg-transparent text-ink hover:border-ink',
        className,
      ].join(' ')}
      {...rest}
    />
  );
}

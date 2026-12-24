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
        'shrink-0 rounded-full border px-3.5 py-1.5 text-sm transition-colors',
        active
          ? 'border-ink bg-ink text-paper'
          : 'border-line bg-white/60 text-ink hover:border-ink',
        className,
      ].join(' ')}
      {...rest}
    />
  );
}

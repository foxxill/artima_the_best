import type { ButtonHTMLAttributes } from 'react';

export type ButtonVariant = 'primary' | 'outline' | 'arrow';
export type ButtonSize = 'sm' | 'md';

const VARIANTS: Record<ButtonVariant, string> = {
  primary: 'bg-ink text-paper hover:bg-ink/90',
  outline: 'border border-ink text-ink hover:bg-ink hover:text-paper',
  arrow: 'px-0 py-0 text-ink underline underline-offset-4 hover:text-signal-strong',
};

const SIZES: Record<ButtonSize, string> = {
  sm: 'px-3 py-1.5 text-xs font-bold',
  md: 'px-5 py-3 text-sm font-bold',
};

/**
 * Классы кнопки для ссылок (`<Link>`/`<a>`): визуально та же кнопка, но без `<button>`.
 * `arrow` — текстовая ссылка со стрелкой, как в макете («Смотреть все новинки →»).
 */
export function buttonClass(
  variant: ButtonVariant = 'primary',
  size: ButtonSize = 'md',
  className = '',
): string {
  const layout =
    variant === 'arrow'
      ? 'inline-flex items-center gap-2'
      : 'inline-flex items-center justify-center gap-2 rounded-btn';
  return [layout, VARIANTS[variant], SIZES[size], className].filter(Boolean).join(' ');
}

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  readonly variant?: ButtonVariant;
  readonly size?: ButtonSize;
}

/** Кнопка витрины: чёрная основная, контурная и текстовая со стрелкой. */
export function Button({
  variant = 'primary',
  size = 'md',
  type = 'button',
  className = '',
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      className={buttonClass(variant, size, `disabled:cursor-not-allowed disabled:opacity-50 ${className}`)}
      {...rest}
    />
  );
}

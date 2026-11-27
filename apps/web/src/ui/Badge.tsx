import type { ReactNode } from 'react';

export type BadgeTone = 'ink' | 'accent' | 'outline';

const TONES: Record<BadgeTone, string> = {
  ink: 'bg-ink text-paper',
  accent: 'bg-accent text-ink',
  outline: 'border border-ink bg-paper/90 text-ink',
};

interface BadgeProps {
  readonly children: ReactNode;
  readonly tone?: BadgeTone;
}

/** Метка на карточке товара: NEW, лимит, кастом, под заказ. */
export function Badge({ children, tone = 'ink' }: BadgeProps) {
  return (
    <span
      className={`inline-flex items-center px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-[0.14em] ${TONES[tone]}`}
    >
      {children}
    </span>
  );
}

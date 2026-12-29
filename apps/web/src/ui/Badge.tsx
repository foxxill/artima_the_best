import type { ReactNode } from 'react';

export type BadgeTone = 'ink' | 'signal' | 'outline';

const TONES: Record<BadgeTone, string> = {
  ink: 'bg-ink text-paper',
  signal: 'bg-signal-strong text-white',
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
      className={`inline-flex items-center rounded-btn px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-[0.14em] ${TONES[tone]}`}
    >
      {children}
    </span>
  );
}

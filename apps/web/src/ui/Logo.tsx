import { Link } from 'react-router';

interface LogoProps {
  readonly className?: string;
}

/** Вордмарк artima*: строчная антиква-геометрия + чёрный квадрат с лаймовым астериском. */
export function Logo({ className = '' }: LogoProps) {
  return (
    <Link
      to="/"
      aria-label="artima — на главную"
      className={`inline-flex items-center gap-1.5 font-display text-xl font-semibold lowercase tracking-tight text-ink no-underline hover:no-underline ${className}`}
    >
      artima
      <span
        aria-hidden="true"
        className="inline-flex h-4 w-4 items-center justify-center bg-ink text-[13px] leading-none text-accent"
      >
        *
      </span>
    </Link>
  );
}

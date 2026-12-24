import { Link } from 'react-router';

interface LogoProps {
  readonly className?: string;
}

/** Вордмарк ARTIMA: плотный гротеск прописными и красная точка — бренд-константа витрины. */
export function Logo({ className = '' }: LogoProps) {
  return (
    <Link
      to="/"
      aria-label="ARTIMA — на главную"
      className={`inline-flex items-baseline font-display text-[22px] font-extrabold uppercase leading-none tracking-[-0.04em] text-ink no-underline hover:no-underline ${className}`}
    >
      ARTIMA
      <span aria-hidden="true" className="text-signal">
        .
      </span>
    </Link>
  );
}

interface IconProps {
  readonly className?: string;
}

/** Линейные иконки шапки и карточек — тон 1.8px, как в макете. */
function iconProps(className: string) {
  return {
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.8,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true,
    className: `shrink-0 ${className}`,
  };
}

export function SearchIcon({ className = 'h-4 w-4' }: IconProps) {
  return (
    <svg {...iconProps(className)}>
      <circle cx="11" cy="11" r="7" />
      <path d="M20 20l-3.5-3.5" />
    </svg>
  );
}

export function UserIcon({ className = 'h-5 w-5' }: IconProps) {
  return (
    <svg {...iconProps(className)}>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21c0-4 4-6 8-6s8 2 8 6" />
    </svg>
  );
}

/** Колокольчик уведомлений (этап 4 «Кабинеты v1»). */
export function BellIcon({ className = 'h-5 w-5' }: IconProps) {
  return (
    <svg {...iconProps(className)}>
      <path d="M18 9a6 6 0 10-12 0c0 4-1.5 5.5-2 6.5h16c-.5-1-2-2.5-2-6.5" />
      <path d="M10 19a2 2 0 004 0" />
    </svg>
  );
}

export function CartIcon({ className = 'h-5 w-5' }: IconProps) {
  return (
    <svg {...iconProps(className)}>
      <circle cx="9" cy="20" r="1.5" />
      <circle cx="18" cy="20" r="1.5" />
      <path d="M2 3h3l3 13h10l2-9H7" />
    </svg>
  );
}

export function ArrowRightIcon({ className = 'h-4 w-4' }: IconProps) {
  return (
    <svg {...iconProps(className)}>
      <path d="M5 12h14" />
      <path d="M13 6l6 6-6 6" />
    </svg>
  );
}

/** Папка персональной подборки: кнопка «В коллекцию» на карточке товара (этап 3). */
export function FolderIcon({ className = 'h-4 w-4' }: IconProps) {
  return (
    <svg {...iconProps(className)}>
      <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
    </svg>
  );
}

/** Сердечко избранного: заливается, когда товар уже в списке (этап 8). */
export function HeartIcon({
  className = 'h-5 w-5',
  filled = false,
}: IconProps & { readonly filled?: boolean }) {
  return (
    <svg {...iconProps(className)} fill={filled ? 'currentColor' : 'none'}>
      <path d="M12 20.5s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.6a4.3 4.3 0 0 1 7.5 2.7c0 5.6-7.5 10.2-7.5 10.2Z" />
    </svg>
  );
}

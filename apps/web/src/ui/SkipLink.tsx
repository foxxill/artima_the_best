/** Skip-link (`NAV-09`): первая остановка Tab — переход к основному содержимому. */
export function SkipLink({ target = 'main' }: { readonly target?: string }) {
  return (
    <a
      href={`#${target}`}
      className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-btn focus:bg-ink focus:px-4 focus:py-2 focus:text-paper"
    >
      Перейти к содержимому
    </a>
  );
}
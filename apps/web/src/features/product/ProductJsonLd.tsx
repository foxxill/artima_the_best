/**
 * JSON-LD карточки товара (`PDP-25`, этап 4.3). `<` экранируется, чтобы строка
 * описания не могла закрыть тег `script`.
 */
export function ProductJsonLd({ data }: { readonly data: Record<string, unknown> }) {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, '\\u003c') }}
    />
  );
}

import { Link, useLocation } from 'react-router';
import { Breadcrumbs } from '../../ui/Breadcrumbs';
import { Seo } from '../../ui/Seo';

export interface SectionLink {
  readonly label: string;
  readonly to: string;
}

export interface SectionContent {
  readonly title: string;
  readonly lead: string;
  readonly points?: readonly string[];
  readonly links?: readonly SectionLink[];
  /** Честная сноска: что в разделе появится позже и на каком этапе. */
  readonly note?: string;
}

/**
 * Информационный раздел витрины (этап 4.1): `/about`, `/how-we-curate`, `/ai`,
 * `/for-brands*`, `/help/*`, `/legal/*`, `/report*`, `/track`. Содержимое описывает
 * то, что работает сейчас; будущее явно помечено в `note`, а не выдаётся за факт.
 */
export function SectionPage({ content }: { readonly content: SectionContent }) {
  const location = useLocation();
  return (
    <div className="space-y-6">
      {/* Информационный раздел: canonical — собственный адрес (`SYSF-06`, этап 4.7). */}
      <Seo title={content.title} description={content.lead} canonicalPath={location.pathname} />
      <Breadcrumbs items={[{ label: 'Главная', to: '/' }, { label: content.title }]} />
      <article className="mx-auto max-w-3xl space-y-4">
        <p className="label-micro">ARTIMA</p>
        <h1 className="font-display text-3xl font-extrabold tracking-[-0.03em]">
          {content.title}
        </h1>
        <p className="text-base leading-7 text-ink">{content.lead}</p>

        {content.points && content.points.length > 0 ? (
          <ul className="list-disc space-y-1.5 pl-5 text-sm leading-6 text-ink">
            {content.points.map((point) => (
              <li key={point}>{point}</li>
            ))}
          </ul>
        ) : null}

        {content.links && content.links.length > 0 ? (
          <nav
            aria-label="Связанные разделы"
            className="flex flex-wrap gap-x-6 gap-y-2 pt-2 text-sm"
          >
            {content.links.map((link) => (
              <Link
                key={`${link.to}-${link.label}`}
                to={link.to}
                className="text-ink underline underline-offset-4"
              >
                {link.label}
              </Link>
            ))}
          </nav>
        ) : null}

        {content.note ? (
          <p className="border-t border-line pt-4 text-sm text-muted">{content.note}</p>
        ) : null}
      </article>
    </div>
  );
}
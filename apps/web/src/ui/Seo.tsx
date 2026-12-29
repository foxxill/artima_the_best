import { useEffect } from 'react';
import { buildSeoHead, type SeoInput } from '../lib/seo';

/**
 * Применяет SEO-теги к `<head>` документа (`SYSF-06`, `SOC-11`, этап 4.7): `title`,
 * `description`, `canonical`, `robots`, Open Graph и Twitter Card. Существующие теги
 * из `index.html` обновляются, а не дублируются; при размонтировании возвращаются
 * прежние значения — переход на страницу без `<Seo>` не оставляет чужих тегов.
 */
export function Seo({
  title,
  fullTitle,
  description,
  canonicalPath,
  noindex = false,
  image,
  type,
}: SeoInput) {
  useEffect(() => {
    const head = document.head;
    const seo = buildSeoHead(
      { title, fullTitle, description, canonicalPath, noindex, image, type },
      window.location.origin,
    );
    const previousTitle = document.title;
    const descriptionMeta = head.querySelector<HTMLMetaElement>('meta[name="description"]');
    const previousDescription = descriptionMeta?.getAttribute('content') ?? null;
    const created: HTMLElement[] = [];

    const upsertMeta = (attr: 'name' | 'property', key: string, content: string | null): void => {
      if (content === null) {
        return;
      }
      let element = head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
      if (!element) {
        element = document.createElement('meta');
        element.setAttribute(attr, key);
        head.appendChild(element);
        created.push(element);
      }
      element.setAttribute('content', content);
    };

    document.title = seo.title;
    upsertMeta('name', 'description', seo.description);
    upsertMeta('name', 'robots', seo.robots);
    if (seo.canonicalUrl) {
      let link = head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
      if (!link) {
        link = document.createElement('link');
        link.setAttribute('rel', 'canonical');
        head.appendChild(link);
        created.push(link);
      }
      link.setAttribute('href', seo.canonicalUrl);
    }
    upsertMeta('property', 'og:site_name', seo.og.siteName);
    upsertMeta('property', 'og:title', seo.og.title);
    upsertMeta('property', 'og:description', seo.og.description);
    upsertMeta('property', 'og:type', seo.og.type);
    upsertMeta('property', 'og:url', seo.og.url);
    upsertMeta('property', 'og:image', seo.og.image);
    upsertMeta('name', 'twitter:card', seo.twitterCard);
    upsertMeta('name', 'twitter:title', seo.og.title);
    upsertMeta('name', 'twitter:description', seo.og.description);
    upsertMeta('name', 'twitter:image', seo.og.image);

    return () => {
      for (const element of created) {
        element.remove();
      }
      document.title = previousTitle;
      if (descriptionMeta && previousDescription !== null) {
        descriptionMeta.setAttribute('content', previousDescription);
      }
    };
  }, [title, fullTitle, description, canonicalPath, noindex, image, type]);

  return null;
}

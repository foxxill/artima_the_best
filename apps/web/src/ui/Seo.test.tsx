import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { DEFAULT_TITLE } from '../lib/seo';
import { Seo } from './Seo';

function meta(selector: string): string | null {
  return document.head.querySelector(selector)?.getAttribute('content') ?? null;
}

describe('Seo (этап 4.7)', () => {
  it('ставит title, description, canonical и OG-теги карточки товара', () => {
    render(
      <Seo
        title="Плед крупной вязки"
        description="Тёплый плед ручной вязки"
        canonicalPath="/p/pled-p1"
        image="https://cdn.example.com/pled.jpg"
        type="product"
      />,
    );

    expect(document.title).toBe('Плед крупной вязки — ARTIMA');
    expect(meta('meta[name="description"]')).toBe('Тёплый плед ручной вязки');
    expect(document.head.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(
      `${window.location.origin}/p/pled-p1`,
    );
    expect(meta('meta[property="og:title"]')).toBe('Плед крупной вязки — ARTIMA');
    expect(meta('meta[property="og:type"]')).toBe('product');
    expect(meta('meta[property="og:image"]')).toBe('https://cdn.example.com/pled.jpg');
    expect(meta('meta[property="og:url"]')).toBe(`${window.location.origin}/p/pled-p1`);
    expect(meta('meta[name="twitter:card"]')).toBe('summary_large_image');
    expect(meta('meta[name="robots"]')).toBeNull();
  });

  it('noindex ставит robots и не добавляет canonical', () => {
    render(<Seo title="Поиск: «плед»" noindex />);

    expect(meta('meta[name="robots"]')).toBe('noindex, follow');
    expect(document.head.querySelector('link[rel="canonical"]')).toBeNull();
  });

  it('при размонтировании возвращает заголовок и убирает свои теги', () => {
    // Как в `index.html`: до рендера страницы заголовок уже стоит по умолчанию.
    document.title = DEFAULT_TITLE;
    const { unmount } = render(<Seo title="Бренды ARTIMA" canonicalPath="/brands" />);

    expect(document.title).toBe('Бренды ARTIMA — ARTIMA');
    expect(document.head.querySelector('link[rel="canonical"]')).not.toBeNull();

    unmount();

    expect(document.title).toBe(DEFAULT_TITLE);
    expect(document.head.querySelector('link[rel="canonical"]')).toBeNull();
    expect(meta('meta[property="og:title"]')).toBeNull();
    expect(meta('meta[name="robots"]')).toBeNull();
  });

  it('обновляет существующий тег description, а не дублирует его', () => {
    const existing = document.createElement('meta');
    existing.setAttribute('name', 'description');
    existing.setAttribute('content', 'исходное описание');
    document.head.appendChild(existing);

    const { unmount } = render(<Seo title="О ARTIMA" description="Новое описание" />);

    expect(document.head.querySelectorAll('meta[name="description"]')).toHaveLength(1);
    expect(meta('meta[name="description"]')).toBe('Новое описание');

    unmount();

    expect(meta('meta[name="description"]')).toBe('исходное описание');
    existing.remove();
  });
});

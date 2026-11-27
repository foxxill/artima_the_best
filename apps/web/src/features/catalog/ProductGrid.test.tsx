import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { ProductGrid, type ProductGridItem } from './ProductGrid';

const DAY_MS = 24 * 60 * 60 * 1000;

function item(overrides: Partial<ProductGridItem> = {}): ProductGridItem {
  return {
    id: 'p1',
    shopSlug: 'shum-i-bukvy',
    slug: 'hudi-tishe',
    title: 'Худи «Тише»',
    shopName: 'Шум и буквы',
    priceFromMinor: 690_000,
    imageUrls: ['/cover.jpg', '/second.jpg'],
    publishedAt: new Date(Date.now() - 2 * DAY_MS).toISOString(),
    leadTimeDays: null,
    tags: [],
    category: { slug: 'futbolki-i-hudi', name: 'Футболки и худи' },
    ...overrides,
  };
}

function renderGrid(items: readonly ProductGridItem[]) {
  return render(
    <MemoryRouter>
      <ProductGrid items={items} />
    </MemoryRouter>,
  );
}

describe('ProductGrid', () => {
  it('показывает бейджи, категорию, «под заказ» и второе фото', () => {
    const { container } = renderGrid([item({ tags: ['лимит', 'кастом'], leadTimeDays: 7 })]);

    expect(screen.getByText('NEW')).toBeInTheDocument();
    expect(screen.getByText('лимит')).toBeInTheDocument();
    expect(screen.getByText('кастом')).toBeInTheDocument();
    expect(screen.getByText('под заказ · 7 дн.')).toBeInTheDocument();
    expect(screen.getByText('Футболки и худи')).toBeInTheDocument();
    expect(container.querySelectorAll('img')).toHaveLength(2);
  });

  it('старый товар без тегов не получает бейджей', () => {
    renderGrid([
      item({ publishedAt: new Date(Date.now() - 40 * DAY_MS).toISOString(), tags: [] }),
    ]);

    expect(screen.queryByText('NEW')).not.toBeInTheDocument();
    expect(screen.queryByText('лимит')).not.toBeInTheDocument();
    expect(screen.queryByText('кастом')).not.toBeInTheDocument();
  });

  it('без фото показывает заглушку', () => {
    renderGrid([item({ imageUrls: [] })]);

    expect(screen.getByText('без фото')).toBeInTheDocument();
  });
});

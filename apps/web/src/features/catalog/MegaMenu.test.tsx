import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { listCategories, listListings } from '../../api/catalog';
import type { Category, ListingPage } from '../../api/types';
import { MegaMenu } from './MegaMenu';

vi.mock('../../api/catalog', () => ({
  listCategories: vi.fn(),
  listListings: vi.fn(),
}));

const listCategoriesMock = vi.mocked(listCategories);
const listListingsMock = vi.mocked(listListings);

const tree: Category[] = [
  {
    id: 'c1',
    parentId: null,
    slug: 'odezhda',
    name: 'Одежда и аксессуары',
    path: '/odezhda/',
    depth: 0,
    position: 0,
    isActive: true,
    seoTitle: null,
    seoDescription: null,
    heroText: null,
    children: [
      {
        id: 'c2',
        parentId: 'c1',
        slug: 'futbolki-i-hudi',
        name: 'Футболки и худи',
        path: '/odezhda/futbolki-i-hudi/',
        depth: 1,
        position: 0,
        isActive: true,
        seoTitle: null,
        seoDescription: null,
        heroText: null,
        children: [],
      },
      {
        id: 'c3',
        parentId: 'c1',
        slug: 'pustaya-vetka',
        name: 'Пустая ветка',
        path: '/odezhda/pustaya-vetka/',
        depth: 1,
        position: 1,
        isActive: true,
        seoTitle: null,
        seoDescription: null,
        heroText: null,
        children: [],
      },
    ],
  },
];

function page(categories: ListingPage['facets']['categories']): ListingPage {
  return {
    items: [],
    nextCursor: null,
    total: 0,
    facets: {
      categories,
      brands: [],
      cities: [],
      availability: [],
      leadDays: [],
      attributes: [],
    },
  };
}

function renderMenu() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <MegaMenu />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  listCategoriesMock.mockResolvedValue(tree);
  listListingsMock.mockResolvedValue(
    page([
      { slug: 'odezhda', name: 'Одежда и аксессуары', count: 3 },
      { slug: 'futbolki-i-hudi', name: 'Футболки и худи', count: 3 },
    ]),
  );
});

describe('MegaMenu (NAV-01)', () => {
  it('открывает панель по клику и показывает дерево категорий', async () => {
    const user = userEvent.setup();
    renderMenu();

    const button = screen.getByRole('button', { name: 'Каталог' });
    expect(button).toHaveAttribute('aria-expanded', 'false');

    await user.click(button);

    expect(button).toHaveAttribute('aria-expanded', 'true');
    expect(await screen.findByRole('link', { name: 'Одежда и аксессуары' })).toHaveAttribute(
      'href',
      '/c/odezhda',
    );
    expect(screen.getByRole('link', { name: 'Футболки и худи' })).toHaveAttribute(
      'href',
      '/c/odezhda/futbolki-i-hudi',
    );
  });

  it('скрывает пустые подкатегории по счётчикам листинга', async () => {
    const user = userEvent.setup();
    renderMenu();

    await user.click(screen.getByRole('button', { name: 'Каталог' }));

    await waitFor(() =>
      expect(screen.queryByRole('link', { name: 'Пустая ветка' })).not.toBeInTheDocument(),
    );
    expect(screen.getByRole('link', { name: 'Футболки и худи' })).toBeInTheDocument();
  });

  it('Escape закрывает панель и возвращает фокус на кнопку', async () => {
    const user = userEvent.setup();
    renderMenu();

    const button = screen.getByRole('button', { name: 'Каталог' });
    await user.click(button);
    expect(await screen.findByRole('link', { name: 'Одежда и аксессуары' })).toBeInTheDocument();

    await user.keyboard('{Escape}');

    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(button).toHaveFocus();
  });

  it('пока счётчиков нет, показывает всё дерево', async () => {
    const user = userEvent.setup();
    listListingsMock.mockRejectedValue(new Error('нет связи'));
    renderMenu();

    await user.click(screen.getByRole('button', { name: 'Каталог' }));

    expect(await screen.findByRole('link', { name: 'Пустая ветка' })).toBeInTheDocument();
  });
});

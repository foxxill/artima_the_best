import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { Breadcrumbs } from './Breadcrumbs';
import { SkipLink } from './SkipLink';

describe('Breadcrumbs', () => {
  it('рисует nav с меткой, ссылки разделов и aria-current у текущей страницы', () => {
    render(
      <MemoryRouter>
        <Breadcrumbs
          items={[
            { label: 'Все категории', to: '/categories' },
            { label: 'Дом и объекты', to: '/c/dom' },
            { label: 'Плед крупной вязки' },
          ]}
        />
      </MemoryRouter>,
    );

    const nav = screen.getByRole('navigation', { name: 'Хлебные крошки' });
    expect(nav).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Все категории' })).toHaveAttribute(
      'href',
      '/categories',
    );
    expect(screen.getByRole('link', { name: 'Дом и объекты' })).toHaveAttribute('href', '/c/dom');
    expect(screen.getByText('Плед крупной вязки')).toHaveAttribute('aria-current', 'page');
    expect(nav.querySelectorAll('li')).toHaveLength(3);
  });
});

describe('SkipLink', () => {
  it('ведёт к основному содержимому и скрыт до фокуса', () => {
    render(<SkipLink />);

    const link = screen.getByRole('link', { name: 'Перейти к содержимому' });
    expect(link).toHaveAttribute('href', '#main');
    expect(link.className).toContain('sr-only');
    expect(link.className).toContain('focus:not-sr-only');
  });
});
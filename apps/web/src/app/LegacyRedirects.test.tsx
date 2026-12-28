import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { describe, expect, it } from 'vitest';
import { LegacyCatalogRedirect, LegacyShopRedirect } from './LegacyRedirects';

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/catalog" element={<LegacyCatalogRedirect />} />
        <Route path="/shops/:shopSlug" element={<LegacyShopRedirect />} />
        <Route path="/c/:category" element={<p>страница категории</p>} />
        <Route path="/c/:category/:sub" element={<p>страница подкатегории</p>} />
        <Route path="/tag/:tag" element={<p>страница метки</p>} />
        <Route path="/search" element={<p>страница поиска</p>} />
        <Route path="/new" element={<p>страница новинок</p>} />
        <Route path="/b/:brand" element={<p>страница бренда</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('LegacyRedirects', () => {
  it('/catalog?category=dom заменяется адресом категории', async () => {
    renderAt('/catalog?category=dom');

    expect(await screen.findByText('страница категории')).toBeInTheDocument();
  });

  it('/catalog?q=… уводит на страницу поиска', async () => {
    renderAt('/catalog?q=плед');

    expect(await screen.findByText('страница поиска')).toBeInTheDocument();
  });

  it('/catalog?tags=… уводит на страницу метки', async () => {
    renderAt('/catalog?tags=лимит');

    expect(await screen.findByText('страница метки')).toBeInTheDocument();
  });

  it('/catalog без параметров уводит в «Новинки»', async () => {
    renderAt('/catalog');

    expect(await screen.findByText('страница новинок')).toBeInTheDocument();
  });

  it('/shops/{slug} заменяется адресом бренда /b/{brand}', async () => {
    renderAt('/shops/anna');

    expect(await screen.findByText('страница бренда')).toBeInTheDocument();
  });
});
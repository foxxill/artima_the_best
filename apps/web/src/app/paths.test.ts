import { describe, expect, it } from 'vitest';
import {
  brandPath,
  brandTermsPath,
  categoriesPath,
  categoryPath,
  categoryPathFromMaterialized,
  legacyCatalogTarget,
  productPath,
  productSimilarPath,
  searchPath,
  subcategoryPath,
  tagPath,
} from './paths';

describe('paths', () => {
  it('строит публичные адреса витрины по схеме этапа 4.1', () => {
    expect(categoriesPath()).toBe('/categories');
    expect(categoryPath('odezhda')).toBe('/c/odezhda');
    expect(subcategoryPath('odezhda', 'futbolki-i-hudi')).toBe('/c/odezhda/futbolki-i-hudi');
    expect(tagPath('ручная работа')).toBe('/tag/%D1%80%D1%83%D1%87%D0%BD%D0%B0%D1%8F%20%D1%80%D0%B0%D0%B1%D0%BE%D1%82%D0%B0');
    expect(searchPath('плед')).toBe('/search?q=%D0%BF%D0%BB%D0%B5%D0%B4');
    expect(searchPath('')).toBe('/search');
    expect(productPath('pled-krupnoy-vyazki', 'p1')).toBe('/p/pled-krupnoy-vyazki-p1');
    expect(productSimilarPath('pled', 'p1')).toBe('/p/pled-p1/similar');
    expect(brandPath('anna')).toBe('/b/anna');
    expect(brandTermsPath('anna')).toBe('/b/anna/terms');
  });

  it('старый /catalog с категорией уводит в /c/{slug} и переносит фильтры', () => {
    expect(legacyCatalogTarget('?category=dom')).toBe('/c/dom');
    expect(legacyCatalogTarget('?category=dom&sort=price_asc&minRub=1000&inStock=true')).toBe(
      '/c/dom?sort=price_asc&minRub=1000&inStock=true',
    );
  });

  it('старый /catalog с поиском уводит на /search?q=', () => {
    expect(legacyCatalogTarget('?q=плед')).toBe('/search?q=%D0%BF%D0%BB%D0%B5%D0%B4');
  });

  it('старый /catalog с одной меткой уводит на /tag/{tag}', () => {
    expect(legacyCatalogTarget('?tags=лимит')).toBe(
      '/tag/%D0%BB%D0%B8%D0%BC%D0%B8%D1%82',
    );
  });

  it('старый /catalog без параметров и с несколькими метками уводит в «Новинки»', () => {
    expect(legacyCatalogTarget('')).toBe('/new');
    expect(legacyCatalogTarget('?sort=price_desc')).toBe('/new?sort=price_desc');
    expect(legacyCatalogTarget('?tags=лимит,кастом')).toBe(
      '/new?tags=%D0%BB%D0%B8%D0%BC%D0%B8%D1%82%2C%D0%BA%D0%B0%D1%81%D1%82%D0%BE%D0%BC',
    );
  });

  it('материализованный path категории даёт адрес /c/{root}[/{slug}]', () => {
    expect(categoryPathFromMaterialized('/odezhda/')).toBe('/c/odezhda');
    expect(categoryPathFromMaterialized('/dom/tekstil/pledy/')).toBe('/c/dom/pledy');
    expect(categoryPathFromMaterialized('/')).toBeNull();
  });
});
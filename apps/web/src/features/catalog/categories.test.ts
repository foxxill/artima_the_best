import { describe, expect, it } from 'vitest';
import { shortCategoryName } from './categories';

describe('shortCategoryName', () => {
  it('сокращает шесть верхних групп artima', () => {
    expect(shortCategoryName({ slug: 'odezhda', name: 'Одежда' })).toBe('Одежда');
    expect(shortCategoryName({ slug: 'aksessuary', name: 'Аксессуары' })).toBe('Аксессуары');
    expect(shortCategoryName({ slug: 'dom', name: 'Дом и объекты' })).toBe('Дом и объекты');
    expect(shortCategoryName({ slug: 'art-print', name: 'Искусство и печать' })).toBe(
      'Искусство и печать',
    );
    expect(shortCategoryName({ slug: 'kollektsionnoe', name: 'Коллекционное' })).toBe(
      'Коллекционное',
    );
    expect(
      shortCategoryName({ slug: 'personalizaciya', name: 'Кастом и персонализация' }),
    ).toBe('Кастом и персонализация');
  });

  it('неизвестный slug оставляет полное имя', () => {
    expect(shortCategoryName({ slug: 'sergi', name: 'Серьги' })).toBe('Серьги');
  });
});

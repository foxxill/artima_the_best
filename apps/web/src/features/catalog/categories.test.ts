import { describe, expect, it } from 'vitest';
import { shortCategoryName } from './categories';

describe('shortCategoryName', () => {
  it('сокращает пять верхних групп artima', () => {
    expect(shortCategoryName({ slug: 'odezhda', name: 'Одежда и аксессуары' })).toBe(
      'Одежда и аксессуары',
    );
    expect(
      shortCategoryName({ slug: 'dom', name: 'Товары для дома и рабочего пространства' }),
    ).toBe('Дом и работа');
    expect(
      shortCategoryName({
        slug: 'personalizaciya',
        name: 'Кастомизируемые и персонализированные товары',
      }),
    ).toBe('Кастомизация');
    expect(
      shortCategoryName({ slug: 'povsednevnost', name: 'Эстетичные товары для повседневности' }),
    ).toBe('Повседневность');
    expect(
      shortCategoryName({
        slug: 'kollektsionnoe',
        name: 'Коллекционные и лимитированные серии',
      }),
    ).toBe('Коллекционное');
  });

  it('неизвестный slug оставляет полное имя', () => {
    expect(shortCategoryName({ slug: 'sergi', name: 'Серьги' })).toBe('Серьги');
  });
});

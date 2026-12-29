import { describe, expect, it } from 'vitest';
import { diversifySimilar } from './similar-diversification.js';

function item(id: string, shopId: string): { readonly id: string; readonly shopId: string } {
  return { id, shopId };
}

describe('diversifySimilar', () => {
  it('исходный бренд уходит из первых четырёх позиций', () => {
    const rows = [
      item('own-1', 'own'),
      item('own-2', 'own'),
      item('alt-1', 'a'),
      item('own-3', 'own'),
      item('alt-2', 'b'),
      item('alt-3', 'c'),
      item('alt-4', 'd'),
      item('alt-5', 'e'),
    ];

    expect(diversifySimilar(rows, 'own').map((row) => row.id)).toEqual([
      'alt-1',
      'alt-2',
      'alt-3',
      'alt-4',
      'own-1',
      'own-2',
      'own-3',
      'alt-5',
    ]);
  });

  it('альтернатив меньше четырёх — свой бренд добирает остаток', () => {
    const rows = [item('own-1', 'own'), item('alt-1', 'a'), item('own-2', 'own')];

    expect(diversifySimilar(rows, 'own').map((row) => row.id)).toEqual([
      'alt-1',
      'own-1',
      'own-2',
    ]);
  });

  it('без альтернатив порядок не меняется', () => {
    const rows = [item('own-1', 'own'), item('own-2', 'own')];

    expect(diversifySimilar(rows, 'own').map((row) => row.id)).toEqual(['own-1', 'own-2']);
  });

  it('чужие бренды сохраняют исходный порядок', () => {
    const rows = [item('alt-1', 'a'), item('alt-2', 'b'), item('alt-3', 'c')];

    expect(diversifySimilar(rows, 'own').map((row) => row.id)).toEqual([
      'alt-1',
      'alt-2',
      'alt-3',
    ]);
  });
});

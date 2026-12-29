import { beforeEach, describe, expect, it } from 'vitest';
import { clearRecentlyViewed, readRecentlyViewed, rememberViewed } from './recentlyViewed';

function item(id: string) {
  return {
    id,
    slug: `slug-${id}`,
    shopSlug: 'shop',
    shopName: 'Бренд',
    title: `Товар ${id}`,
    priceFromMinor: 100_000,
    imageUrls: [`/${id}.jpg`],
  };
}

beforeEach(() => {
  localStorage.clear();
});

describe('recentlyViewed (NAV-10)', () => {
  it('запоминает товар первым и поднимает повторный просмотр наверх', () => {
    rememberViewed(item('p1'));
    rememberViewed(item('p2'));
    expect(readRecentlyViewed().map((entry) => entry.id)).toEqual(['p2', 'p1']);

    rememberViewed(item('p1'));
    expect(readRecentlyViewed().map((entry) => entry.id)).toEqual(['p1', 'p2']);
  });

  it('хранит не больше 8 товаров', () => {
    for (let index = 0; index < 10; index += 1) {
      rememberViewed(item(`p${String(index)}`));
    }
    const history = readRecentlyViewed();
    expect(history).toHaveLength(8);
    expect(history[0]?.id).toBe('p9');
  });

  it('битые данные в хранилище дают пустой список', () => {
    localStorage.setItem('artima.recentlyViewed', '{не json');
    expect(readRecentlyViewed()).toEqual([]);

    localStorage.setItem('artima.recentlyViewed', JSON.stringify([{ id: 1 }]));
    expect(readRecentlyViewed()).toEqual([]);
  });

  it('очистка убирает историю', () => {
    rememberViewed(item('p1'));
    clearRecentlyViewed();
    expect(readRecentlyViewed()).toEqual([]);
  });
});

import { describe, expect, it } from 'vitest';
import { idFromSlugId, parseSlugId } from './slugId';

const ID = '0193a5b2-0000-7000-8000-000000000001';

describe('parseSlugId', () => {
  it('разбирает {slug}-{id}, slug может содержать дефисы', () => {
    expect(parseSlugId(`pled-krupnoy-vyazki-${ID}`)).toEqual({
      slug: 'pled-krupnoy-vyazki',
      id: ID,
    });
  });

  it('приводит id к нижнему регистру', () => {
    expect(parseSlugId(`pled-${ID.toUpperCase()}`)).toEqual({ slug: 'pled', id: ID });
  });

  it('без slug или без UUID в хвосте — null', () => {
    expect(parseSlugId(ID)).toBeNull();
    expect(parseSlugId('pled-krupnoy-vyazki')).toBeNull();
    expect(parseSlugId(`pled-${ID}-extra`)).toBeNull();
    expect(parseSlugId('')).toBeNull();
  });
});

describe('idFromSlugId', () => {
  it('достаёт только id из хвоста адреса', () => {
    expect(idFromSlugId(`pled-krupnoy-vyazki-${ID}`)).toBe(ID);
    expect(idFromSlugId('pled-krupnoy-vyazki')).toBeNull();
  });
});
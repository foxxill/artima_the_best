import { describe, expect, it } from 'vitest';
import { parseArchiveId } from './archiveId';

const ID = '0193a5b2-0000-7000-8000-000000000001';

describe('parseArchiveId', () => {
  it('достаёт id из адреса {slug}-{id}', () => {
    expect(parseArchiveId(`pled-krupnoy-vyazki-${ID}`)).toBe(ID);
  });

  it('slug с дефисами не мешает', () => {
    expect(parseArchiveId(`a-b-c-d-${ID}`)).toBe(ID);
  });

  it('без UUID в хвосте — null', () => {
    expect(parseArchiveId('pled-krupnoy-vyazki')).toBeNull();
    expect(parseArchiveId('')).toBeNull();
    expect(parseArchiveId(`pled-${ID}-extra`)).toBeNull();
  });

  it('приводит id к нижнему регистру', () => {
    expect(parseArchiveId(`pled-${ID.toUpperCase()}`)).toBe(ID);
  });
});

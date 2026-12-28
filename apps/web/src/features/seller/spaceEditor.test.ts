import { describe, expect, it } from 'vitest';
import type { ShopBlockView } from '../../api/types';
import {
  availableTypes,
  DEFAULT_COVER_OVERLAY_COLOR,
  DEFAULT_COVER_TEXT_COLOR,
  emptyBlock,
  moveBlock,
  toBlockInputs,
  toEditableBlocks,
} from './spaceEditor';

function block(overrides: Partial<ShopBlockView> = {}): ShopBlockView {
  return {
    id: 'block-1',
    type: 'STORY',
    position: 0,
    title: 'История',
    body: 'Текст истории',
    media: [],
    content: null,
    isPublished: true,
    ...overrides,
  };
}

describe('spaceEditor', () => {
  it('переносит блоки в форму и обратно без потерь', () => {
    const editable = toEditableBlocks([
      block({
        type: 'WORKSHOP',
        media: [{ id: 'm1', url: 'https://cdn/m1.webp', card: 'c', thumb: 't' }],
        content: { alts: ['Мастерская'] },
      }),
      block({ id: 'b2', type: 'LINKS', position: 1, content: { links: [] } }),
    ]);

    expect(editable[0]).toMatchObject({
      type: 'WORKSHOP',
      mediaIds: ['m1'],
      alts: ['Мастерская'],
      isPublished: true,
    });

    const inputs = toBlockInputs(editable);
    expect(inputs[0]).toEqual({
      type: 'WORKSHOP',
      title: 'История',
      body: 'Текст истории',
      mediaIds: ['m1'],
      content: { alts: ['Мастерская'] },
    });
    expect(inputs[1]).toMatchObject({ type: 'LINKS', content: { links: [] } });
  });

  it('пустые тексты уходят как null, обложка всегда с цветами', () => {
    const [cover] = toBlockInputs([
      { ...emptyBlock('COVER'), title: '  ', body: '' },
    ]);
    expect(cover).toEqual({
      type: 'COVER',
      title: null,
      body: null,
      mediaIds: [],
      content: {
        textColor: DEFAULT_COVER_TEXT_COLOR,
        overlayColor: DEFAULT_COVER_OVERLAY_COLOR,
      },
    });
  });

  it('новый блок — черновик с пустыми полями', () => {
    expect(emptyBlock('TEAM')).toMatchObject({
      type: 'TEAM',
      title: '',
      body: '',
      mediaIds: [],
      isPublished: false,
    });
  });

  it('доступные типы исключают уже добавленные блоки', () => {
    const types = availableTypes([emptyBlock('STORY'), emptyBlock('LINKS')]);
    expect(types).not.toContain('STORY');
    expect(types).not.toContain('LINKS');
    expect(types).toContain('COVER');
  });

  it('перестановка меняет блоки местами и не выходит за границы', () => {
    const blocks = [emptyBlock('STORY'), emptyBlock('PROCESS')];
    expect(moveBlock(blocks, 0, 1).map((item) => item.type)).toEqual(['PROCESS', 'STORY']);
    expect(moveBlock(blocks, 0, -1).map((item) => item.type)).toEqual(['STORY', 'PROCESS']);
    expect(moveBlock(blocks, 1, 1).map((item) => item.type)).toEqual(['STORY', 'PROCESS']);
  });
});

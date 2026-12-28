import { describe, expect, it } from 'vitest';
import { describeTaxNote } from './tax-note.js';

describe('describeTaxNote (PDP-04, D-01)', () => {
  it('продавец — бренд: цена уже с НДС', () => {
    expect(describeTaxNote('brand')).toBe('НДС включён в цену');
  });

  it('продавец — оператор: НДС считается при оформлении', () => {
    expect(describeTaxNote('operator')).toBe('НДС рассчитывается при оформлении');
  });
});

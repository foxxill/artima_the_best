import { describe, expect, it } from 'vitest';
import { updateProfileSchema } from './update-profile.dto.js';

describe('updateProfileSchema', () => {
  it('обрезает пробелы в имени', () => {
    expect(updateProfileSchema.parse({ displayName: '  Анна  ' }).displayName).toBe('Анна');
  });

  it('требует хотя бы одно поле', () => {
    expect(() => updateProfileSchema.parse({})).toThrow();
  });

  it('разрешает очистить поле через null', () => {
    expect(updateProfileSchema.parse({ phone: null }).phone).toBeNull();
  });

  it('проверяет формат телефона', () => {
    expect(updateProfileSchema.parse({ phone: '+7 (999) 123-45-67' }).phone).toBe(
      '+7 (999) 123-45-67',
    );
    expect(() => updateProfileSchema.parse({ phone: 'позвоните мне' })).toThrow();
  });

  it('проверяет avatarUrl', () => {
    expect(() => updateProfileSchema.parse({ avatarUrl: 'ftp://example.com/a.png' })).toThrow();
  });
});

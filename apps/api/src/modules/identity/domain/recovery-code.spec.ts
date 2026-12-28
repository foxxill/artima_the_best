import { describe, expect, it } from 'vitest';
import {
  RECOVERY_CODE_COUNT,
  generateRecoveryCodes,
  hashRecoveryCode,
  isRecoveryCode,
  normalizeRecoveryCode,
} from './recovery-code.js';

describe('Резервные коды 2FA', () => {
  it('генерирует 10 кодов формата XXXXX-XXXXX', () => {
    const codes = generateRecoveryCodes();

    expect(codes).toHaveLength(RECOVERY_CODE_COUNT);
    for (const code of codes) {
      expect(code).toMatch(/^[A-Z2-7]{5}-[A-Z2-7]{5}$/);
      expect(isRecoveryCode(normalizeRecoveryCode(code))).toBe(true);
    }
    expect(new Set(codes).size).toBe(RECOVERY_CODE_COUNT);
  });

  it('нормализация не зависит от регистра, дефисов и пробелов', () => {
    expect(normalizeRecoveryCode('abcde-fghij')).toBe('ABCDEFGHIJ');
    expect(normalizeRecoveryCode(' ABCDE FGHIJ ')).toBe('ABCDEFGHIJ');
    expect(isRecoveryCode('ABCDEFGHIJ')).toBe(true);
    // Символы base32 `0`, `1`, `8`, `9` в кодах не участвуют.
    expect(isRecoveryCode('ABCDE01891')).toBe(false);
  });

  it('хеш считается по нормализованному коду и не содержит сам код', () => {
    const [code] = generateRecoveryCodes(1);
    const hash = hashRecoveryCode(code ?? '');

    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hash).toBe(hashRecoveryCode(normalizeRecoveryCode(code ?? '').toLowerCase()));
    expect(hash).not.toContain(normalizeRecoveryCode(code ?? ''));
  });
});
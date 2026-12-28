import { describe, expect, it } from 'vitest';
import {
  TOTP_PERIOD_SECONDS,
  base32Decode,
  base32Encode,
  buildOtpAuthUri,
  generateTotpSecret,
  totpCode,
  totpStep,
  verifyTotp,
} from './totp.js';

/** Секрет и векторы RFC 6238, приложение B (HMAC-SHA1, 8 цифр). */
const RFC_SECRET = base32Encode(Buffer.from('12345678901234567890', 'ascii'));
const RFC_VECTORS: { time: number; code: string }[] = [
  { time: 59, code: '94287082' },
  { time: 1_111_111_109, code: '07081804' },
  { time: 1_111_111_111, code: '14050471' },
  { time: 1_234_567_890, code: '89005924' },
  { time: 2_000_000_000, code: '69279037' },
  { time: 20_000_000_000, code: '65353130' },
];

describe('TOTP (RFC 6238)', () => {
  it('секрет — 32 символа base32 и декодируется обратно', () => {
    const secret = generateTotpSecret();

    expect(secret).toMatch(/^[A-Z2-7]{32}$/);
    expect(base32Decode(secret)).toHaveLength(20);
  });

  it('кодирование base32 совпадает с контрольным значением RFC', () => {
    expect(RFC_SECRET).toBe('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ');
  });

  it.each(RFC_VECTORS)('вектор RFC: t=$time → $code', ({ time, code }) => {
    const step = Math.floor(time / TOTP_PERIOD_SECONDS);
    expect(totpCode(RFC_SECRET, step, 8)).toBe(code);
    // Шестизначный код — младшие шесть цифр восьмизначного.
    expect(totpCode(RFC_SECRET, step)).toBe(code.slice(2));
  });

  it('шаг времени считается по 30-секундным интервалам', () => {
    expect(totpStep(new Date(59_000))).toBe(1);
    expect(totpStep(new Date(60_000))).toBe(2);
  });

  it('принимает код в окне ±30 секунд и отклоняет за его пределами', () => {
    const secret = generateTotpSecret();
    const now = new Date('2026-12-28T10:00:00.000Z');
    const step = totpStep(now);

    expect(verifyTotp(secret, totpCode(secret, step), now)).toBe(true);
    expect(verifyTotp(secret, totpCode(secret, step - 1), now)).toBe(true);
    expect(verifyTotp(secret, totpCode(secret, step + 1), now)).toBe(true);
    expect(verifyTotp(secret, totpCode(secret, step - 2), now)).toBe(false);
    expect(verifyTotp(secret, totpCode(secret, step + 2), now)).toBe(false);
  });

  it('не принимает мусор вместо кода', () => {
    const secret = generateTotpSecret();
    const now = new Date('2026-12-28T10:00:00.000Z');

    expect(verifyTotp(secret, '', now)).toBe(false);
    expect(verifyTotp(secret, 'abcdef', now)).toBe(false);
    expect(verifyTotp(secret, '12345', now)).toBe(false);
    expect(verifyTotp(secret, '1234567', now)).toBe(false);
  });

  it('ссылка otpauth содержит секрет, издателя и параметры', () => {
    const uri = buildOtpAuthUri({ secret: 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ', email: 'anna@example.com' });
    const url = new URL(uri);

    expect(url.protocol).toBe('otpauth:');
    expect(url.host).toBe('totp');
    expect(url.pathname).toBe('/ARTIMA:anna%40example.com');
    expect(url.searchParams.get('secret')).toBe('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ');
    expect(url.searchParams.get('issuer')).toBe('ARTIMA');
    expect(url.searchParams.get('digits')).toBe('6');
    expect(url.searchParams.get('period')).toBe('30');
  });

  it('секреты не повторяются', () => {
    const secrets = new Set(Array.from({ length: 50 }, () => generateTotpSecret()));
    expect(secrets.size).toBe(50);
  });
});
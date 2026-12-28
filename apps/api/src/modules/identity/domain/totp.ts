import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

/**
 * TOTP по RFC 6238 (этап 3.5, `ACCF-04`, заглушка `ST-15`): HMAC-SHA1, шаг 30 секунд,
 * 6 цифр, окно ±1 шаг. Реализация на `node:crypto` без внешних зависимостей —
 * проверенный модуль подключается только по решению владельца (`ST-15`).
 */
export const TOTP_ISSUER = 'ARTIMA';
export const TOTP_PERIOD_SECONDS = 30;
export const TOTP_DIGITS = 6;
/** Ширина окна в шагах: код принимается за 30 секунд до и после расчётного. */
export const TOTP_WINDOW_STEPS = 1;

const SECRET_BYTES = 20;
const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

/** Новый секрет: 160 бит энтропии в base32 (32 символа). */
export function generateTotpSecret(): string {
  return base32Encode(randomBytes(SECRET_BYTES));
}

/** Номер шага времени: сколько 30-секундных интервалов прошло с Unix-эпохи. */
export function totpStep(now: Date = new Date()): number {
  return Math.floor(now.getTime() / 1000 / TOTP_PERIOD_SECONDS);
}

/** Код для шага времени. `digits` параметром — для векторов RFC 6238 (8 цифр). */
export function totpCode(
  secret: string,
  step: number,
  digits: number = TOTP_DIGITS,
): string {
  const key = base32Decode(secret);
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));

  const digest = createHmac('sha1', key).update(counter).digest();
  const offset = (digest.at(-1) ?? 0) & 0x0f;
  const binary = digest.readUInt32BE(offset) & 0x7fff_ffff;
  return String(binary % 10 ** digits).padStart(digits, '0');
}

/**
 * Проверка кода с окном ±`window` шагов: часы клиента и сервера могут расходиться.
 * Принимаются только 6 цифр: резервные коды проверяет отдельный поток.
 */
export function verifyTotp(
  secret: string,
  code: string,
  now: Date = new Date(),
  window: number = TOTP_WINDOW_STEPS,
): boolean {
  const normalized = code.replace(/\s+/g, '');
  if (!new RegExp(`^\\d{${TOTP_DIGITS}}$`).test(normalized)) {
    return false;
  }

  const step = totpStep(now);
  for (let delta = -window; delta <= window; delta += 1) {
    const expected = totpCode(secret, step + delta);
    if (equals(normalized, expected)) {
      return true;
    }
  }
  return false;
}

/** `otpauth://`-ссылка для приложения-аутентификатора (QR-строка экрана `/2fa`). */
export function buildOtpAuthUri(input: {
  readonly secret: string;
  readonly email: string;
  readonly issuer?: string;
}): string {
  const issuer = input.issuer ?? TOTP_ISSUER;
  // Двоеточие между издателем и адресом — разделитель метки otpauth, а не часть значения.
  const label = `${encodeURIComponent(issuer)}:${encodeURIComponent(input.email)}`;
  const query = new URLSearchParams({
    secret: input.secret,
    issuer,
    algorithm: 'SHA1',
    digits: String(TOTP_DIGITS),
    period: String(TOTP_PERIOD_SECONDS),
  });
  return `otpauth://totp/${label}?${query.toString()}`;
}

export function base32Encode(buffer: Buffer): string {
  let bits = 0;
  let value = 0;
  let output = '';
  for (const byte of buffer) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

export function base32Decode(value: string): Buffer {
  const clean = value.toUpperCase().replace(/=+$/, '');
  let bits = 0;
  let acc = 0;
  const bytes: number[] = [];
  for (const char of clean) {
    const index = BASE32_ALPHABET.indexOf(char);
    if (index < 0) {
      throw new Error('INVALID_BASE32');
    }
    acc = (acc << 5) | index;
    bits += 5;
    if (bits >= 8) {
      bytes.push((acc >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

function equals(left: string, right: string): boolean {
  const a = Buffer.from(left, 'utf8');
  const b = Buffer.from(right, 'utf8');
  return a.length === b.length && timingSafeEqual(a, b);
}
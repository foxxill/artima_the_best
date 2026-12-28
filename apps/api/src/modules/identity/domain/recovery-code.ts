import { createHash, randomBytes } from 'node:crypto';

/**
 * Резервные коды 2FA (этап 3.5, `ACCF-04`): одноразовые, показываются один раз при
 * включении, в БД хранятся только sha256-хеши (как refresh-токены сессий).
 */
export const RECOVERY_CODE_COUNT = 10;
/** 10 символов base32 — 50 бит энтропии: перебор по сети при rate limit нереален. */
export const RECOVERY_CODE_LENGTH = 10;

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

/** Новый набор резервных кодов в формате `XXXXX-XXXXX`. */
export function generateRecoveryCodes(count: number = RECOVERY_CODE_COUNT): string[] {
  return Array.from({ length: count }, () => formatRecoveryCode(randomBase32(RECOVERY_CODE_LENGTH)));
}

/** Ввод пользователя: регистр и разделители не важны (`xxxxx-xxxxx` = `XXXXXXXXXX`). */
export function normalizeRecoveryCode(code: string): string {
  return code.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function isRecoveryCode(code: string): boolean {
  return new RegExp(`^[A-Z2-7]{${RECOVERY_CODE_LENGTH}}$`).test(code);
}

/** Хеш нормализованного кода: одинаковая запись с дефисами и без даёт один хеш. */
export function hashRecoveryCode(code: string): string {
  return createHash('sha256').update(normalizeRecoveryCode(code), 'utf8').digest('hex');
}

function formatRecoveryCode(code: string): string {
  return `${code.slice(0, 5)}-${code.slice(5)}`;
}

function randomBase32(length: number): string {
  // 256 кратно 32, поэтому смещения при взятии остатка нет.
  return Array.from(randomBytes(length), (byte) => BASE32_ALPHABET[byte % 32]).join('');
}
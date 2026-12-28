/**
 * Шифрование TOTP-секрета в БД (этап 3.5): секрет — второй фактор, в plaintext он
 * лежать не должен. Реализация — AES-256-GCM в `infrastructure`, ключ из конфига.
 */
export abstract class MfaSecretCipher {
  abstract encrypt(plain: string): string;
  /** Бросок, если шифртекст повреждён или ключ другой: секрет считается нечитаемым. */
  abstract decrypt(encrypted: string): string;
}
/** Тот же формат, что проверяет `Account_email_format_chk`: `user@example.com`, но не `user@localhost`. */
const EMAIL_PATTERN = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/** Нормализация — до записи в БД: CHECK проверяет результат, а не сырой ввод (MVP §9.2). */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isValidEmail(email: string): boolean {
  return EMAIL_PATTERN.test(email);
}

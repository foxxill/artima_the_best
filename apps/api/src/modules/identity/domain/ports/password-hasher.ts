/**
 * Порт хеширования паролей. Алгоритм и параметры — деталь инфраструктуры:
 * домен и use-case-ы видят только `hash`/`verify`.
 */
export abstract class PasswordHasher {
  abstract hash(password: string): Promise<string>;

  abstract verify(hash: string, password: string): Promise<boolean>;

  /**
   * Валидный хеш-пустышка для несуществующего email. Проверка пароля с ним
   * занимает столько же времени, сколько с настоящим, и не выдаёт наличие аккаунта.
   */
  abstract dummyHash(): Promise<string>;
}

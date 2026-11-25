/**
 * Порт провайдера эмбеддингов (MVP §7.4). SDK не подключается: AITunnel
 * OpenAI-совместим, достаточно `fetch`.
 */
export abstract class EmbeddingProvider {
  abstract readonly model: string;
  abstract readonly dimensions: number;

  /**
   * Ошибка сети, таймаут, неверное число векторов или размерность — исключение,
   * а не «вектор из нулей»: иначе в поиск попадёт мусор.
   */
  abstract embed(texts: readonly string[]): Promise<number[][]>;
}

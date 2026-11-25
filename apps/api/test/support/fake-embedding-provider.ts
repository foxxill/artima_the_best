import { createHash } from 'node:crypto';
import { EmbeddingProvider } from '../../src/modules/search/index.js';

/**
 * Детерминированный провайдер для тестов: без сети и без токенов (MVP §11.2).
 * Вектор — нормализованный sha256 текста, поэтому одинаковый текст даёт одинаковый
 * вектор, а разные — разные. `failure` позволяет проверить ретраи и `FAILED`.
 */
export class FakeEmbeddingProvider extends EmbeddingProvider {
  readonly model = 'fake-embed-5-fast';
  readonly dimensions: number;
  readonly calls: string[][] = [];
  failure: Error | null = null;
  /** Позволяет вернуть вектор «не той» длины, чтобы проверить сверку размерности. */
  responseDimensions: number | null = null;

  constructor(dimensions = 2048) {
    super();
    this.dimensions = dimensions;
  }

  // eslint-disable-next-line @typescript-eslint/require-await
  async embed(texts: readonly string[]): Promise<number[][]> {
    this.calls.push([...texts]);
    if (this.failure) {
      const error = this.failure;
      this.failure = null;
      throw error;
    }
    return texts.map((text) => vectorFor(text, this.responseDimensions ?? this.dimensions));
  }
}

function vectorFor(text: string, dimensions: number): number[] {
  const hash = createHash('sha256').update(text).digest();
  const values = Array.from(
    { length: dimensions },
    (_, index) => (hash[index % hash.length] - 127.5) / 127.5,
  );
  const norm = Math.sqrt(values.reduce((sum, value) => sum + value * value, 0)) || 1;
  return values.map((value) => value / norm);
}

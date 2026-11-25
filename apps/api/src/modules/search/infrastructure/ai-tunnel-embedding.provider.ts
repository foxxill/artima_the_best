import { Inject, Injectable } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../../../shared/kernel/config/index.js';
import { EmbeddingProvider, type EmbedOptions } from '../domain/ports/embedding-provider.port.js';

interface EmbeddingsResponse {
  data?: { embedding?: number[] }[];
}

/**
 * AITunnel, OpenAI-совместимый `/embeddings` (MVP §7.4). SDK не подключается:
 * один POST и строгая проверка того, что вернулось.
 */
@Injectable()
export class AiTunnelEmbeddingProvider extends EmbeddingProvider {
  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {
    super();
  }

  get model(): string {
    return this.config.EMBEDDING_MODEL ?? '';
  }

  get dimensions(): number {
    return this.config.EMBEDDING_DIMENSIONS;
  }

  async embed(texts: readonly string[], options?: EmbedOptions): Promise<number[][]> {
    const baseUrl = this.config.AI_BASE_URL;
    const apiKey = this.config.AI_API_KEY;
    if (!this.config.isEmbeddingConfigured || baseUrl === undefined || apiKey === undefined) {
      throw new Error(
        'EMBEDDING_UNAVAILABLE: нужны AI_BASE_URL, AI_API_KEY и EMBEDDING_MODEL',
      );
    }
    if (texts.length === 0) {
      return [];
    }

    const response = await fetch(`${baseUrl.replace(/\/+$/, '')}/embeddings`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${apiKey}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ model: this.model, input: texts, dimensions: this.dimensions }),
      signal: AbortSignal.timeout(options?.timeoutMs ?? 30_000),
    });

    if (!response.ok) {
      const body = await response.text().catch(() => '');
      throw new Error(`EMBEDDING_HTTP_${response.status}: ${body.slice(0, 300)}`);
    }

    const payload = (await response.json()) as EmbeddingsResponse;
    const vectors = (payload.data ?? []).map((item) => item.embedding ?? []);

    if (vectors.length !== texts.length) {
      throw new Error(
        `EMBEDDING_COUNT_MISMATCH: ожидалось ${texts.length}, получено ${vectors.length}`,
      );
    }
    for (const vector of vectors) {
      if (vector.length !== this.dimensions) {
        throw new Error(
          `EMBEDDING_DIMENSION_MISMATCH: ожидалось ${this.dimensions}, получено ${vector.length}`,
        );
      }
      if (!vector.every((value) => Number.isFinite(value))) {
        throw new Error('EMBEDDING_INVALID_VALUE: вектор содержит NaN или Infinity');
      }
    }

    return vectors;
  }
}

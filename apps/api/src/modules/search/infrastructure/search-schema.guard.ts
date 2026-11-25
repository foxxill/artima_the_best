import { Injectable, Inject, Logger, type OnModuleInit } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../../../shared/kernel/config/index.js';
import { SearchRepository } from '../domain/search.repository.js';

/**
 * `vector(N)` в БД обязан совпадать с `EMBEDDING_DIMENSIONS` (MVP §10): иначе лучше
 * не стартовать, чем писать векторы, которые никогда не найдутся.
 */
@Injectable()
export class SearchSchemaGuard implements OnModuleInit {
  private readonly logger = new Logger(SearchSchemaGuard.name);

  constructor(
    private readonly search: SearchRepository,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async onModuleInit(): Promise<void> {
    await this.search.assertEmbeddingDimensions(this.config.EMBEDDING_DIMENSIONS);
    this.logger.log(`search: vector(${this.config.EMBEDDING_DIMENSIONS}) совпадает с конфигом`);
  }
}

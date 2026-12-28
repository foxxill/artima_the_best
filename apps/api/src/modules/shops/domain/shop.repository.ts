import type { DbTransaction } from '../../../shared/kernel/persistence/transaction.js';
import type {
  CreateShopData,
  Shop,
  ShopLifecycleInput,
  ShopModerationEvent,
  ShopModerationTransitionInput,
  ShopStatus,
  ShopWithApplication,
  UpdateShopPatch,
} from './shop.entity.js';

export abstract class ShopRepository {
  abstract findBySlug(slug: string): Promise<Shop | null>;
  abstract findByOwnerId(ownerUserId: string): Promise<Shop | null>;
  abstract findByIds(ids: readonly string[]): Promise<Shop[]>;

  /** Витринные мастерские: `ACTIVE` и не скрытые. Нужны `catalog` вместо чтения `shops.*` напрямую. */
  abstract findActiveIds(): Promise<string[]>;

  /** Все мастерские: админский список товаров без фильтра по бренду. */
  abstract findAllIds(): Promise<string[]>;

  /** Витринные бренды для `/brands`: `ACTIVE`, не скрытые, сортировка по имени. */
  abstract findPublic(): Promise<Shop[]>;

  /** «Новые бренды» (`PUB-14`, этап 4.5): витринные, одобренные не раньше `since`. */
  abstract findPublicApprovedSince(since: Date): Promise<Shop[]>;

  /** Конфликт уникальности приходит доменной ошибкой: `SLUG_TAKEN` или `SHOP_ALREADY_EXISTS`. */
  abstract create(data: CreateShopData): Promise<Shop>;

  /** `null` — мастерской нет. */
  abstract update(
    id: string,
    patch: UpdateShopPatch,
    tx?: DbTransaction,
  ): Promise<Shop | null>;

  /** Бренды в указанном статусе со своими заявками: давно ожидающие — первыми. */
  abstract listByStatus(status: ShopStatus): Promise<ShopWithApplication[]>;

  /**
   * Условный `updateMany` по `id` и `from`: гонка двух решений даёт
   * `412 INVALID_STATUS_TRANSITION`. Событие и `reviewMessage` — в той же транзакции.
   */
  abstract transition(input: ShopModerationTransitionInput, tx?: DbTransaction): Promise<void>;

  abstract listModerationEvents(shopId: string): Promise<ShopModerationEvent[]>;

  /**
   * Атомарная запись жизненного цикла (отпуск, закрытие): условный `updateMany` по
   * `id` и `from`, поля и событие журнала — в одной транзакции. Гонка двух запросов
   * даёт `412 INVALID_STATUS_TRANSITION`.
   */
  abstract applyLifecycle(input: ShopLifecycleInput): Promise<Shop>;

  /** Автозавершение истёкшего отпуска: `ON_VACATION` → `ACTIVE`, поля окна очищаются. */
  abstract finishVacation(shopId: string): Promise<Shop | null>;
}


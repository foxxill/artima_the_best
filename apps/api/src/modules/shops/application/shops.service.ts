import { randomUUID } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { DomainError, isDomainError } from '../../../shared/kernel/errors/domain-error.js';
import { err, ok, type Result } from '../../../shared/kernel/result.js';
import {
  slugifyText,
  withSlugSuffix,
  withSlugTail,
} from '../../../shared/kernel/slug.js';
import { AuthService, type AuthUser } from '../../identity/index.js';
import { MediaService, type MediaPublicUrls } from '../../media/index.js';
import type { CreateShopBody, UpdateShopBody } from './dto/shop.dto.js';
import { SHOP_SLUG_RULES, type Shop } from '../domain/shop.entity.js';
import { ShopRepository } from '../domain/shop.repository.js';
import { ShopSpaceRepository } from '../domain/space.repository.js';
import { TeamRepository } from '../domain/team.repository.js';
import { isShopStorefrontVisible } from '../domain/vacation.js';

/** Сколько суффиксов `-2`, `-3`… перебрать, прежде чем добавить случайный хвост. */
const MAX_SLUG_PICK_ATTEMPTS = 20;
/** Сколько раз повторить create, если адрес успел занять параллельный запрос. */
const MAX_SLUG_RETRIES = 3;

export interface CreatedShop {
  readonly shop: Shop;
  readonly user: AuthUser;
  readonly token: string;
}

/** Публичный API модуля `shops` (MVP §4). */
@Injectable()
export class ShopsService {
  private readonly logger = new Logger(ShopsService.name);

  constructor(
    private readonly shops: ShopRepository,
    private readonly identity: AuthService,
    private readonly media: MediaService,
    private readonly team: TeamRepository,
    private readonly space: ShopSpaceRepository,
  ) {}

  /**
   * Витрина: активный, не скрытый бренд; бренд в отпуске витрину не закрывает
   * (`BRD-13`, этап 3.6). Приостановленный бренд отвечает `410 SHOP_SUSPENDED` —
   * публичное состояние `SYS-10`, а не `404`. Остальные статусы неотличимы от
   * несуществующего бренда.
   */
  async getShopBySlug(slug: string): Promise<Shop> {
    const shop = await this.shops.findBySlug(slug);
    if (!shop || shop.isHidden) {
      throw DomainError.notFound('SHOP_NOT_FOUND', 'Бренд не найден');
    }
    if (shop.status === 'SUSPENDED') {
      throw DomainError.gone('SHOP_SUSPENDED', 'Бренд временно не принимает заказы', {
        shopId: shop.id,
        slug: shop.slug,
        name: shop.name,
      });
    }
    if (!isShopStorefrontVisible(shop)) {
      throw DomainError.notFound('SHOP_NOT_FOUND', 'Бренд не найден');
    }
    return shop;
  }

  /**
   * Бренд пользователя: свой (владелец) или тот, куда его пригласили (этап 3.4).
   * Права роли проверяет `ShopPermissionGuard` до входа в use-case, поэтому здесь
   * достаточно найти бренд; `404 SHOP_NOT_FOUND` — бренда нет вовсе.
   * Истёкший отпуск закрывается здесь: `ON_VACATION` → `ACTIVE` (этап 3.6).
   */
  async getMyShop(userId: string): Promise<Shop> {
    return this.finishExpiredVacation(await this.findMyShop(userId));
  }

  private async findMyShop(userId: string): Promise<Shop> {
    const owned = await this.shops.findByOwnerId(userId);
    if (owned) {
      return owned;
    }
    const membership = await this.team.findMembershipByAccount(userId);
    if (membership) {
      const [shop] = await this.shops.findByIds([membership.shopId]);
      if (shop) {
        return shop;
      }
    }
    throw DomainError.notFound('SHOP_NOT_FOUND', 'Бренд не создан');
  }

  /** Отпуск закончился по датам: возвращаем статус `ACTIVE`, поля окна очищаются. */
  private async finishExpiredVacation(shop: Shop): Promise<Shop> {
    if (shop.status !== 'ON_VACATION' || shop.vacationTo === null) {
      return shop;
    }
    if (shop.vacationTo.getTime() > Date.now()) {
      return shop;
    }
    return (await this.shops.finishVacation(shop.id)) ?? shop;
  }

  getShopsByIds(ids: readonly string[]): Promise<Shop[]> {
    return this.shops.findByIds(ids);
  }

  /**
   * id мастерских, которые можно показывать публично. `catalog` использует это вместо
   * `JOIN shops."Shop"`: чужие таблицы читает только `search` (MVP §4).
   */
  listActiveShopIds(): Promise<string[]> {
    return this.shops.findActiveIds();
  }

  /** Все бренды: админскому списку товаров нужен id каждого магазина. */
  listAllShopIds(): Promise<string[]> {
    return this.shops.findAllIds();
  }

  /**
   * Email владельцев брендов по их userId (этап 2.3): письма о решениях модерации
   * уходят через outbox, а `catalog` не читает `identity."Account"` напрямую.
   */
  async getOwnerEmails(ownerUserIds: readonly string[]): Promise<Map<string, string>> {
    const result = new Map<string, string>();
    for (const userId of new Set(ownerUserIds)) {
      const account = await this.identity.getAccount(userId);
      if (account) {
        result.set(userId, account.email);
      }
    }
    return result;
  }

  /** Публичный список брендов для `/brands`: `ACTIVE`, не скрытые, по имени. */
  listPublicShops(): Promise<Shop[]> {
    return this.shops.findPublic();
  }

  async createShop(ownerUserId: string, body: CreateShopBody): Promise<Result<CreatedShop>> {
    const existing = await this.shops.findByOwnerId(ownerUserId);
    if (existing) {
      return err(
        DomainError.conflict('SHOP_ALREADY_EXISTS', 'Бренд уже создан', {
          shopId: existing.id,
          slug: existing.slug,
        }),
      );
    }

    // Роль выдаётся до создания: сбой на втором шаге оставит безвредную роль,
    // а не бренд, в который владелец не может попасть.
    await this.identity.grantRole(ownerUserId, 'SELLER');

    let shop: Shop;
    try {
      shop = await this.createWithSlug(ownerUserId, body);
    } catch (error) {
      if (isDomainError(error)) {
        return err(error);
      }
      throw error;
    }

    // Cookie перевыпускается: в старом токене ролей `SELLER` ещё нет (MVP §5).
    const user = await this.identity.buildUser(ownerUserId);
    const token = await this.identity.issueToken(user);

    return ok({ shop, user, token });
  }

  /**
   * `slug` не передан — адрес строится из названия бренда: `base`, `base-2`, `base-3` …
   * Гонку двух одновременных create с одинаковым названием ловит unique-индекс:
   * репозиторий отдаёт `SLUG_TAKEN`, и мы подбираем следующий свободный адрес.
   * Явно переданный `slug` используется как есть, занятый — `409 SLUG_TAKEN`.
   */
  private async createWithSlug(ownerUserId: string, body: CreateShopBody): Promise<Shop> {
    const requestedSlug = body.slug;

    for (let attempt = 1; ; attempt += 1) {
      const slug = requestedSlug ?? (await this.pickFreeSlug(body.name));
      try {
        return await this.shops.create({
          ownerUserId,
          slug,
          name: body.name,
          description: body.description ?? null,
          story: null,
          specialization: null,
          productionInfo: null,
          productionTerms: null,
          websiteUrl: null,
          coverUrl: null,
          logoMediaId: null,
          coverMediaId: null,
          socialLinks: [],
          city: body.city ?? null,
          logoUrl: body.logoUrl ?? null,
          contactPhone: body.contactPhone ?? null,
          pickupAddress: body.pickupAddress ?? null,
          returnPolicy: null,
          shippingPriceMinor: body.shippingPriceMinor,
          pickupAvailable: body.pickupAvailable,
        });
      } catch (error) {
        const canRetry =
          requestedSlug === undefined &&
          attempt < MAX_SLUG_RETRIES &&
          isDomainError(error) &&
          error.code === 'SLUG_TAKEN';
        if (!canRetry) {
          throw error;
        }
      }
    }
  }

  /** `base`, `base-2`, … до `MAX_SLUG_PICK_ATTEMPTS` попыток, дальше — случайный хвост. */
  private async pickFreeSlug(name: string): Promise<string> {
    const base = slugifyText(name, SHOP_SLUG_RULES);
    for (let attempt = 1; attempt <= MAX_SLUG_PICK_ATTEMPTS; attempt += 1) {
      const candidate = withSlugSuffix(base, attempt, SHOP_SLUG_RULES);
      if (!(await this.shops.findBySlug(candidate))) {
        return candidate;
      }
    }
    return withSlugTail(base, randomUUID().replace(/-/g, '').slice(0, 6), SHOP_SLUG_RULES);
  }

  async updateMyShop(ownerUserId: string, body: UpdateShopBody): Promise<Shop> {
    const shop = await this.getMyShop(ownerUserId);
    const { logoMediaId, coverMediaId, ...patch } = body;

    // Файлы логотипа и обложки: публичные URL берём из `media`, клиентский URL не доверяем.
    const requestedMediaIds = [logoMediaId, coverMediaId].filter(
      (id): id is string => id !== undefined,
    );
    const urls =
      requestedMediaIds.length > 0 ? await this.resolveMediaUrls(ownerUserId, requestedMediaIds) : null;

    const updated = await this.shops.update(shop.id, {
      ...patch,
      ...(logoMediaId !== undefined
        ? { logoMediaId, logoUrl: requireMediaUrl(urls, logoMediaId) }
        : {}),
      ...(coverMediaId !== undefined
        ? { coverMediaId, coverUrl: requireMediaUrl(urls, coverMediaId) }
        : {}),
    });
    if (!updated) {
      throw DomainError.notFound('SHOP_NOT_FOUND', 'Бренд не создан');
    }

    // `MediaUsage` синхронизируется после commit: `shops` не входит в транзакцию `media`.
    if (requestedMediaIds.length > 0) {
      await this.syncShopMedia(ownerUserId, shop.id, updated);
    }
    return updated;
  }

  private async resolveMediaUrls(
    ownerUserId: string,
    mediaIds: readonly string[],
  ): Promise<Map<string, MediaPublicUrls>> {
    await this.media.assertAttachable(ownerUserId, mediaIds);
    return this.media.getPublicUrls(mediaIds);
  }

  private async syncShopMedia(ownerUserId: string, shopId: string, shop: Shop): Promise<void> {
    // Медиа блоков Brand Space (этап 4.4) тоже принадлежат бренду: без них воркер
    // удалит файлы как осиротевшие после правки логотипа или обложки.
    const blockMediaIds = await this.space.listBlockMediaIds(shopId);
    const mediaIds = [
      ...[shop.logoMediaId, shop.coverMediaId].filter((id): id is string => id !== null),
      ...blockMediaIds,
    ];
    try {
      await this.media.syncShopMedia(ownerUserId, shopId, mediaIds);
    } catch (error) {
      this.logger.warn(`Не удалось синхронизировать медиа бренда ${shopId}: ${String(error)}`);
    }
  }
}

function requireMediaUrl(urls: Map<string, MediaPublicUrls> | null, mediaId: string): string {
  const url = urls?.get(mediaId);
  if (!url) {
    throw DomainError.validation('MEDIA_NOT_READY', 'Файл ещё не обработан', { mediaId });
  }
  return url.full;
}

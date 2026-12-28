import { Controller, Get, Inject, Param, Query, UseGuards } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../../../shared/kernel/config/index.js';
import { ZodValidationPipe } from '../../../shared/kernel/web/zod-validation.pipe.js';
import { CurrentPrincipalOptional } from '../../../shared/kernel/web/auth/current-principal.decorator.js';
import { OptionalAuthGuard } from '../../../shared/kernel/web/auth/optional-auth.guard.js';
import type { AuthenticatedPrincipal } from '../../../shared/kernel/web/auth/principal.js';
import { RecommendationService } from '../../search/index.js';
import {
  describeShopVacation,
  shopAcceptsOrders,
  type ShopVacationView,
} from '../../shops/index.js';
import { CatalogService, type ListingPage, type ProductCard } from '../application/catalog.service.js';
import {
  listProductsQuerySchema,
  type ListProductsQueryBody,
} from '../application/dto/list-products.query.js';
import {
  listingsQuerySchema,
  type ListingsQueryBody,
} from '../application/dto/listings.query.js';
import type { DescribedAttribute } from '../domain/product-attributes.js';
import type { ProductAvailabilityView } from '../domain/availability.js';
import type { ProductPage } from '../domain/product.entity.js';
import { describeTaxNote } from '../domain/tax-note.js';
import { variantImageUrl } from '../domain/variant-axes.js';

export interface ProductCardResponse {
  readonly id: string;
  readonly slug: string;
  readonly title: string;
  readonly description: string;
  readonly materials: readonly string[];
  readonly tags: readonly string[];
  readonly imageUrls: readonly string[];
  readonly priceFromMinor: number;
  readonly leadTimeDays: number | null;
  readonly publishedAt: Date | null;
  readonly category: { readonly slug: string; readonly name: string; readonly path: string };
  /** Характеристики товара с подписями и единицами (`PDP-09`, этап 1.4). */
  readonly attributes: readonly DescribedAttribute[];
  /** Наличие, сроки и правила покупки (этап 2.1): подпись и бейдж уже готовы. */
  readonly availability: ProductAvailabilityView;
  /** Доставка (`PDP-06`, `PDP-07`, этап 4.3): стоимость из профиля бренда и диапазон дат. */
  readonly delivery: {
    readonly shippingPriceMinor: number;
    readonly pickupAvailable: boolean;
    readonly estimate: {
      readonly minDate: Date;
      readonly maxDate: Date;
      readonly minDays: number;
      readonly maxDays: number;
    };
  };
  /** Условия возврата (`PDP-08`, этап 4.3): текст политики бренда. */
  readonly returns: {
    readonly policy: string | null;
  };
  /** Бренд и продавец (`PDP-02`, `PDP-10`, `BRD-12`, этап 4.3). */
  readonly brand: {
    readonly verified: boolean;
    readonly country: string | null;
    readonly seller: {
      readonly entityType: string;
      readonly registrationData: string;
      readonly country: string | null;
    } | null;
  };
  /** Пометка о налогах (`PDP-04`, этап 4.3): гипотеза до решения `D-01`. */
  readonly taxNote: string;
  readonly shop: {
    readonly slug: string;
    readonly name: string;
    readonly city: string | null;
    readonly logoUrl: string | null;
    /** Условия возврата и производства бренда: показываются до оплаты (этап 5). */
    readonly returnPolicy: string | null;
    readonly productionTerms: string | null;
    /** Как устроено производство бренда (`PDP-10`, этап 4.3). */
    readonly productionInfo: string | null;
    readonly shippingPriceMinor: number;
    readonly pickupAvailable: boolean;
    /** Статус отпуска бренда (`BRD-13`, этап 3.6): `null` — не в отпуске. */
    readonly vacation: ShopVacationView | null;
    /** Принимает ли бренд заказы: `false` — отпуск `HIDE_BUY` или запрошено закрытие. */
    readonly acceptingOrders: boolean;
  };
  readonly variants: ReadonlyArray<{
    readonly id: string;
    readonly title: string;
    readonly attributes: Readonly<Record<string, string>>;
    /** Оси варианта (этап 2.4): `{ "Цвет": "Белый" }`; пусто — вариант без осей. */
    readonly axisValues: Readonly<Record<string, string>>;
    /** Артикул бренда (этап 2.4). */
    readonly sku: string | null;
    /** Фото варианта (этап 2.4): первым в галерее, `null` — своего фото нет. */
    readonly imageUrl: string | null;
    readonly priceMinor: number;
    readonly stockQty: number | null;
    readonly availableQty: number | null;
    readonly isDefault: boolean;
    readonly leadTimeDays: number | null;
  }>;
}

/** Архивная страница (`PUB-30`, этап 2.5): проданный или снятый с продажи товар. */
export interface ArchiveCardResponse {
  readonly id: string;
  readonly slug: string;
  readonly title: string;
  readonly description: string;
  readonly materials: readonly string[];
  readonly imageUrls: readonly string[];
  readonly priceFromMinor: number;
  /** Продан ли экземпляр: `salesCount > 0`. */
  readonly sold: boolean;
  /** Адрес страницы: `/archive/{slug}-{id}`. */
  readonly archivePath: string;
  readonly category: { readonly slug: string; readonly name: string };
  /** Бренд: только активный и не скрытый, иначе `null` (`SYS-02`). */
  readonly shop: {
    readonly id: string;
    readonly slug: string;
    readonly name: string;
    readonly logoUrl: string | null;
  } | null;
}

@Controller()
export class CatalogController {
  constructor(
    private readonly catalog: CatalogService,
    private readonly recommendations: RecommendationService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  @Get('products')
  list(
    @Query(new ZodValidationPipe(listProductsQuerySchema)) query: ListProductsQueryBody,
  ): Promise<ProductPage> {
    return this.catalog.listProducts(query);
  }

  /**
   * Листинг витрины (этап 4.2, `CAT-01…CAT-06`): фильтры раздела, бренда, города,
   * наличия, срока отправки, цены и характеристик; сортировки `CAT-04`; счётчик
   * «N товаров» и фасеты панели фильтров. `422 INVALID_CURSOR` — курсор не от этой
   * сортировки, `422 VALIDATION_ERROR` — неизвестный фильтр или значение.
   */
  @Get('listings')
  listings(
    @Query(new ZodValidationPipe(listingsQuerySchema)) query: ListingsQueryBody,
  ): Promise<ListingPage> {
    return this.catalog.listListings(query);
  }

  /**
   * «Новинки» (`PUB-13`, `CAT-13`, этап 4.5): товары, опубликованные за 30 дней.
   * Фильтры, счётчик и фасеты — как у листинга; сортировка по умолчанию — «Свежее».
   */
  @Get('new')
  newProducts(
    @Query(new ZodValidationPipe(listingsQuerySchema)) query: ListingsQueryBody,
  ): Promise<ListingPage> {
    return this.catalog.listNewProducts(query);
  }

  /** Архивная страница (`PUB-30`, этап 2.5): публичная, просмотр не записывается. */
  @Get('archive/:id')
  async archive(@Param('id') id: string): Promise<ArchiveCardResponse> {
    const { product, category, shop, sold, archivePath } = await this.catalog.getArchiveCard(id);
    return {
      id: product.id,
      slug: product.slug,
      title: product.title,
      description: product.description,
      materials: product.materials,
      imageUrls: product.imageUrls,
      priceFromMinor: product.priceFromMinor,
      sold,
      archivePath,
      category: { slug: category.slug, name: category.name },
      shop: shop
        ? { id: shop.id, slug: shop.slug, name: shop.name, logoUrl: shop.logoUrl }
        : null,
    };
  }

  @Get('shops/:shopSlug/products/:slug')
  @UseGuards(OptionalAuthGuard)
  async card(
    @Param('shopSlug') shopSlug: string,
    @Param('slug') slug: string,
    @CurrentPrincipalOptional() principal: AuthenticatedPrincipal | undefined,
  ): Promise<ProductCardResponse> {
    return this.respond(await this.catalog.getProduct(shopSlug, slug), principal);
  }

  /**
   * Карточка по id (этап 4.1): публичный адрес `/p/{slug}-{id}` не несёт slug бренда,
   * поэтому витрина запрашивает товар по id. Ответ и правила те же, что у адреса
   * со slug бренда: недоступный товар — `410 PRODUCT_GONE`, приостановленный бренд —
   * `410 SHOP_SUSPENDED`.
   */
  @Get('products/:id')
  @UseGuards(OptionalAuthGuard)
  async cardById(
    @Param('id') id: string,
    @CurrentPrincipalOptional() principal: AuthenticatedPrincipal | undefined,
  ): Promise<ProductCardResponse> {
    return this.respond(await this.catalog.getProductById(id), principal);
  }

  /** Ответ карточки один для обоих адресов: просмотр пишется не-владельцу (MVP §7.6). */
  private async respond(
    card: ProductCard,
    principal: AuthenticatedPrincipal | undefined,
  ): Promise<ProductCardResponse> {
    const { product, category, shop, attributes, availability, delivery, brand } = card;

    // Просмотр залогиненным не-владельцем — сигнал рекомендаций (MVP §7.6).
    // Ошибка записи проглатывается внутри сервиса: карточка не должна падать.
    if (principal && principal.userId !== shop.ownerUserId) {
      await this.recommendations.recordInteraction(principal.userId, product.id, 'VIEW');
    }

    const now = new Date();
    return {
      id: product.id,
      slug: product.slug,
      title: product.title,
      description: product.description,
      materials: product.materials,
      tags: product.tags,
      imageUrls: product.imageUrls,
      priceFromMinor: product.priceFromMinor,
      leadTimeDays: product.leadTimeDays,
      publishedAt: product.publishedAt,
      category: { slug: category.slug, name: category.name, path: category.path },
      attributes,
      availability,
      delivery: {
        shippingPriceMinor: shop.shippingPriceMinor,
        pickupAvailable: shop.pickupAvailable,
        estimate: {
          minDate: delivery.minDate,
          maxDate: delivery.maxDate,
          minDays: delivery.minDays,
          maxDays: delivery.maxDays,
        },
      },
      returns: { policy: shop.returnPolicy },
      brand: {
        verified: brand.verified,
        country: brand.country,
        seller: brand.seller
          ? {
              entityType: brand.seller.entityType,
              registrationData: brand.seller.registrationData,
              country: brand.seller.country,
            }
          : null,
      },
      taxNote: describeTaxNote(this.config.PAYMENT_LEGAL_MODEL),
      shop: {
        slug: shop.slug,
        name: shop.name,
        city: shop.city,
        logoUrl: shop.logoUrl,
        returnPolicy: shop.returnPolicy,
        productionTerms: shop.productionTerms,
        productionInfo: shop.productionInfo,
        shippingPriceMinor: shop.shippingPriceMinor,
        pickupAvailable: shop.pickupAvailable,
        vacation: describeShopVacation(shop, now),
        acceptingOrders: shopAcceptsOrders(shop, now),
      },
      variants: product.variants
        .filter((variant) => variant.isActive)
        .map((variant) => ({
          id: variant.id,
          title: variant.title,
          attributes: variant.attributes,
          axisValues: variant.axisValues,
          sku: variant.sku,
          imageUrl: variantImageUrl(product.imageMediaIds, product.imageUrls, variant.imageMediaId),
          priceMinor: variant.priceMinor,
          stockQty: variant.stockQty,
          availableQty:
            variant.stockQty === null
              ? null
              : Math.max(variant.stockQty - variant.reservedQty, 0),
          isDefault: variant.isDefault,
          leadTimeDays: variant.leadTimeDays,
        })),
    };
  }
}

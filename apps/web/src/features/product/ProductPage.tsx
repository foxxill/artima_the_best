import { useEffect, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useParams } from 'react-router';
import type {
  AttributeDimensions,
  ProductCardAttribute,
  ProductCardVariant,
} from '../../api/types';
import {
  brandPath,
  categoriesPath,
  categoryPathFromMaterialized,
  collectionPath,
  productPath,
  productSimilarPath,
  reportProductPath,
  tagPath,
} from '../../app/paths';
import { useSession } from '../../app/session';
import { formatMinor } from '../../lib/money';
import { rememberViewed } from '../../lib/recentlyViewed';
import { parseSlugId } from '../../lib/slugId';
import { Breadcrumbs, type BreadcrumbItem } from '../../ui/Breadcrumbs';
import { Button } from '../../ui/Button';
import { EmptyState, ErrorBox, PageLoading, ProductGridLoading } from '../../ui/PageState';
import { Seo } from '../../ui/Seo';
import { SystemPage } from '../../ui/SystemPage';
import { useAddToCart } from '../cart/queries';
import { ProductGrid } from '../catalog/ProductGrid';
import { FavoriteButton } from '../community/FavoriteButton';
import { ReviewsBlock } from '../reviews/ReviewsBlock';
import { useSimilarProducts } from '../search/queries';
import { ClosingNotice, VacationNotice } from '../shop/ShopStatusNotice';
import { AddToCollectionButton } from './AddToCollectionButton';
import { ProductCardError } from './ProductCardError';
import { ProductGallery } from './ProductGallery';
import { ProductJsonLd } from './ProductJsonLd';
import { formatDeliveryRange, formatSeller } from './product-format';
import { useBrandProducts, useEditorialLabel } from './queries';
import { buildProductJsonLd } from './seo';
import { ShareButton } from './ShareButton';
import { useProductCard } from './useProductCard';
import { chooseAxisValue, optionState, variantAxes } from './variantSelection';

/** Сколько похожих товаров показывает карточка (`PDP-15`). */
const SIMILAR_LIMIT = 12;

export function ProductPage() {
  const params = useParams<{ slugAndId?: string; shopSlug?: string; productSlug?: string }>();
  const ref = params.slugAndId ? parseSlugId(params.slugAndId) : null;
  const productId = ref?.id ?? null;

  // Адрес `/p/{slug}-{id}` без id — потерянная ссылка (`SYS-01`).
  if (params.slugAndId && productId === null) {
    return (
      <SystemPage
        code="404"
        title="Товар не найден"
        description="Адрес карточки должен заканчиваться идентификатором товара."
      >
        <Link to={categoriesPath()}>Все категории →</Link>
      </SystemPage>
    );
  }

  // `key` сбрасывает выбранный вариант, фото и состояние корзины при переходе
  // на другой товар: иначе хуки нового товара унаследуют чужое состояние.
  return (
    <ProductView
      key={productId ?? `${params.shopSlug ?? ''}/${params.productSlug ?? ''}`}
      productId={productId}
      shopSlug={params.shopSlug ?? null}
      productSlug={params.productSlug ?? null}
    />
  );
}

interface ProductViewProps {
  readonly productId: string | null;
  readonly shopSlug: string | null;
  readonly productSlug: string | null;
}

function ProductView({ productId, shopSlug, productSlug }: ProductViewProps) {
  const card = useProductCard({ productId, shopSlug, productSlug });
  const [variantId, setVariantId] = useState<string | null>(null);
  const [activeImage, setActiveImage] = useState(0);
  const [cartError, setCartError] = useState<unknown>(null);
  const [added, setAdded] = useState(false);
  const session = useSession();
  const addToCart = useAddToCart();
  const navigate = useNavigate();
  const location = useLocation();
  // Хук вызывается до ранних возвратов: `id` появится после загрузки карточки.
  const similar = useSimilarProducts(card.data?.id ?? '', SIMILAR_LIMIT);
  const brandProducts = useBrandProducts(card.data?.shop.slug ?? '', card.data?.id ?? '');
  const editorialLabel = useEditorialLabel(card.data?.id ?? '');

  // «Недавно просмотренные» (`NAV-10`, этап 4.6): история живёт только в браузере.
  useEffect(() => {
    const product = card.data;
    if (!product) {
      return;
    }
    rememberViewed({
      id: product.id,
      slug: product.slug,
      shopSlug: product.shop.slug,
      shopName: product.shop.name,
      title: product.title,
      priceFromMinor: product.priceFromMinor,
      imageUrls: product.imageUrls,
    });
  }, [card.data]);

  if (card.isPending) {
    return <PageLoading />;
  }
  if (card.error) {
    return <ProductCardError error={card.error} />;
  }

  const product = card.data;
  if (!product) {
    return null;
  }

  // Канонический адрес — `/p/{slug}-{id}`: старый `/shops/…` и чужой slug заменяются.
  const canonical = productPath(product.slug, product.id);
  if (location.pathname !== canonical) {
    return <Navigate to={canonical} replace />;
  }

  const selected =
    product.variants.find((variant) => variant.id === variantId) ??
    product.variants.find((variant) => variant.isDefault) ??
    product.variants[0];
  const leadTimeDays = selected?.leadTimeDays ?? product.leadTimeDays;
  const axes = variantAxes(product.variants);
  // Фото варианта идёт первым, остальные фото товара — следом без дубля.
  const gallery = selected?.imageUrl
    ? [selected.imageUrl, ...product.imageUrls.filter((url) => url !== selected.imageUrl)]
    : product.imageUrls;
  const categoryTo = categoryPathFromMaterialized(product.category.path);
  const crumbs: BreadcrumbItem[] = [
    { label: 'Все категории', to: categoriesPath() },
    ...(categoryTo ? [{ label: product.category.name, to: categoryTo }] : []),
    { label: product.shop.name, to: brandPath(product.shop.slug) },
    { label: product.title },
  ];
  const origin = window.location.origin;
  const jsonLd = buildProductJsonLd({
    product,
    url: `${origin}${canonical}`,
    crumbs: crumbs.map((crumb) => ({
      name: crumb.label,
      ...(crumb.to ? { url: `${origin}${crumb.to}` } : {}),
    })),
  });

  async function addSelected() {
    if (!selected) {
      return;
    }
    if (!session.data) {
      void navigate('/login', {
        state: { from: `${location.pathname}${location.search}` },
      });
      return;
    }

    try {
      await addToCart.mutateAsync({ variantId: selected.id });
      setAdded(true);
      setCartError(null);
    } catch (error) {
      setAdded(false);
      setCartError(error);
    }
  }

  return (
    <div className="space-y-8">
      {/* OG-превью и canonical карточки (`SOC-11`, `SYSF-06`, этап 4.7). */}
      <Seo
        title={product.title}
        description={product.description}
        image={product.imageUrls[0] ?? null}
        type="product"
        canonicalPath={canonical}
      />
      <Breadcrumbs items={crumbs} />

      <div className="grid gap-8 lg:grid-cols-2">
        <ProductGallery
          images={gallery}
          title={product.title}
          activeIndex={activeImage}
          onSelect={setActiveImage}
        />

        <div className="space-y-6">
          <div className="space-y-2">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <h1 className="font-display text-3xl font-extrabold leading-tight tracking-[-0.03em]">
                {product.title}
              </h1>
              <div className="flex flex-wrap items-center gap-2">
                <AddToCollectionButton productId={product.id} />
                <FavoriteButton productId={product.id} withLabel />
                <ShareButton title={product.title} />
              </div>
            </div>
            {/* Метка редакции (`PDP-22`, этап 4.3): товар входит в опубликованную подборку. */}
            {editorialLabel.data?.collection ? (
              <p className="text-sm">
                <Link
                  to={collectionPath(editorialLabel.data.collection.slug)}
                  className="inline-flex items-center gap-1 rounded-full bg-line/40 px-2 py-0.5 text-xs font-medium text-ink no-underline"
                >
                  ARTIMA SELECTS · {editorialLabel.data.collection.title} →
                </Link>
              </p>
            ) : null}
            {/* Метка «Выбор редакции» (`CAT-08`, этап 4.5): срок и подборка, куда она ведёт. */}
            {editorialLabel.data?.selection ? (
              <p className="text-sm">
                {editorialLabel.data.selection.collection ? (
                  <Link
                    to={collectionPath(editorialLabel.data.selection.collection.slug)}
                    className="inline-flex items-center gap-1 rounded-full bg-ink px-2 py-0.5 text-xs font-medium text-paper no-underline"
                  >
                    Выбор редакции · {editorialLabel.data.selection.collection.title} →
                  </Link>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full bg-ink px-2 py-0.5 text-xs font-medium text-paper">
                    Выбор редакции
                  </span>
                )}
                <span className="ml-2 text-xs text-muted">
                  до {new Date(editorialLabel.data.selection.expiresAt).toLocaleDateString('ru-RU')}
                </span>
              </p>
            ) : null}
            <p className="font-display text-3xl font-extrabold tabular-nums">
              {formatMinor(selected?.priceMinor ?? product.priceFromMinor)}
            </p>
            {/* Пометка о налогах (`PDP-04`, этап 4.3): гипотеза до решения `D-01`. */}
            <p className="text-xs text-muted">{product.taxNote}</p>
            <p className="text-sm text-muted">
              Категория: {product.category.name}
              {leadTimeDays !== null ? ` · изготовление ${leadTimeDays} дн.` : ''}
            </p>
            {/* Наличие и сроки считает сервер (этап 2.1): подпись и бейдж уже готовы. */}
            <p className="text-sm text-ink">{product.availability.label}</p>
          </div>

          {axes.length === 0 ? (
            <fieldset className="space-y-2">
              <legend className="mb-1 text-sm font-semibold uppercase tracking-wide text-muted">
                Вариант
              </legend>
              {product.variants.map((variant) => (
                <label
                  key={variant.id}
                  className={`flex cursor-pointer items-center justify-between rounded-card border px-3 py-2 text-sm ${
                    selected?.id === variant.id
                      ? 'border-ink bg-paper'
                      : 'border-line bg-paper'
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <input
                      type="radio"
                      name="variant"
                      checked={selected?.id === variant.id}
                      onChange={() => {
                        setVariantId(variant.id);
                        setActiveImage(0);
                      }}
                    />
                    <span>{variant.title}</span>
                  </span>
                  <span className="flex flex-col items-end">
                    <span className="font-medium">{formatMinor(variant.priceMinor)}</span>
                    <span className="text-xs text-muted">{availability(variant)}</span>
                  </span>
                </label>
              ))}
            </fieldset>
          ) : (
            <div className="space-y-3">
              {axes.map((axis) => (
                <fieldset key={axis.name} className="space-y-2">
                  <legend className="mb-1 text-sm font-semibold uppercase tracking-wide text-muted">
                    {axis.name}
                  </legend>
                  <div className="flex flex-wrap gap-2">
                    {axis.values.map((value) => {
                      const state = optionState(product.variants, axis.name, value);
                      const active = selected?.axisValues[axis.name] === value;
                      return (
                        <button
                          key={value}
                          type="button"
                          aria-pressed={active}
                          disabled={state.disabled}
                          onClick={() => {
                            setVariantId(
                              chooseAxisValue(product.variants, selected, axis.name, value)?.id ??
                                null,
                            );
                            setActiveImage(0);
                          }}
                          className={`rounded-card border px-3 py-2 text-sm disabled:cursor-not-allowed disabled:opacity-40 ${
                            active ? 'border-ink bg-paper' : 'border-line bg-paper'
                          }`}
                        >
                          {state.disabled ? `${value} — ${state.reason}` : value}
                        </button>
                      );
                    })}
                  </div>
                </fieldset>
              ))}
            </div>
          )}

          {/* Отпуск бренда и блокировка покупки (`BRD-13`, этап 3.6). */}
          {product.shop.vacation ? (
            <VacationNotice
              vacation={product.shop.vacation}
              acceptingOrders={product.shop.acceptingOrders}
            />
          ) : product.shop.acceptingOrders ? null : (
            <ClosingNotice />
          )}

          <div className="space-y-2">
            <Button
              disabled={
                !selected ||
                !product.availability.canBuyNow ||
                addToCart.isPending ||
                session.isPending ||
                (selected.availableQty !== null && selected.availableQty <= 0)
              }
              onClick={() => void addSelected()}
              className="w-full py-3"
            >
              {addToCart.isPending ? 'Добавляем…' : 'В корзину'}
            </Button>
            {cartError ? <ErrorBox error={cartError} /> : null}
            {added ? (
              <p role="status" className="text-sm font-medium text-status-success-text">
                Товар в корзине. <Link to="/cart">Перейти →</Link>
              </p>
            ) : (
              <p className="text-xs text-muted">
                {session.data
                  ? 'Можно добавить несколько штук — количество меняется в корзине.'
                  : 'Войдите, чтобы добавить товар в корзину.'}
              </p>
            )}
            {/* Единственный экземпляр не резервируется в корзине (`PDP-12`, §3.3). */}
            {product.availability.mode === 'ONE_OF_A_KIND' ? (
              <p className="text-xs text-muted">
                Единственный экземпляр не резервируется в корзине: резерв действует только во
                время оплаты.
              </p>
            ) : null}
          </div>

          {/* Доставка (`PDP-06`, `PDP-07`, этап 4.3): диапазон дат и стоимость из профиля бренда. */}
          <section className="space-y-2 rounded-card border border-line bg-paper p-4">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-muted">Доставка</h2>
            <p className="text-sm text-ink">
              Ожидаемая доставка: {formatDeliveryRange(product.delivery.estimate)}
            </p>
            <p className="text-xs text-muted">
              Расчёт по сроку изготовления, обработке бренда и транзиту; отпуск бренда учтён.
            </p>
            <p className="text-sm text-muted">
              {product.delivery.shippingPriceMinor === 0
                ? 'Доставка по России: бесплатно'
                : `Доставка по России: ${formatMinor(product.delivery.shippingPriceMinor)}`}
              {product.delivery.pickupAvailable ? ' · самовывоз доступен' : ''}
            </p>
          </section>

          <section className="space-y-2 rounded-card border border-line bg-paper p-4">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-muted">
              Бренд
            </h2>
            <div className="flex items-center gap-3">
              {product.shop.logoUrl ? (
                <img
                  src={product.shop.logoUrl}
                  alt=""
                  width={40}
                  height={40}
                  className="h-10 w-10 rounded-full object-cover"
                />
              ) : null}
              <div>
                <Link
                  to={brandPath(product.shop.slug)}
                  className="block text-lg font-medium no-underline"
                >
                  {product.shop.name}
                </Link>
                <p className="text-xs text-muted">
                  {[product.shop.city, product.brand.country].filter(Boolean).join(' · ') ||
                    'Город не указан'}
                </p>
              </div>
            </div>
            {/* Значок проверки (`BRD-12`, этап 4.3): что именно проверено — в пояснении. */}
            {product.brand.verified ? (
              <div className="text-sm">
                <p className="font-medium">Бренд проверен ARTIMA</p>
                <p className="text-xs text-muted">
                  Проверены идентичность, авторство по портфолио и способность исполнять заказы.
                  Это не гарантия качества каждого изделия.
                </p>
              </div>
            ) : null}
            {product.brand.seller ? (
              <p className="text-sm text-muted">Продавец: {formatSeller(product.brand.seller)}</p>
            ) : null}
            <p className="text-sm text-muted">
              {product.shop.pickupAvailable ? 'самовывоз' : 'без самовывоза'} · доставка{' '}
              {product.shop.shippingPriceMinor === 0
                ? 'бесплатно'
                : formatMinor(product.shop.shippingPriceMinor)}
            </p>
            <div className="text-sm">
              <p className="font-medium">Условия возврата</p>
              <p className="whitespace-pre-line text-muted">
                {product.returns.policy ?? product.shop.returnPolicy ?? 'Бренд не указал условия возврата'}
              </p>
            </div>
            {/* Происхождение и производство (`PDP-10`, этап 4.3). */}
            {product.shop.productionInfo ? (
              <div className="text-sm">
                <p className="font-medium">Производство</p>
                <p className="whitespace-pre-line text-muted">{product.shop.productionInfo}</p>
              </div>
            ) : null}
            {product.shop.productionTerms ? (
              <div className="text-sm">
                <p className="font-medium">Условия производства</p>
                <p className="whitespace-pre-line text-muted">{product.shop.productionTerms}</p>
              </div>
            ) : null}
            {/* Жалоба на товар (`PDP-20`): форма Trust & Safety — этап 10.1. */}
            <p className="text-xs text-muted">
              <Link to={reportProductPath(product.id)}>Сообщить о проблеме</Link>
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-muted">
              Описание
            </h2>
            <p className="whitespace-pre-line text-sm leading-6 text-ink">
              {product.description}
            </p>
            {product.materials.length > 0 ? (
              <p className="text-sm text-muted">Материалы: {product.materials.join(', ')}</p>
            ) : null}
            {product.tags.length > 0 ? (
              <ul className="flex flex-wrap gap-2 pt-1">
                {product.tags.map((tag) => (
                  <li key={tag}>
                    <Link
                      to={tagPath(tag)}
                      className="rounded-full bg-line/40 px-2 py-0.5 text-xs text-muted no-underline hover:text-ink"
                    >
                      #{tag}
                    </Link>
                  </li>
                ))}
              </ul>
            ) : null}
          </section>

          {product.attributes.length > 0 ? (
            <section className="space-y-2">
              <h2 className="text-sm font-semibold uppercase tracking-wide text-muted">
                Характеристики
              </h2>
              <dl className="divide-y divide-line text-sm">
                {product.attributes.map((attribute) => (
                  <div key={attribute.code} className="flex flex-wrap gap-x-4 py-1.5">
                    <dt className="min-w-32 text-muted">{attribute.name}</dt>
                    <dd className="text-ink">{formatAttributeValue(attribute)}</dd>
                  </div>
                ))}
              </dl>
            </section>
          ) : null}
        </div>
      </div>

      <ReviewsBlock productId={product.id} />

      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-xl font-extrabold uppercase tracking-[-0.02em]">
            Похожие товары
          </h2>
          <Link
            to={productSimilarPath(product.slug, product.id)}
            className="text-sm text-ink underline underline-offset-4"
          >
            Все похожие →
          </Link>
        </div>
        {similar.isPending ? <ProductGridLoading count={6} /> : null}
        {similar.error ? <ErrorBox error={similar.error} /> : null}
        {similar.data && similar.data.items.length === 0 ? (
          <EmptyState>Похожих товаров пока нет.</EmptyState>
        ) : null}
        {similar.data && similar.data.items.length > 0 ? (
          <ProductGrid items={similar.data.items} />
        ) : null}
      </section>

      {/* «Ещё от бренда» (`PDP-16`, этап 4.3): свежие товары бренда без текущего. */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-xl font-extrabold uppercase tracking-[-0.02em]">
            Ещё от бренда
          </h2>
          <Link
            to={brandPath(product.shop.slug)}
            className="text-sm text-ink underline underline-offset-4"
          >
            Все товары бренда →
          </Link>
        </div>
        {brandProducts.isPending ? <ProductGridLoading count={4} /> : null}
        {brandProducts.error ? <ErrorBox error={brandProducts.error} /> : null}
        {brandProducts.data && brandProducts.data.length === 0 ? (
          <EmptyState>Других товаров бренда пока нет.</EmptyState>
        ) : null}
        {brandProducts.data && brandProducts.data.length > 0 ? (
          <ProductGrid items={brandProducts.data} />
        ) : null}
      </section>

      {/* SEO-разметка `Product/Offer/Brand/Breadcrumb` (`PDP-25`, этап 4.3). */}
      <ProductJsonLd data={jsonLd} />
    </div>
  );
}

function availability(variant: ProductCardVariant): string {
  if (variant.stockQty === null) {
    return variant.leadTimeDays !== null ? `под заказ, ${variant.leadTimeDays} дн.` : 'под заказ';
  }
  if ((variant.availableQty ?? 0) <= 0) {
    return 'нет в наличии';
  }
  return `в наличии: ${variant.availableQty ?? 0}`;
}

/** Значение характеристики на витрине: единицы, габариты `Д × Ш × В` и «Да/Нет». */
function formatAttributeValue(attribute: ProductCardAttribute): string {
  const { value, unit } = attribute;
  if (attribute.type === 'DIMENSIONS' && isDimensions(value)) {
    const sizes = `${value.length} × ${value.width} × ${value.height}`;
    return unit === null ? sizes : `${sizes} ${unit}`;
  }
  if (typeof value === 'boolean') {
    return value ? 'Да' : 'Нет';
  }
  if (Array.isArray(value)) {
    return value.join(', ');
  }
  if (typeof value === 'number') {
    return unit === null ? String(value) : `${value} ${unit}`;
  }
  return String(value);
}

function isDimensions(value: unknown): value is AttributeDimensions {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }
  const source = value as Record<string, unknown>;
  return (
    typeof source.length === 'number' &&
    typeof source.width === 'number' &&
    typeof source.height === 'number'
  );
}

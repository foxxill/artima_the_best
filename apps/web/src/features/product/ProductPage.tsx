import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { getProductCard } from '../../api/catalog';
import type { ProductCardVariant } from '../../api/types';
import { useSession } from '../../app/session';
import { formatMinor } from '../../lib/money';
import { ErrorBox, PageLoading } from '../../ui/PageState';
import { useAddToCart } from '../cart/queries';
import { ProductGrid } from '../catalog/ProductGrid';
import { useSimilarProducts } from '../search/queries';

export function ProductPage() {
  const { shopSlug = '', productSlug = '' } = useParams<{
    shopSlug: string;
    productSlug: string;
  }>();

  const card = useQuery({
    queryKey: ['product', shopSlug, productSlug],
    queryFn: () => getProductCard(shopSlug, productSlug),
    enabled: shopSlug !== '' && productSlug !== '',
    retry: false,
  });
  const [variantId, setVariantId] = useState<string | null>(null);
  const [cartError, setCartError] = useState<unknown>(null);
  const [added, setAdded] = useState(false);
  const session = useSession();
  const addToCart = useAddToCart();
  const navigate = useNavigate();
  const location = useLocation();
  // Хук вызывается до ранних возвратов: `id` появится после загрузки карточки.
  const similar = useSimilarProducts(card.data?.id ?? '');

  if (card.isPending) {
    return <PageLoading />;
  }
  if (card.error) {
    return <ErrorBox error={card.error} />;
  }

  const product = card.data;
  if (!product) {
    return null;
  }

  const selected =
    product.variants.find((variant) => variant.id === variantId) ??
    product.variants.find((variant) => variant.isDefault) ??
    product.variants[0];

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
      <nav className="text-sm text-stone-500">
        <Link to="/" className="no-underline hover:underline">
          Каталог
        </Link>
        <span className="px-2">/</span>
        <Link to={`/shops/${product.shop.slug}`} className="no-underline hover:underline">
          {product.shop.name}
        </Link>
        <span className="px-2">/</span>
        <span className="text-stone-900">{product.title}</span>
      </nav>

      <div className="grid gap-8 lg:grid-cols-2">
        <div className="overflow-hidden rounded-xl border border-stone-200 bg-white">
          <div className="aspect-square bg-stone-100">
            {product.imageUrls[0] ? (
              <img
                src={product.imageUrls[0]}
                alt={product.title}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full items-center justify-center text-sm text-stone-400">
                Без фото
              </div>
            )}
          </div>
          {product.imageUrls.length > 1 ? (
            <ul className="flex gap-2 p-3">
              {product.imageUrls.slice(1, 5).map((url) => (
                <li key={url} className="h-16 w-16 overflow-hidden rounded-md bg-stone-100">
                  <img src={url} alt="" className="h-full w-full object-cover" loading="lazy" />
                </li>
              ))}
            </ul>
          ) : null}
        </div>

        <div className="space-y-6">
          <div className="space-y-2">
            <h1 className="text-2xl font-semibold tracking-tight">{product.title}</h1>
            <p className="text-3xl font-semibold">
              {formatMinor(selected?.priceMinor ?? product.priceFromMinor)}
            </p>
            <p className="text-sm text-stone-500">
              Категория: {product.category.name}
              {product.leadTimeDays !== null ? ` · изготовление ${product.leadTimeDays} дн.` : ''}
            </p>
          </div>

          <fieldset className="space-y-2">
            <legend className="mb-1 text-sm font-semibold uppercase tracking-wide text-stone-500">
              Вариант
            </legend>
            {product.variants.map((variant) => (
              <label
                key={variant.id}
                className={`flex cursor-pointer items-center justify-between rounded-lg border px-3 py-2 text-sm ${
                  selected?.id === variant.id
                    ? 'border-stone-900 bg-stone-50'
                    : 'border-stone-200 bg-white'
                }`}
              >
                <span className="flex items-center gap-2">
                  <input
                    type="radio"
                    name="variant"
                    checked={selected?.id === variant.id}
                    onChange={() => setVariantId(variant.id)}
                  />
                  <span>{variant.title}</span>
                </span>
                <span className="flex flex-col items-end">
                  <span className="font-medium">{formatMinor(variant.priceMinor)}</span>
                  <span className="text-xs text-stone-500">{availability(variant)}</span>
                </span>
              </label>
            ))}
          </fieldset>

          <div className="space-y-2">
            <button
              type="button"
              disabled={
                !selected ||
                addToCart.isPending ||
                session.isPending ||
                (selected.availableQty !== null && selected.availableQty <= 0)
              }
              onClick={() => void addSelected()}
              className="w-full rounded-lg bg-stone-900 px-4 py-3 font-medium text-white hover:bg-stone-700 disabled:cursor-not-allowed disabled:bg-stone-300 disabled:text-stone-600"
            >
              {addToCart.isPending ? 'Добавляем…' : 'В корзину'}
            </button>
            {cartError ? <ErrorBox error={cartError} /> : null}
            {added ? (
              <p className="text-sm text-green-700">
                Товар в корзине. <Link to="/cart">Перейти →</Link>
              </p>
            ) : (
              <p className="text-xs text-stone-500">
                {session.data
                  ? 'Можно добавить несколько штук — количество меняется в корзине.'
                  : 'Войдите, чтобы добавить товар в корзину.'}
              </p>
            )}
          </div>

          <section className="rounded-xl border border-stone-200 bg-white p-4">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-stone-500">
              Мастерская
            </h2>
            <Link
              to={`/shops/${product.shop.slug}`}
              className="mt-1 block text-lg font-medium no-underline"
            >
              {product.shop.name}
            </Link>
            <p className="text-sm text-stone-500">
              {product.shop.city ?? 'Город не указан'} ·{' '}
              {product.shop.pickupAvailable ? 'самовывоз' : 'без самовывоза'} · доставка{' '}
              {product.shop.shippingPriceMinor === 0
                ? 'бесплатно'
                : formatMinor(product.shop.shippingPriceMinor)}
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-stone-500">
              Описание
            </h2>
            <p className="whitespace-pre-line text-sm leading-6 text-stone-700">
              {product.description}
            </p>
            {product.materials.length > 0 ? (
              <p className="text-sm text-stone-500">Материалы: {product.materials.join(', ')}</p>
            ) : null}
            {product.tags.length > 0 ? (
              <ul className="flex flex-wrap gap-2 pt-1">
                {product.tags.map((tag) => (
                  <li
                    key={tag}
                    className="rounded-full bg-stone-100 px-2 py-0.5 text-xs text-stone-600"
                  >
                    #{tag}
                  </li>
                ))}
              </ul>
            ) : null}
          </section>
        </div>
      </div>

      {similar.data && similar.data.items.length > 0 ? (
        <section className="space-y-4">
          <h2 className="text-xl font-semibold tracking-tight">Похожие товары</h2>
          <ProductGrid items={similar.data.items} />
        </section>
      ) : null}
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

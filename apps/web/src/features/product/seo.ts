import type { ProductCard } from '../../api/types';

/** Элемент хлебных крошек для `BreadcrumbList` (`PDP-25`). */
export interface BreadcrumbJsonLdItem {
  readonly name: string;
  readonly url?: string;
}

export interface ProductJsonLdInput {
  readonly product: ProductCard;
  readonly url: string;
  readonly crumbs: readonly BreadcrumbJsonLdItem[];
}

/** Копейки → десятичная строка для schema.org: `450000` → `4500.00`. */
export function priceMinorToDecimal(minor: number): string {
  return (minor / 100).toFixed(2);
}

/** Доступность предложения для schema.org `Offer` (`PDP-25`). */
export function offerAvailability(product: ProductCard): string {
  if (!product.availability.canBuyNow) {
    return 'https://schema.org/OutOfStock';
  }
  return product.availability.mode === 'PREORDER'
    ? 'https://schema.org/PreOrder'
    : 'https://schema.org/InStock';
}

/**
 * SEO-разметка карточки товара (`PDP-25`, этап 4.3): `Product`, `Offer`, `Brand`
 * и `BreadcrumbList` одним графом JSON-LD. Цена — в рублях из копеек.
 */
export function buildProductJsonLd(input: ProductJsonLdInput): Record<string, unknown> {
  const { product, url, crumbs } = input;
  const productNode: Record<string, unknown> = {
    '@type': 'Product',
    name: product.title,
    description: product.description,
    image: product.imageUrls,
    brand: { '@type': 'Brand', name: product.shop.name },
    offers: {
      '@type': 'Offer',
      url,
      priceCurrency: 'RUB',
      price: priceMinorToDecimal(product.priceFromMinor),
      availability: offerAvailability(product),
      seller: { '@type': 'Organization', name: product.shop.name },
    },
  };
  if (product.materials.length > 0) {
    productNode.material = product.materials.join(', ');
  }

  return {
    '@context': 'https://schema.org',
    '@graph': [
      productNode,
      {
        '@type': 'BreadcrumbList',
        itemListElement: crumbs.map((crumb, index) => ({
          '@type': 'ListItem',
          position: index + 1,
          name: crumb.name,
          ...(crumb.url ? { item: crumb.url } : {}),
        })),
      },
    ],
  };
}

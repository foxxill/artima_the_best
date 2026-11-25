export interface DocumentVariant {
  readonly title: string;
  readonly attributes: Readonly<Record<string, string>>;
}

/** Снимок товара для документа (MVP §7.2): без цены, остатка и картинок. */
export interface DocumentSource {
  readonly title: string;
  readonly categoryPath: string;
  readonly materials: readonly string[];
  readonly tags: readonly string[];
  readonly description: string;
  readonly variants: readonly DocumentVariant[];
}

/**
 * Снимок для пересчёта: документ плюс поля проекции, которые пишутся
 * вместе с вектором (`priceFromMinor`, `inStock`, видимость).
 */
export interface EmbeddingSource extends DocumentSource {
  readonly productId: string;
  readonly shopId: string;
  readonly priceFromMinor: number;
  readonly inStock: boolean;
  readonly isPublished: boolean;
  readonly isHidden: boolean;
  readonly publishedAt: Date | null;
}

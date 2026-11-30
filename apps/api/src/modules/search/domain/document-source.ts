export interface DocumentVariant {
  readonly title: string;
  readonly attributes: Readonly<Record<string, string>>;
}

/** Снимок товара для документа (MVP §7.2): без цены, остатка и картинок. */
export interface DocumentSource {
  readonly title: string;
  readonly categoryPath: string;
  /** Человекочитаемое имя категории; в документ идёт оно, если задано. */
  readonly categoryTitle?: string;
  readonly materials: readonly string[];
  readonly tags: readonly string[];
  readonly description: string;
  readonly variants: readonly DocumentVariant[];
}

/**
 * Источник документа для воркера. Читается из `search.ProductSearchDoc`:
 * `sourceVersion` защищает от перезаписи более свежего снимка.
 */
export interface EmbeddingSource extends DocumentSource {
  readonly productId: string;
  readonly categoryTitle: string;
  readonly sourceVersion: number;
}

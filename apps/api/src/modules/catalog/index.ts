export { CatalogModule } from './catalog.module.js';
export { CatalogPortsModule } from './catalog-ports.module.js';
export { CatalogService } from './application/catalog.service.js';
export { AdminCategoryService } from './application/admin-category.service.js';
export type {
  AdminCategoryNode,
  AdminCategoryView,
} from './application/admin-category.service.js';
export type {
  CreateCategoryBody,
  UpdateCategoryBody,
} from './application/dto/admin-category.dto.js';
export { ProductModerationService } from './application/product-moderation.service.js';
export { ProductReviewService } from './application/product-review.service.js';
export type { ProductReviewResult } from './application/product-review.service.js';
export type {
  ListingQualityResult,
  QualityIssue,
  QualityIssueCode,
  QualityIssueField,
  QualityIssueSeverity,
} from './domain/listing-quality.js';
export type { ArchiveCard, ListingFacets, ListingPage, ProductCard, RestockedProduct } from './application/catalog.service.js';
export { TaxonomyService } from './application/taxonomy.service.js';
export type {
  PublicTaxonomyDefinition,
  PublicTaxonomyOption,
  PublicTaxonomyView,
} from './application/taxonomy.service.js';
export { AdminTaxonomyService } from './application/admin-taxonomy.service.js';
export type {
  AdminAttributeOptionView,
  AdminAttributeView,
} from './application/admin-taxonomy.service.js';
export type {
  CreateAttributeBody,
  CreateOptionBody,
  UpdateAttributeBody,
  UpdateOptionBody,
} from './application/dto/admin-attribute.dto.js';
export type {
  AttributeValue,
  ProductAttributes,
  ProductAttributeRow,
} from './domain/product-attributes.js';
export type {
  BulkProductResult,
  SellerProductView,
  SellerVariantView,
} from './application/seller-catalog.service.js';
export type { BulkProductsBody } from './application/dto/bulk-products.dto.js';
export type {
  ModerationDecisionBody,
  ModerationProductItem,
  ModerationProductShop,
  ModerationQueueItem,
  ModerationQueueQuery,
  ProductReview,
} from './application/product-moderation.service.js';
export type {
  ModerationDecisionBodySchema,
  ModerationQueueQueryBody,
  ProductModerationBody,
  ProductModerationQuery,
} from './application/dto/product-moderation.dto.js';
export type { ListProductsQueryBody } from './application/dto/list-products.query.js';
export type { ListingsQueryBody } from './application/dto/listings.query.js';
export type {
  CreateProductBody,
  ProductVisibilityBody,
  UpdateProductBody,
} from './application/dto/create-product.dto.js';
export type { AdjustStockBody } from './application/dto/adjust-stock.dto.js';
export type { Category, CategoryNode } from './domain/category.entity.js';
export type {
  Product,
  ProductListItem,
  ProductModerationAction,
  ProductModerationEvent,
  ProductPage,
  ProductReviewState,
  ProductStatus,
  ProductVariant,
  ProductWithVariants,
  SellableVariant,
} from './domain/product.entity.js';
export type { ReserveItem, SessionReservation } from './domain/stock.entity.js';

export { CatalogModule } from './catalog.module.js';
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
export type { ProductCard, RestockedProduct } from './application/catalog.service.js';
export type { BulkProductResult } from './application/seller-catalog.service.js';
export type { BulkProductsBody } from './application/dto/bulk-products.dto.js';
export type {
  ModerationProductItem,
  ModerationProductShop,
  ProductReview,
} from './application/product-moderation.service.js';
export type {
  ProductModerationBody,
  ProductModerationQuery,
} from './application/dto/product-moderation.dto.js';
export type { ListProductsQueryBody } from './application/dto/list-products.query.js';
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
  ProductStatus,
  ProductVariant,
  ProductWithVariants,
  SellableVariant,
} from './domain/product.entity.js';
export type { ReserveItem } from './domain/stock.entity.js';

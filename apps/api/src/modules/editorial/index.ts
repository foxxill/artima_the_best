export { EditorialModule } from './editorial.module.js';
export { EditorialService } from './application/editorial.service.js';
export type {
  AdminCollectionView,
  CollectionView,
  ProductEditorialLabel,
} from './application/editorial.service.js';
export type {
  CreateCollectionBody,
  UpdateCollectionBody,
} from './application/dto/collection.dto.js';
export type {
  CollectionAction,
  CollectionItemLink,
  CollectionStatus,
  CollectionSummary,
  CollectionWithItems,
} from './domain/collection.entity.js';
export { MAX_COLLECTION_ITEMS } from './domain/collection.entity.js';
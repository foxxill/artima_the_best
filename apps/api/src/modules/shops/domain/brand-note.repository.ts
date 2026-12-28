import type { BrandNote, CreateBrandNoteData } from './brand-note.entity.js';

/** Внутренние заметки staff о бренде (этап 3.2, ADF-03). */
export abstract class BrandNoteRepository {
  abstract listByShop(shopId: string): Promise<BrandNote[]>;

  abstract create(data: CreateBrandNoteData): Promise<BrandNote>;
}

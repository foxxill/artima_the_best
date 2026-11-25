import { Controller, Get } from '@nestjs/common';
import { CatalogService } from '../application/catalog.service.js';
import type { CategoryNode } from '../domain/category.entity.js';

@Controller('categories')
export class CategoriesController {
  constructor(private readonly catalog: CatalogService) {}

  @Get()
  list(): Promise<CategoryNode[]> {
    return this.catalog.listCategories();
  }
}

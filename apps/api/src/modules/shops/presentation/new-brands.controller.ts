import { Controller, Get } from '@nestjs/common';
import { BrandDirectoryService } from '../application/brand-directory.service.js';
import {
  toBrandDirectoryItemView,
  type NewBrandsResponse,
} from './brands.controller.js';

/**
 * «Новые бренды» (`PUB-14`, `CAT-14`, этап 4.5): бренды, допущенные за последние
 * 90 дней, с мини-витринами работ. Свежие — первыми; скрытые и не витринные не попадают.
 */
@Controller('new-brands')
export class NewBrandsController {
  constructor(private readonly directory: BrandDirectoryService) {}

  @Get()
  async list(): Promise<NewBrandsResponse> {
    const items = await this.directory.listNewBrands();
    return { items: items.map(toBrandDirectoryItemView) };
  }
}

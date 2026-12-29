import { Controller, Get } from '@nestjs/common';
import { StorefrontService, type HomeView } from '../application/storefront.service.js';

/**
 * Главная витрина (`PUB-01`, этап 4.6): слоты редакции по порядку и фолбэк
 * (новинки, новые бренды, подборки), когда слотов нет или они пусты.
 */
@Controller('home')
export class HomeController {
  constructor(private readonly storefronts: StorefrontService) {}

  @Get()
  home(): Promise<HomeView> {
    return this.storefronts.getHome();
  }
}

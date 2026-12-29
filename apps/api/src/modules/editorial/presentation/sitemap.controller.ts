import { Controller, Get, Header } from '@nestjs/common';
import { SitemapService } from '../application/sitemap.service.js';

/**
 * `sitemap.xml` и `robots.txt` витрины (`SYSF-06`, этап 4.7): публичные маршруты без
 * входа. На стенде reverse proxy отдаёт их по корневым адресам сайта
 * (`docs/DEPLOYMENT.md` §5): `/sitemap.xml` → `/api/sitemap.xml`, `/robots.txt` → `/api/robots.txt`.
 */
@Controller()
export class SitemapController {
  constructor(private readonly sitemap: SitemapService) {}

  @Get('sitemap.xml')
  @Header('Content-Type', 'application/xml; charset=utf-8')
  @Header('Cache-Control', 'public, max-age=900')
  sitemapXml(): Promise<string> {
    return this.sitemap.getSitemapXml();
  }

  @Get('robots.txt')
  @Header('Content-Type', 'text/plain; charset=utf-8')
  @Header('Cache-Control', 'public, max-age=900')
  robots(): string {
    return this.sitemap.getRobotsTxt();
  }
}

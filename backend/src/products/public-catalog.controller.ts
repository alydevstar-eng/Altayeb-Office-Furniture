import { Controller, Get, Headers, Ip, Param, Query } from '@nestjs/common';
import { createHash } from 'crypto';
import { ProductsService } from './products.service';

@Controller('api/public/catalog')
export class PublicCatalogController {
  constructor(private readonly productsService: ProductsService) {}

  private buildVisitorKey(
    visitorId: string | undefined,
    ip: string,
    ua: string | undefined,
  ): string {
    if (visitorId && visitorId.trim().length >= 8) {
      return visitorId.trim().slice(0, 64);
    }
    return createHash('sha256')
      .update(`${ip || ''}|${ua || ''}`)
      .digest('hex')
      .slice(0, 32);
  }

  @Get('product/:token')
  getPublicProduct(
    @Param('token') token: string,
    @Query('v') variantSku: string | undefined,
    @Headers('x-visitor-id') visitorId: string | undefined,
    @Headers('user-agent') ua: string | undefined,
    @Ip() ip: string,
  ) {
    return this.productsService.findPublicProduct(
      token,
      this.buildVisitorKey(visitorId, ip, ua),
      variantSku,
    );
  }

  @Get('bundle/:token')
  getPublicBundle(
    @Param('token') token: string,
    @Query('v') variantSku: string | undefined,
    @Headers('x-visitor-id') visitorId: string | undefined,
    @Headers('user-agent') ua: string | undefined,
    @Ip() ip: string,
  ) {
    return this.productsService.findPublicBundle(
      token,
      this.buildVisitorKey(visitorId, ip, ua),
      variantSku,
    );
  }
}

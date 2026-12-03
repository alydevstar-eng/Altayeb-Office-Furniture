import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '../auth/auth.guard';
import { type TokenPayload } from '../auth/auth.service';
import { Roles, RolesGuard } from '../auth/roles.guard';
import {
  type BundleItemInput,
  type BundleVariantInput,
  ProductsService,
  type VariantInput,
} from './products.service';

@Controller('api/products')
@UseGuards(AuthGuard, RolesGuard)
export class ProductsController {
  constructor(private readonly productsService: ProductsService) {}

  @Roles('gm', 'production', 'sales', 'sales_manager')
  @Get('categories')
  findAllCategories() {
    return this.productsService.findAllCategories();
  }

  @Roles('gm', 'production', 'sales', 'sales_manager')
  @Get('categories/:catId')
  findOneCategory(@Param('catId', ParseIntPipe) catId: number) {
    return this.productsService.findOneCategory(catId);
  }

  @Roles('gm', 'production')
  @Post('categories')
  createCategory(
    @Body() body: { name: string; codePrefix: string; description?: string },
  ) {
    return this.productsService.createCategory(body);
  }

  @Roles('gm', 'production')
  @Patch('categories/:catId')
  updateCategory(
    @Param('catId', ParseIntPipe) catId: number,
    @Body()
    body: { name?: string; codePrefix?: string; description?: string },
  ) {
    return this.productsService.updateCategory(catId, body);
  }

  @Roles('gm', 'production')
  @Delete('categories/:catId')
  deleteCategory(@Param('catId', ParseIntPipe) catId: number) {
    return this.productsService.deleteCategory(catId);
  }

  @Roles('gm', 'production', 'sales', 'sales_manager')
  @Get('bundles')
  findAllBundles(
    @Req() req: { user: TokenPayload },
    @Query('q') q?: string,
    @Query('category') category?: string,
  ) {
    return this.productsService.findAllBundles({ q, category }, req.user);
  }

  @Roles('gm', 'production', 'sales', 'sales_manager')
  @Get('bundles/:bundleId')
  findOneBundle(
    @Param('bundleId', ParseIntPipe) bundleId: number,
    @Req() req: { user: TokenPayload },
  ) {
    return this.productsService.findOneBundle(bundleId, req.user);
  }

  @Roles('gm', 'production')
  @Post('bundles')
  createBundle(
    @Body()
    body: {
      name: string;
      categoryId?: number | string | null;
      category?: string;
      bundlePrice?: number | string;
      costMode?: 'auto' | 'manual';
      costPrice?: number | string | null;
      imageUrl?: string;
      imagePublicId?: string;
      notes?: string;
      items?: BundleItemInput[];
      variants?: BundleVariantInput[];
    },
    @Req() req: { user: TokenPayload },
  ) {
    return this.productsService.createBundle(body, req.user);
  }

  @Roles('gm', 'production')
  @Patch('bundles/:bundleId')
  updateBundle(
    @Param('bundleId', ParseIntPipe) bundleId: number,
    @Body()
    body: {
      name?: string;
      categoryId?: number | string | null;
      category?: string;
      bundlePrice?: number | string;
      costMode?: 'auto' | 'manual';
      costPrice?: number | string | null;
      imageUrl?: string;
      imagePublicId?: string;
      notes?: string;
      items?: BundleItemInput[];
      variants?: BundleVariantInput[];
    },
    @Req() req: { user: TokenPayload },
  ) {
    return this.productsService.updateBundle(bundleId, body, req.user);
  }

  @Roles('gm', 'production')
  @Delete('bundles/:bundleId')
  deleteBundle(@Param('bundleId', ParseIntPipe) bundleId: number) {
    return this.productsService.deleteBundle(bundleId);
  }

  @Roles('gm', 'production')
  @Post('bundles/:bundleId/variants')
  addBundleVariant(
    @Param('bundleId', ParseIntPipe) bundleId: number,
    @Body() body: BundleVariantInput,
  ) {
    return this.productsService.addBundleVariant(bundleId, body);
  }

  @Roles('gm', 'production')
  @Patch('bundles/:bundleId/variants/:variantId')
  updateBundleVariant(
    @Param('bundleId', ParseIntPipe) bundleId: number,
    @Param('variantId', ParseIntPipe) variantId: number,
    @Body() body: Partial<BundleVariantInput>,
  ) {
    return this.productsService.updateBundleVariant(bundleId, variantId, body);
  }

  @Roles('gm', 'production')
  @Delete('bundles/:bundleId/variants/:variantId')
  deleteBundleVariant(
    @Param('bundleId', ParseIntPipe) bundleId: number,
    @Param('variantId', ParseIntPipe) variantId: number,
  ) {
    return this.productsService.deleteBundleVariant(bundleId, variantId);
  }

  @Roles('gm', 'production', 'sales', 'sales_manager')
  @Get()
  findAll(
    @Req() req: { user: TokenPayload },
    @Query('q') q?: string,
    @Query('category') category?: string,
  ) {
    return this.productsService.findAll({ q, category }, req.user);
  }

  @Roles('gm', 'production', 'sales', 'sales_manager')
  @Get(':id')
  findOne(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: { user: TokenPayload },
  ) {
    return this.productsService.findOne(id, req.user);
  }

  @Roles('gm', 'production')
  @Post('bulk-import')
  bulkImport(
    @Body()
    body: {
      rows: {
        name: string;
        category?: string;
        basePrice?: number | string | null;
        costPrice?: number | string | null;
        notes?: string;
      }[];
    },
    @Req() req: { user: TokenPayload },
  ) {
    return this.productsService.bulkImport(body.rows || [], req.user);
  }

  @Roles('gm', 'production')
  @Post()
  create(
    @Body()
    body: {
      name: string;
      categoryId?: number | string | null;
      category?: string;
      basePrice?: number | string | null;
      costPrice?: number | string | null;
      imageUrl?: string;
      imagePublicId?: string;
      notes?: string;
      variants?: VariantInput[];
    },
    @Req() req: { user: TokenPayload },
  ) {
    return this.productsService.create(body, req.user);
  }

  @Roles('gm', 'production')
  @Patch(':id')
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body()
    body: {
      name?: string;
      categoryId?: number | string | null;
      category?: string;
      basePrice?: number | string | null;
      costPrice?: number | string | null;
      imageUrl?: string;
      imagePublicId?: string;
      notes?: string;
    },
    @Req() req: { user: TokenPayload },
  ) {
    return this.productsService.update(id, body, req.user);
  }

  @Roles('gm', 'production')
  @Delete(':id')
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.productsService.remove(id);
  }

  @Roles('gm', 'production')
  @Post(':id/variants')
  addVariant(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: VariantInput,
  ) {
    return this.productsService.addVariant(id, body);
  }

  @Roles('gm', 'production')
  @Patch(':id/variants/:variantId')
  updateVariant(
    @Param('id', ParseIntPipe) id: number,
    @Param('variantId', ParseIntPipe) variantId: number,
    @Body() body: Partial<VariantInput>,
  ) {
    return this.productsService.updateVariant(id, variantId, body);
  }

  @Roles('gm', 'production')
  @Delete(':id/variants/:variantId')
  deleteVariant(
    @Param('id', ParseIntPipe) id: number,
    @Param('variantId', ParseIntPipe) variantId: number,
  ) {
    return this.productsService.deleteVariant(id, variantId);
  }
}

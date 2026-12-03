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
import { type CreatePortfolioDto, PortfolioService } from './portfolio.service';

@Controller('api/portfolio')
@UseGuards(AuthGuard, RolesGuard)
export class PortfolioController {
  constructor(private readonly portfolioService: PortfolioService) {}

  @Get()
  findAll(
    @Query('q') q?: string,
    @Query('productId') productId?: string,
    @Query('bundleId') bundleId?: string,
    @Query('invoiceId') invoiceId?: string,
    @Query('featured') featured?: string,
  ) {
    return this.portfolioService.findAll({
      q,
      productId: productId ? Number(productId) : undefined,
      bundleId: bundleId ? Number(bundleId) : undefined,
      invoiceId: invoiceId ? Number(invoiceId) : undefined,
      featured: featured === 'true' ? true : undefined,
    });
  }

  @Get(':id')
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.portfolioService.findOne(id);
  }

  @Roles('gm', 'marketing_manager', 'marketing', 'sales_manager', 'production')
  @Post()
  create(
    @Body() body: CreatePortfolioDto,
    @Req() req: { user: TokenPayload },
  ) {
    return this.portfolioService.create(body, req.user);
  }

  @Roles('gm', 'marketing_manager', 'marketing', 'sales_manager', 'production')
  @Patch(':id')
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: Partial<CreatePortfolioDto>,
  ) {
    return this.portfolioService.update(id, body);
  }

  @Roles('gm', 'marketing_manager', 'sales_manager')
  @Delete(':id')
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.portfolioService.remove(id);
  }
}

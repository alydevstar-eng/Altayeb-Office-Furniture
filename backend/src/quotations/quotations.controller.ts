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
import { QuotationsService, type UpsertQuotationDto } from './quotations.service';

@Controller('api/quotations')
@UseGuards(AuthGuard, RolesGuard)
@Roles('sales', 'sales_manager', 'gm')
export class QuotationsController {
  constructor(private readonly quotationsService: QuotationsService) {}

  @Get()
  findAll(
    @Req() req: { user: TokenPayload },
    @Query('q') q?: string,
    @Query('status') status?: string,
  ) {
    return this.quotationsService.findAll(req.user, { q, status });
  }

  @Get(':id')
  findOne(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: { user: TokenPayload },
  ) {
    return this.quotationsService.findOne(id, req.user);
  }

  @Post()
  create(
    @Body() body: UpsertQuotationDto,
    @Req() req: { user: TokenPayload },
  ) {
    return this.quotationsService.create(body, req.user);
  }

  @Patch(':id')
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: UpsertQuotationDto,
    @Req() req: { user: TokenPayload },
  ) {
    return this.quotationsService.update(id, body, req.user);
  }

  @Patch(':id/status')
  updateStatus(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { status: string },
    @Req() req: { user: TokenPayload },
  ) {
    return this.quotationsService.updateStatus(id, body.status, req.user);
  }

  @Post(':id/convert')
  convertToInvoice(
    @Param('id', ParseIntPipe) id: number,
    @Body()
    body: {
      deductStock?: boolean;
      warehouseId?: number | null;
      paidAmount?: number;
      deliveryDate?: string | null;
    },
    @Req() req: { user: TokenPayload },
  ) {
    return this.quotationsService.convertToInvoice(id, body, req.user);
  }

  @Roles('sales_manager', 'gm')
  @Delete(':id')
  delete(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: { user: TokenPayload },
  ) {
    return this.quotationsService.delete(id, req.user);
  }
}

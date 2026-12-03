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
import { InvoicesService, type UpsertInvoiceDto } from './invoices.service';

@Controller('api/invoices')
@UseGuards(AuthGuard, RolesGuard)
@Roles('sales', 'sales_manager', 'gm')
export class InvoicesController {
  constructor(private readonly invoicesService: InvoicesService) {}

  @Roles('sales', 'sales_manager', 'gm', 'hr')
  @Get()
  findAll(
    @Req() req: { user: TokenPayload },
    @Query('q') q?: string,
    @Query('status') status?: string,
    @Query('mine') mine?: string,
    @Query('employeeId') employeeId?: string,
  ) {
    return this.invoicesService.findAll(req.user, {
      q,
      status,
      mine: mine === '1' || mine === 'true',
      employeeId: employeeId ? Number(employeeId) : undefined,
    });
  }

  @Roles('sales_manager', 'gm', 'hr')
  @Get('feedbacks')
  getAllFeedbacks() {
    return this.invoicesService.getAllFeedbacks();
  }

  @Roles('sales', 'sales_manager', 'gm', 'production')
  @Get('deliveries')
  listDeliveries(
    @Req() req: { user: TokenPayload },
    @Query('deliveryStatus') deliveryStatus?: string,
    @Query('q') q?: string,
  ) {
    return this.invoicesService.listDeliveries(req.user, { deliveryStatus, q });
  }

  @Roles('sales', 'sales_manager', 'gm', 'production')
  @Get(':id')
  findOne(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: { user: TokenPayload },
  ) {
    return this.invoicesService.findOne(id, req.user);
  }

  @Post()
  create(
    @Body() body: UpsertInvoiceDto,
    @Req() req: { user: TokenPayload },
  ) {
    return this.invoicesService.create(body, req.user);
  }

  @Patch(':id')
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: UpsertInvoiceDto,
    @Req() req: { user: TokenPayload },
  ) {
    return this.invoicesService.update(id, body, req.user);
  }

  @Roles('sales', 'sales_manager', 'gm', 'production')
  @Patch(':id/delivery')
  updateDelivery(
    @Param('id', ParseIntPipe) id: number,
    @Body()
    body: {
      deliveryStatus: string;
      deliveryTrackingNote?: string;
      deliveryNotes?: string;
      deliveryDate?: string | null;
      newAttachments?: { url: string; publicId?: string | null; caption?: string | null }[];
      removeAttachmentUrl?: string | null;
    },
    @Req() req: { user: TokenPayload },
  ) {
    return this.invoicesService.updateDeliveryStatus(id, body, req.user);
  }

  @Roles('sales', 'sales_manager', 'gm')
  @Post('check-due-installments')
  checkDueInstallments() {
    return this.invoicesService.checkDueInstallments();
  }

  @Post(':id/payments')
  addPayment(
    @Param('id', ParseIntPipe) id: number,
    @Body()
    body: {
      amount: number;
      paymentMethod: string;
      paymentDate?: string;
      nextDueDate?: string | null;
      referenceNumber?: string;
      receiptUrl?: string | null;
      receiptPublicId?: string | null;
      notes?: string;
    },
    @Req() req: { user: TokenPayload },
  ) {
    return this.invoicesService.addPayment(id, body, req.user);
  }

  @Roles('sales_manager', 'gm')
  @Delete(':id/payments/:paymentId')
  deletePayment(
    @Param('id', ParseIntPipe) id: number,
    @Param('paymentId', ParseIntPipe) paymentId: number,
    @Req() req: { user: TokenPayload },
  ) {
    return this.invoicesService.deletePayment(id, paymentId, req.user);
  }

  @Post(':id/returns')
  createReturn(
    @Param('id', ParseIntPipe) id: number,
    @Body()
    body: {
      returnType: 'return' | 'exchange';
      warehouseId?: number | null;
      restock?: boolean;
      refundAmount: number;
      reason?: string;
      items: {
        productId?: number | null;
        variantId?: number | null;
        itemTitle: string;
        quantity: number;
        unitPrice: number;
      }[];
    },
    @Req() req: { user: TokenPayload },
  ) {
    return this.invoicesService.createReturn(id, body, req.user);
  }

  @Roles('sales_manager', 'gm')
  @Delete(':id')
  delete(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: { user: TokenPayload },
  ) {
    return this.invoicesService.delete(id, req.user);
  }
}

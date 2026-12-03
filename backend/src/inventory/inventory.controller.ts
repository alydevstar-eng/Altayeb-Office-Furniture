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
import { InventoryService } from './inventory.service';

@Controller('api/inventory')
@UseGuards(AuthGuard, RolesGuard)
export class InventoryController {
  constructor(private readonly inventoryService: InventoryService) {}

  @Roles('gm', 'production', 'sales', 'sales_manager')
  @Get('overview')
  getOverview() {
    return this.inventoryService.getOverview();
  }

  @Roles('gm', 'production', 'sales', 'sales_manager')
  @Get('warehouses')
  findAllWarehouses() {
    return this.inventoryService.findAllWarehouses();
  }

  @Roles('gm', 'production', 'sales', 'sales_manager')
  @Get('warehouses/:id')
  getWarehouseDetail(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: { user: TokenPayload },
  ) {
    return this.inventoryService.getWarehouseDetail(id, req.user);
  }

  @Roles('gm')
  @Post('warehouses')
  createWarehouse(
    @Body()
    body: {
      name: string;
      address?: string;
      phone?: string;
      managerName?: string;
      notes?: string;
    },
  ) {
    return this.inventoryService.createWarehouse(body);
  }

  @Roles('gm')
  @Patch('warehouses/:id')
  updateWarehouse(
    @Param('id', ParseIntPipe) id: number,
    @Body()
    body: {
      name?: string;
      address?: string;
      phone?: string;
      managerName?: string;
      notes?: string;
    },
  ) {
    return this.inventoryService.updateWarehouse(id, body);
  }

  @Roles('gm')
  @Delete('warehouses/:id')
  deleteWarehouse(@Param('id', ParseIntPipe) id: number) {
    return this.inventoryService.deleteWarehouse(id);
  }

  @Roles('gm', 'production', 'sales', 'sales_manager')
  @Get('low-stock')
  getLowStock(@Query('limit') limit?: string) {
    return this.inventoryService.getLowStockItems(limit ? Number(limit) : 10);
  }

  @Roles('gm', 'production', 'sales', 'sales_manager')
  @Get('stocks')
  getStocks(
    @Query('warehouseId') warehouseId?: string,
    @Query('productId') productId?: string,
    @Query('q') q?: string,
    @Query('status') status?: string,
  ) {
    return this.inventoryService.getStocks({
      warehouseId: warehouseId ? Number(warehouseId) : undefined,
      productId: productId ? Number(productId) : undefined,
      q,
      status,
    });
  }

  @Roles('gm', 'production')
  @Post('stock/adjust')
  adjustStock(
    @Body()
    body: {
      warehouseId: number;
      productId: number;
      variantId?: number | null;
      movementType: 'increase' | 'decrease' | 'adjustment' | 'in' | 'out' | 'adjust';
      quantity: number;
      minStock?: number;
      notes?: string;
    },
    @Req() req: { user: TokenPayload },
  ) {
    return this.inventoryService.adjustStock(body, req.user);
  }

  @Roles('gm', 'production')
  @Post('stock/increase-bundle')
  increaseBundleStock(
    @Body()
    body: {
      warehouseId: number;
      bundleId: number;
      bundleVariantId: number;
      bundleCount: number;
      notes?: string;
    },
    @Req() req: { user: TokenPayload },
  ) {
    return this.inventoryService.increaseBundleStock(body, req.user);
  }

  @Roles('gm', 'production')
  @Get('movements')
  getMovements(
    @Query('warehouseId') warehouseId?: string,
    @Query('movementType') movementType?: string,
    @Query('q') q?: string,
  ) {
    return this.inventoryService.getMovements({
      warehouseId: warehouseId ? Number(warehouseId) : undefined,
      movementType,
      q,
    });
  }

  @Roles('gm', 'production', 'sales', 'sales_manager')
  @Get('bundles-availability')
  getBundlesAvailability(@Query('warehouseId') warehouseId?: string) {
    return this.inventoryService.getBundlesAvailability(
      warehouseId ? Number(warehouseId) : undefined,
    );
  }

  // Suppliers, Purchases & Product Cost
  @Roles('gm', 'production', 'sales_manager')
  @Get('suppliers')
  listSuppliers() {
    return this.inventoryService.listSuppliers();
  }

  @Roles('gm', 'production')
  @Post('suppliers')
  createSupplier(
    @Body()
    body: {
      name: string;
      companyName?: string;
      phone?: string;
      email?: string;
      address?: string;
      notes?: string;
    },
  ) {
    return this.inventoryService.createSupplier(body);
  }

  @Roles('gm')
  @Delete('suppliers/:id')
  deleteSupplier(@Param('id', ParseIntPipe) id: number) {
    return this.inventoryService.deleteSupplier(id);
  }

  @Roles('gm', 'production')
  @Get('product-costs')
  listProductCosts() {
    return this.inventoryService.listProductCosts();
  }

  @Roles('gm', 'production')
  @Patch('product-costs')
  updateProductCost(
    @Body()
    body: {
      productId?: number;
      variantId?: number | null;
      bundleId?: number | null;
      bundleVariantId?: number | null;
      costMode?: 'auto' | 'manual';
      costPrice?: number;
    },
    @Req() req: { user: TokenPayload },
  ) {
    return this.inventoryService.updateProductCost(body, req.user);
  }

  @Roles('gm', 'production')
  @Get('profits')
  getProfitsReport(@Query('period') period?: string) {
    return this.inventoryService.getProfitsReport(period || 'all');
  }

  @Roles('gm', 'production')
  @Get('profits/invoices/:id')
  getInvoiceProfitDetail(@Param('id', ParseIntPipe) id: number) {
    return this.inventoryService.getInvoiceProfitDetail(id);
  }

  @Roles('gm', 'production', 'sales_manager')
  @Get('purchases')
  listPurchases() {
    return this.inventoryService.listPurchases();
  }

  @Roles('gm', 'production')
  @Post('purchases')
  createPurchase(
    @Body()
    body: {
      supplierId: number;
      warehouseId?: number | null;
      purchaseDate?: string;
      paidAmount?: number;
      receiveToStock?: boolean;
      updateCostPrice?: boolean;
      notes?: string;
      items: {
        productId?: number | null;
        variantId?: number | null;
        itemTitle: string;
        quantity: number;
        unitCost: number;
      }[];
    },
    @Req() req: { user: TokenPayload },
  ) {
    return this.inventoryService.createPurchase(body, req.user);
  }

  // Stock Transfers
  @Roles('gm', 'production', 'sales_manager')
  @Get('transfers')
  listTransfers() {
    return this.inventoryService.listTransfers();
  }

  @Roles('gm', 'production')
  @Post('transfers')
  createTransfer(
    @Body()
    body: {
      fromWarehouseId: number;
      toWarehouseId: number;
      notes?: string;
      items: {
        productId: number;
        variantId?: number | null;
        itemTitle: string;
        quantity: number;
      }[];
    },
    @Req() req: { user: TokenPayload },
  ) {
    return this.inventoryService.createTransfer(body, req.user);
  }

  @Roles('gm', 'production')
  @Post('transfers/:id/receive')
  receiveTransfer(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: { user: TokenPayload },
  ) {
    return this.inventoryService.receiveTransfer(id, req.user);
  }
}

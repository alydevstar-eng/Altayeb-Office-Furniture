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
  type CreateCustomerInput,
  type CustomerDto,
  type CustomerNoteDto,
  CustomersService,
  type UpdateCustomerInput,
} from './customers.service';

@Controller('api/customers')
@UseGuards(AuthGuard, RolesGuard)
export class CustomersController {
  constructor(private readonly customersService: CustomersService) {}

  @Roles('sales', 'sales_manager', 'gm')
  @Get()
  findAll(
    @Req() req: { user: TokenPayload },
    @Query('salesId') salesId?: string,
  ): Promise<CustomerDto[]> {
    return this.customersService.findAll(
      req.user,
      salesId ? Number(salesId) : undefined,
    );
  }

  @Roles('sales_manager', 'gm')
  @Get('sales-reps')
  findSalesReps() {
    return this.customersService.findSalesReps();
  }

  @Roles('sales_manager', 'gm')
  @Get('analytics/summary')
  getAnalyticsSummary(@Query('date') date?: string) {
    return this.customersService.getAnalyticsSummary(date);
  }

  @Roles('sales_manager', 'gm')
  @Get('analytics/search')
  deepSearch(
    @Query('q') q?: string,
    @Query('status') status?: string,
    @Query('employeeId') employeeId?: string,
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
  ) {
    return this.customersService.deepSearch({
      q,
      status,
      employeeId: employeeId ? Number(employeeId) : undefined,
      dateFrom,
      dateTo,
    });
  }

  @Roles('sales_manager', 'gm')
  @Get('analytics/notes')
  searchNotes(
    @Query('q') q?: string,
    @Query('customerId') customerId?: string,
    @Query('employeeId') employeeId?: string,
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
  ) {
    return this.customersService.searchNotes({
      q,
      customerId: customerId ? Number(customerId) : undefined,
      employeeId: employeeId ? Number(employeeId) : undefined,
      dateFrom,
      dateTo,
    });
  }

  @Roles('sales_manager', 'gm', 'hr')
  @Get('analytics/hr-overview')
  getHrOverview(
    @Req() req: { user: TokenPayload },
    @Query('roleKey') roleKey?: string,
    @Query('employeeId') employeeId?: string,
    @Query('date') date?: string,
  ) {
    return this.customersService.getHrEvaluationsOverview(req.user, {
      roleKey,
      employeeId: employeeId ? Number(employeeId) : undefined,
      date,
    });
  }

  @Roles('sales_manager', 'gm', 'hr')
  @Get('analytics/evaluations')
  getEvaluations(
    @Req() req: { user: TokenPayload },
    @Query('employeeId') employeeId?: string,
    @Query('date') date?: string,
  ) {
    return this.customersService.getEvaluations(
      {
        employeeId: employeeId ? Number(employeeId) : undefined,
        date,
      },
      req.user,
    );
  }

  @Roles('sales_manager', 'gm', 'hr')
  @Post('analytics/evaluations')
  createEvaluation(
    @Body()
    body: {
      employeeId: number;
      rating: number;
      dailyNote: string;
      evalDate?: string;
    },
    @Req() req: { user: TokenPayload },
  ) {
    return this.customersService.createEvaluation(body, req.user);
  }

  @Roles('sales_manager', 'gm', 'hr')
  @Get('analytics/evaluations/:id')
  getEvaluationById(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: { user: TokenPayload },
  ) {
    return this.customersService.getEvaluationById(id, req.user);
  }

  @Roles('sales_manager', 'gm', 'hr')
  @Patch('analytics/evaluations/:id')
  updateEvaluation(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { rating?: number; dailyNote?: string; evalDate?: string },
    @Req() req: { user: TokenPayload },
  ) {
    return this.customersService.updateEvaluation(id, body, req.user);
  }

  @Roles('sales_manager', 'gm', 'hr')
  @Delete('analytics/evaluations/:id')
  deleteEvaluation(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: { user: TokenPayload },
  ) {
    return this.customersService.deleteEvaluation(id, req.user);
  }

  @Roles('sales', 'sales_manager', 'gm')
  @Get(':id')
  findOne(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: { user: TokenPayload },
  ): Promise<{ customer: CustomerDto; notes: CustomerNoteDto[] }> {
    return this.customersService.findOne(id, req.user);
  }

  @Roles('sales', 'sales_manager', 'gm')
  @Post()
  create(
    @Body() dto: CreateCustomerInput,
    @Req() req: { user: TokenPayload },
  ): Promise<CustomerDto> {
    return this.customersService.create(dto, req.user);
  }

  @Roles('sales', 'sales_manager', 'gm')
  @Post('bulk-import')
  bulkImport(
    @Body()
    body: {
      rows: {
        fullName: string;
        phone: string;
        companyName?: string;
        email?: string;
        address?: string;
        status?: string;
      }[];
    },
    @Req() req: { user: TokenPayload },
  ) {
    return this.customersService.bulkImport(body.rows || [], req.user);
  }

  @Roles('sales', 'sales_manager', 'gm')
  @Patch(':id')
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateCustomerInput,
    @Req() req: { user: TokenPayload },
  ): Promise<CustomerDto> {
    return this.customersService.update(id, dto, req.user);
  }

  @Roles('sales', 'sales_manager', 'gm')
  @Delete(':id')
  remove(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: { user: TokenPayload },
  ): Promise<{ deleted: boolean; id: number }> {
    return this.customersService.remove(id, req.user);
  }

  @Roles('sales', 'sales_manager', 'gm')
  @Post(':id/notes')
  addNote(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { note: string },
    @Req() req: { user: TokenPayload },
  ): Promise<CustomerNoteDto> {
    return this.customersService.addNote(id, body.note, req.user);
  }

  @Roles('sales', 'sales_manager', 'gm')
  @Post(':id/documents')
  addDocument(
    @Param('id', ParseIntPipe) id: number,
    @Body()
    body: {
      docType: string;
      title?: string;
      url: string;
      publicId: string;
      format?: string;
    },
    @Req() req: { user: TokenPayload },
  ) {
    return this.customersService.addDocument(id, body, req.user);
  }

  @Roles('sales', 'sales_manager', 'gm')
  @Delete(':id/documents/:docId')
  removeDocument(
    @Param('id', ParseIntPipe) id: number,
    @Param('docId', ParseIntPipe) docId: number,
    @Req() req: { user: TokenPayload },
  ) {
    return this.customersService.removeDocument(id, docId, req.user);
  }

  @Roles('sales_manager', 'gm')
  @Post(':id/transfer')
  transfer(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { targetSalesId: number },
    @Req() req: { user: TokenPayload },
  ): Promise<CustomerDto> {
    return this.customersService.transferCustomer(
      id,
      Number(body.targetSalesId),
      req.user,
    );
  }
}

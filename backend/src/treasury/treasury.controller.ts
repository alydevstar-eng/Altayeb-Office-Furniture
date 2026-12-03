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
import { TreasuryService } from './treasury.service';

@Controller('api/treasury')
@UseGuards(AuthGuard, RolesGuard)
export class TreasuryController {
  constructor(private readonly treasuryService: TreasuryService) {}

  @Roles('gm', 'hr', 'sales_manager')
  @Get('accounts')
  listAccounts() {
    return this.treasuryService.listAccounts();
  }

  @Roles('gm')
  @Post('accounts')
  createAccount(
    @Body()
    body: {
      name: string;
      accountType?: string;
      currency?: 'EGP' | 'USD';
      initialBalance?: number;
      notes?: string;
    },
    @Req() req: { user: TokenPayload },
  ) {
    return this.treasuryService.createAccount(body, req.user);
  }

  @Roles('gm', 'hr')
  @Get('accounts/:id')
  getAccount(@Param('id', ParseIntPipe) id: number) {
    return this.treasuryService.getAccount(id);
  }

  @Roles('gm')
  @Patch('accounts/:id')
  updateAccount(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { name?: string; accountType?: string; notes?: string; isActive?: boolean },
    @Req() req: { user: TokenPayload },
  ) {
    return this.treasuryService.updateAccount(id, body, req.user);
  }

  @Roles('gm')
  @Delete('accounts/:id')
  deleteAccount(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: { user: TokenPayload },
  ) {
    return this.treasuryService.deleteAccount(id, req.user);
  }

  @Roles('gm', 'hr')
  @Get('transactions')
  listTransactions(
    @Query('accountId') accountId?: string,
    @Query('txType') txType?: string,
    @Query('category') category?: string,
    @Query('q') q?: string,
  ) {
    return this.treasuryService.listTransactions({
      accountId: accountId ? Number(accountId) : undefined,
      txType,
      category,
      q,
    });
  }

  @Roles('gm', 'hr')
  @Post('transactions')
  recordTransaction(
    @Body()
    body: {
      accountId: number;
      txType: 'in' | 'out' | 'transfer';
      targetAccountId?: number | null;
      category?: string;
      amount: number;
      txDate?: string;
      description?: string;
      employeeId?: number | null;
      invoiceId?: number | null;
    },
    @Req() req: { user: TokenPayload },
  ) {
    return this.treasuryService.recordTransaction(body, req.user);
  }

  @Roles('gm', 'hr')
  @Get('transactions/:id')
  getTransaction(@Param('id', ParseIntPipe) id: number) {
    return this.treasuryService.getTransaction(id);
  }

  @Roles('gm', 'hr')
  @Patch('transactions/:id')
  updateTransaction(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { category?: string; amount?: number; txDate?: string; description?: string },
    @Req() req: { user: TokenPayload },
  ) {
    return this.treasuryService.updateTransaction(id, body, req.user);
  }

  @Roles('gm', 'hr')
  @Delete('transactions/:id')
  deleteTransaction(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: { user: TokenPayload },
  ) {
    return this.treasuryService.deleteTransaction(id, req.user);
  }

  @Roles('gm', 'hr', 'sales_manager', 'production', 'sales')
  @Get('advances')
  listAdvances(
    @Req() req: { user: TokenPayload },
    @Query('employeeId') employeeId?: string,
    @Query('status') status?: string,
    @Query('q') q?: string,
  ) {
    return this.treasuryService.listAdvances(req.user, {
      employeeId: employeeId ? Number(employeeId) : undefined,
      status,
      q,
    });
  }

  @Roles('gm', 'hr')
  @Post('advances')
  createAdvance(
    @Body()
    body: {
      employeeId: number;
      treasuryAccountId: number;
      amount: number;
      advanceDate?: string;
      dueDate?: string | null;
      reason?: string;
      notes?: string;
    },
    @Req() req: { user: TokenPayload },
  ) {
    return this.treasuryService.createAdvance(body, req.user);
  }

  @Roles('gm', 'hr')
  @Post('advances/bulk-repay')
  bulkRepayAdvances(
    @Body()
    body: {
      scope: 'employee' | 'all';
      employeeId?: number;
      treasuryAccountId: number;
      repaymentDate?: string;
      method?: string;
      notes?: string;
    },
    @Req() req: { user: TokenPayload },
  ) {
    return this.treasuryService.bulkRepayAdvances(body, req.user);
  }

  @Roles('gm', 'hr')
  @Post('advances/:id/repay')
  repayAdvance(
    @Param('id', ParseIntPipe) id: number,
    @Body()
    body: {
      treasuryAccountId: number;
      amount: number;
      repaymentDate?: string;
      method?: string;
      notes?: string;
    },
    @Req() req: { user: TokenPayload },
  ) {
    return this.treasuryService.repayAdvance(id, body, req.user);
  }
}

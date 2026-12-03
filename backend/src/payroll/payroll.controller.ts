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
import { PayrollService } from './payroll.service';

@Controller('api/payroll')
@UseGuards(AuthGuard, RolesGuard)
export class PayrollController {
  constructor(private readonly payrollService: PayrollService) {}

  /* ------------------------------------------------------------------ */
  /* Periods                                                             */
  /* ------------------------------------------------------------------ */

  @Roles('gm', 'hr')
  @Get('periods')
  listPeriods() {
    return this.payrollService.listPeriods();
  }

  /* ------------------------------------------------------------------ */
  /* Adjustments (bonuses / deductions / penalties)                      */
  /* ------------------------------------------------------------------ */

  @Roles('gm', 'hr')
  @Get('adjustments')
  listAdjustments(
    @Query('period') period?: string,
    @Query('employeeId') employeeId?: string,
    @Query('kind') kind?: string,
    @Query('status') status?: string,
    @Query('q') q?: string,
  ) {
    return this.payrollService.listAdjustments({
      period,
      employeeId: employeeId ? Number(employeeId) : undefined,
      kind,
      status,
      q,
    });
  }

  @Roles('gm', 'hr')
  @Post('adjustments')
  createAdjustment(
    @Body()
    body: {
      employeeId: number;
      kind?: string;
      category?: string;
      title: string;
      amount: number;
      adjustmentDate?: string;
      applyMonth?: string;
      reason?: string;
      notes?: string;
    },
    @Req() req: { user: TokenPayload },
  ) {
    return this.payrollService.createAdjustment(body, req.user);
  }

  @Roles('gm', 'hr')
  @Get('adjustments/:id')
  getAdjustment(@Param('id', ParseIntPipe) id: number) {
    return this.payrollService.getAdjustment(id);
  }

  @Roles('gm', 'hr')
  @Patch('adjustments/:id')
  updateAdjustment(
    @Param('id', ParseIntPipe) id: number,
    @Body()
    body: {
      kind?: string;
      category?: string;
      title?: string;
      amount?: number;
      adjustmentDate?: string;
      applyMonth?: string;
      status?: string;
      reason?: string;
      notes?: string;
    },
    @Req() req: { user: TokenPayload },
  ) {
    return this.payrollService.updateAdjustment(id, body, req.user);
  }

  @Roles('gm', 'hr')
  @Delete('adjustments/:id')
  removeAdjustment(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: { user: TokenPayload },
  ) {
    return this.payrollService.removeAdjustment(id, req.user);
  }

  /* ------------------------------------------------------------------ */
  /* Payrolls                                                            */
  /* ------------------------------------------------------------------ */

  @Roles('gm', 'hr')
  @Get('payrolls')
  listPayrolls(
    @Query('period') period?: string,
    @Query('status') status?: string,
    @Query('employeeId') employeeId?: string,
    @Query('q') q?: string,
  ) {
    return this.payrollService.listPayrolls({
      period,
      status,
      employeeId: employeeId ? Number(employeeId) : undefined,
      q,
    });
  }

  @Roles('gm', 'hr')
  @Post('payrolls/generate')
  generatePayrolls(
    @Body() body: { period?: string; employeeIds?: number[]; overwrite?: boolean },
    @Req() req: { user: TokenPayload },
  ) {
    return this.payrollService.generatePayrolls(body, req.user);
  }

  @Roles('gm', 'hr')
  @Get('payrolls/:id')
  getPayroll(@Param('id', ParseIntPipe) id: number) {
    return this.payrollService.getPayrollDetail(id);
  }

  @Roles('gm', 'hr')
  @Patch('payrolls/:id')
  updatePayroll(
    @Param('id', ParseIntPipe) id: number,
    @Body()
    body: {
      advanceDeduction?: number;
      manualBonus?: number;
      manualDeduction?: number;
      notes?: string;
    },
    @Req() req: { user: TokenPayload },
  ) {
    return this.payrollService.updatePayroll(id, body, req.user);
  }

  @Roles('gm', 'hr')
  @Post('payrolls/:id/pay')
  payPayroll(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { treasuryAccountId?: number; payDate?: string },
    @Req() req: { user: TokenPayload },
  ) {
    return this.payrollService.payPayroll(id, body, req.user);
  }

  @Roles('gm', 'hr')
  @Delete('payrolls/:id')
  deletePayroll(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: { user: TokenPayload },
  ) {
    return this.payrollService.deletePayroll(id, req.user);
  }

  /* ------------------------------------------------------------------ */
  /* Financial center & statements                                       */
  /* ------------------------------------------------------------------ */

  @Roles('gm', 'hr')
  @Get('overview')
  getOverview(@Query('period') period?: string) {
    return this.payrollService.getOverview(period);
  }

  @Get('me/statement')
  getMyStatement(
    @Req() req: { user: TokenPayload },
    @Query('period') period?: string,
  ) {
    return this.payrollService.getMyStatement(req.user, period);
  }

  @Get('employees/:id/statement')
  getEmployeeStatement(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: { user: TokenPayload },
    @Query('period') period?: string,
  ) {
    return this.payrollService.getEmployeeStatement(id, period, req.user);
  }
}

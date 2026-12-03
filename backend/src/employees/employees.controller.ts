import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '../auth/auth.guard';
import { type AuthEmployee, type TokenPayload } from '../auth/auth.service';
import { Roles, RolesGuard } from '../auth/roles.guard';
import {
  type CreateEmployeeDto,
  EmployeesService,
  type UpdateEmployeeDto,
} from './employees.service';

@Controller('api/employees')
@UseGuards(AuthGuard, RolesGuard)
@Roles('gm', 'hr', 'sales_manager')
export class EmployeesController {
  constructor(private readonly employeesService: EmployeesService) {}

  @Get()
  findAll(@Req() req: { user: TokenPayload }): Promise<AuthEmployee[]> {
    return this.employeesService.findAll(req.user);
  }

  @Get(':id')
  findOne(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: { user: TokenPayload },
  ): Promise<AuthEmployee> {
    return this.employeesService.findOne(id, req.user);
  }

  @Get(':id/evaluations')
  findEvaluations(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: { user: TokenPayload },
  ) {
    return this.employeesService.findEmployeeEvaluations(id, req.user);
  }

  @Get(':id/performance')
  findPerformance(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: { user: TokenPayload },
  ) {
    return this.employeesService.findEmployeePerformance(id, req.user);
  }

  @Get(':id/interview')
  findInterview(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: { user: TokenPayload },
  ) {
    return this.employeesService.findEmployeeInterview(id, req.user);
  }

  @Post()
  create(
    @Body() dto: CreateEmployeeDto,
    @Req() req: { user: TokenPayload },
  ): Promise<AuthEmployee> {
    return this.employeesService.create(dto, req.user);
  }

  @Patch(':id')
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateEmployeeDto,
    @Req() req: { user: TokenPayload },
  ): Promise<AuthEmployee> {
    return this.employeesService.update(id, dto, req.user);
  }

  @Delete(':id')
  remove(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: { user: TokenPayload },
  ): Promise<{ deleted: boolean; id: number }> {
    return this.employeesService.remove(id, req.user);
  }
}

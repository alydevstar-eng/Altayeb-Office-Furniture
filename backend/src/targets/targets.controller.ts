import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '../auth/auth.guard';
import { type TokenPayload } from '../auth/auth.service';
import { Roles, RolesGuard } from '../auth/roles.guard';
import { TargetsService, type UpsertTargetDto } from './targets.service';

@Controller('api/targets')
@UseGuards(AuthGuard, RolesGuard)
@Roles('sales', 'sales_manager', 'gm')
export class TargetsController {
  constructor(private readonly targetsService: TargetsService) {}

  @Get()
  findByMonth(
    @Req() req: { user: TokenPayload },
    @Query('month') month?: string,
  ) {
    return this.targetsService.findByMonth(req.user, month);
  }

  @Roles('sales_manager', 'gm')
  @Post()
  upsert(@Body() body: UpsertTargetDto, @Req() req: { user: TokenPayload }) {
    return this.targetsService.upsert(body, req.user);
  }

  @Roles('sales_manager', 'gm')
  @Delete(':id')
  delete(@Param('id', ParseIntPipe) id: number) {
    return this.targetsService.delete(id);
  }
}

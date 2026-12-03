import {
  Body,
  Controller,
  Get,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '../auth/auth.guard';
import { type TokenPayload } from '../auth/auth.service';
import { Roles, RolesGuard } from '../auth/roles.guard';
import { ExchangeRateService } from './exchange-rate.service';

@Controller('api/exchange-rate')
@UseGuards(AuthGuard, RolesGuard)
export class ExchangeRateController {
  constructor(private readonly service: ExchangeRateService) {}

  /* GET /api/exchange-rate/current
     متاح لكل المسجلين — يعرض السعر الحالي مع هامش الأمان */
  @Get('current')
  @Roles('gm', 'hr', 'sales_manager', 'sales', 'production', 'marketing_manager', 'marketing')
  getCurrent() {
    return this.service.getCurrentRate();
  }

  /* GET /api/exchange-rate/convert?egp=9000
     تحويل مبلغ بالجنيه لدولار فوراً */
  @Get('convert')
  @Roles('gm', 'hr', 'sales_manager', 'sales', 'production', 'marketing_manager', 'marketing')
  async convert(@Query('egp') egpStr: string) {
    const egp = Number(egpStr);
    if (!egpStr || isNaN(egp) || egp < 0) {
      return { error: 'يجب تمرير قيمة egp صحيحة وموجبة' };
    }
    const rateRes = await this.service.getCurrentRate();
    const usd = this.service.convertEgpToUsd(egp, rateRes.record.adjustedRate);
    return {
      egp,
      usd,
      adjustedRate: rateRes.record.adjustedRate,
      formula: rateRes.formula,
      freshness: rateRes.freshness,
    };
  }

  /* POST /api/exchange-rate/refresh
     تحديث يدوي — للمديرين فقط */
  @Post('refresh')
  @Roles('gm')
  refresh(@Req() _req: { user: TokenPayload }) {
    return this.service.refresh();
  }

  @Get('settings')
  @Roles('gm')
  getSettings() {
    return this.service.getSettings();
  }

  @Patch('settings')
  @Roles('gm')
  updateSettings(
    @Body() body: { marginPct?: number; manualRate?: number | null },
  ) {
    return this.service.updateSettings(body);
  }
}

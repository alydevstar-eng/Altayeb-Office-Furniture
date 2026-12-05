import { Module } from '@nestjs/common';
import { AttendanceModule } from '../attendance/attendance.module';
import { TreasuryModule } from '../treasury/treasury.module';
import { PayrollController } from './payroll.controller';
import { PayrollService } from './payroll.service';

@Module({
  imports: [TreasuryModule, AttendanceModule],
  controllers: [PayrollController],
  providers: [PayrollService],
  exports: [PayrollService],
})
export class PayrollModule {}

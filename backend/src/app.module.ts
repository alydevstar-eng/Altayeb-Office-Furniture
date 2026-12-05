import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { AttendanceModule } from './attendance/attendance.module';
import { AuditModule } from './audit/audit.module';
import { AuthModule } from './auth/auth.module';
import { CloudinaryModule } from './cloudinary/cloudinary.module';
import { CustomersModule } from './customers/customers.module';
import { DatabaseModule } from './database/database.module';
import { EmployeesModule } from './employees/employees.module';
import { OrgModule } from './org/org.module';
import { InventoryModule } from './inventory/inventory.module';
import { InvoicesModule } from './invoices/invoices.module';
import { NotificationsModule } from './notifications/notifications.module';
import { PortfolioModule } from './portfolio/portfolio.module';
import { ProductsModule } from './products/products.module';
import { QuotationsModule } from './quotations/quotations.module';
import { TargetsModule } from './targets/targets.module';
import { ExchangeRateModule } from './exchange-rate/exchange-rate.module';
import { TreasuryModule } from './treasury/treasury.module';
import { PayrollModule } from './payroll/payroll.module';
import { WhatsAppModule } from './whatsapp/whatsapp.module';
import { MeetingsModule } from './meetings/meetings.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env.local', '.env'],
    }),
    DatabaseModule,
    AuthModule,
    AuditModule,
    NotificationsModule,
    EmployeesModule,
    OrgModule,
    CustomersModule,
    CloudinaryModule,
    InventoryModule,
    InvoicesModule,
    QuotationsModule,
    TargetsModule,
    ProductsModule,
    PortfolioModule,
    ExchangeRateModule,
    TreasuryModule,
    PayrollModule,
    AttendanceModule,
    WhatsAppModule,
    MeetingsModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}

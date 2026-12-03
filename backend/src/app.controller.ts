import { Controller, Get, Req, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import { AppService } from './app.service';
import { AuditService } from './audit/audit.service';
import { AuthGuard } from './auth/auth.guard';
import { type TokenPayload } from './auth/auth.service';
import { Roles, RolesGuard } from './auth/roles.guard';
import { CloudinaryService } from './cloudinary/cloudinary.service';
import { DatabaseService } from './database/database.service';

@Controller()
export class AppController {
  constructor(
    private readonly appService: AppService,
    private readonly databaseService: DatabaseService,
    private readonly cloudinaryService: CloudinaryService,
    private readonly auditService: AuditService,
  ) {}

  @Get()
  getHello(): string {
    return this.appService.getHello();
  }

  @Get('api/health')
  getHealth() {
    return {
      status: 'ok',
      service: 'Altayeb Enterprise Management Backend (NestJS)',
    };
  }

  @UseGuards(AuthGuard, RolesGuard)
  @Roles('gm')
  @Get('api/system/status')
  async getSystemStatus() {
    const [db, media, counts] = await Promise.all([
      this.databaseService.healthCheck(),
      this.cloudinaryService.healthCheck(),
      this.databaseService.query<{
        employees_count: string;
        customers_count: string;
        notes_count: string;
        media_count: string;
      }>(`
        SELECT
          (SELECT COUNT(*) FROM employees) AS employees_count,
          (SELECT COUNT(*) FROM customers) AS customers_count,
          (SELECT COUNT(*) FROM customer_notes) AS notes_count,
          (SELECT COUNT(*) FROM media_assets) AS media_count
      `),
    ]);

    const row = counts.rows[0];
    return {
      status: 'ok',
      service: 'Altayeb Enterprise Management Backend (NestJS)',
      database: db,
      cloudinary: media,
      stats: {
        employees: Number(row.employees_count),
        customers: Number(row.customers_count),
        notes: Number(row.notes_count),
        media: Number(row.media_count),
      },
    };
  }

  @UseGuards(AuthGuard, RolesGuard)
  @Roles('gm')
  @Get('api/system/backup')
  async downloadBackup(
    @Req() req: { user: TokenPayload },
    @Res() res: Response,
  ) {
    const tables = [
      'company_profile',
      'showrooms',
      'job_roles',
      'product_categories',
      'products',
      'product_variants',
      'product_bundles',
      'product_bundle_variants',
      'product_bundle_items',
      'warehouses',
      'warehouse_stocks',
      'stock_movements',
      'stock_transfers',
      'suppliers',
      'purchase_invoices',
      'customers',
      'customer_notes',
      'quotations',
      'quotation_items',
      'sales_invoices',
      'sales_invoice_items',
      'invoice_payments',
      'sales_returns',
      'sales_targets',
      'customer_feedbacks',
      'audit_logs',
    ];

    const data: Record<string, unknown[]> = {};
    const empRes = await this.databaseService.query(
      `SELECT id, employee_code, username, full_name, role, role_key, department, showroom_id, phone, email, created_at
       FROM employees ORDER BY id ASC`,
    );
    data.employees = empRes.rows;

    for (const table of tables) {
      try {
        const qRes = await this.databaseService.query(`SELECT * FROM ${table} ORDER BY id ASC`);
        data[table] = qRes.rows;
      } catch {
        data[table] = [];
      }
    }

    await this.auditService.log({
      actor: req.user,
      category: 'permissions',
      action: 'backup_export',
      entityType: 'system',
      entityLabel: 'نسخة احتياطية كاملة',
      summary: 'تصدير نسخة احتياطية كاملة لقاعدة بيانات النظام',
    });

    const today = new Date().toISOString().slice(0, 10);
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="altayeb-backup-${today}.json"`,
    );
    res.send(
      JSON.stringify(
        {
          exportedAt: new Date().toISOString(),
          system: 'Altayeb Office Furniture Enterprise Management System',
          tables: data,
        },
        null,
        2,
      ),
    );
  }
}

import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { type TokenPayload } from '../auth/auth.service';
import { DatabaseService } from '../database/database.service';
import { ExchangeRateService } from '../exchange-rate/exchange-rate.service';
import {
  type CustomBundleComponentInput,
  type InvoiceItemInput,
  InvoicesService,
} from '../invoices/invoices.service';
import { NotificationsService } from '../notifications/notifications.service';

export interface UpsertQuotationDto {
  customerId: number;
  employeeId?: number | null;
  warehouseId?: number | null;
  quotationDate?: string;
  validUntil?: string | null;
  status?: string;
  discountType?: 'amount' | 'percent';
  discountValue?: number;
  taxRate?: number;
  deliveryFee?: number;
  notes?: string | null;
  items: InvoiceItemInput[];
  currency?: 'EGP' | 'USD';
}

@Injectable()
export class QuotationsService {
  constructor(
    private readonly db: DatabaseService,
    private readonly invoicesService: InvoicesService,
    private readonly notifications: NotificationsService,
    private readonly exchangeRateService: ExchangeRateService,
  ) {}

  private computeTotals(dto: UpsertQuotationDto) {
    if (!Array.isArray(dto.items) || dto.items.length === 0) {
      throw new BadRequestException('يجب إضافة منتج أو طقم واحد على الأقل لعرض السعر');
    }

    const normalizedItems = dto.items.map((item) => {
      const qty = Math.max(1, Math.round(Number(item.quantity || 1)));
      const price = Math.max(0, Number(item.unitPrice || 0));
      const lineTotal = Number((qty * price).toFixed(2));
      return {
        ...item,
        quantity: qty,
        unitPrice: price,
        lineTotal,
      };
    });

    const subtotal = Number(
      normalizedItems.reduce((s, i) => s + i.lineTotal, 0).toFixed(2),
    );
    const discountType = dto.discountType === 'percent' ? 'percent' : 'amount';
    const discountValue = Math.max(0, Number(dto.discountValue || 0));
    const discountAmount = Number(
      Math.min(
        subtotal,
        discountType === 'percent'
          ? (subtotal * Math.min(100, discountValue)) / 100
          : discountValue,
      ).toFixed(2),
    );
    const afterDiscount = Math.max(0, subtotal - discountAmount);
    const taxRate = Math.max(0, Number(dto.taxRate || 0));
    const taxAmount = Number(((afterDiscount * taxRate) / 100).toFixed(2));
    const deliveryFee = Math.max(0, Number(dto.deliveryFee || 0));
    const totalAmount = Number((afterDiscount + taxAmount + deliveryFee).toFixed(2));

    return {
      normalizedItems,
      subtotal,
      discountType,
      discountValue,
      discountAmount,
      taxRate,
      taxAmount,
      deliveryFee,
      totalAmount,
    };
  }

  private async insertItems(quotationId: number, items: (InvoiceItemInput & { lineTotal: number })[]) {
    for (const item of items) {
      await this.db.query(
        `INSERT INTO quotation_items (
           quotation_id, item_type, product_id, variant_id, bundle_id, bundle_variant_id,
           item_title, item_sku, quantity, unit_price, line_total, is_custom_bundle, custom_components
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
        [
          quotationId,
          item.itemType,
          item.productId || null,
          item.variantId || null,
          item.bundleId || null,
          item.bundleVariantId || null,
          item.itemTitle,
          item.itemSku || null,
          item.quantity,
          item.unitPrice,
          item.lineTotal,
          Boolean(item.isCustomBundle),
          item.customComponents && item.customComponents.length > 0
            ? JSON.stringify(item.customComponents)
            : null,
        ],
      );
    }
  }

  async findAll(
    user: TokenPayload,
    filters?: { q?: string; status?: string },
  ) {
    const isManager = user.roleKey === 'gm' || user.roleKey === 'sales_manager';
    const params: unknown[] = [];
    const conditions: string[] = [];

    if (!isManager) {
      params.push(user.sub);
      conditions.push(`q.employee_id = $${params.length}`);
    }

    if (filters?.status && filters.status !== 'all') {
      if (filters.status === 'expired') {
        conditions.push(
          `(q.status = 'expired' OR (q.valid_until IS NOT NULL AND q.valid_until < CURRENT_DATE AND q.status IN ('draft', 'sent')))`,
        );
      } else {
        params.push(filters.status);
        conditions.push(`q.status = $${params.length}`);
      }
    }

    if (filters?.q && filters.q.trim()) {
      params.push(`%${filters.q.trim()}%`);
      conditions.push(
        `(q.quotation_number ILIKE $${params.length} OR c.full_name ILIKE $${params.length} OR COALESCE(c.phone, '') ILIKE $${params.length})`,
      );
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const res = await this.db.query<{
      id: number;
      quotation_number: string;
      customer_id: number;
      customer_name: string;
      customer_phone: string | null;
      employee_id: number | null;
      employee_name: string | null;
      quotation_date: string;
      valid_until: string | null;
      status: string;
      total_amount: string;
      converted_invoice_id: number | null;
      converted_invoice_number: string | null;
      items_count: string;
      created_at: Date;
      currency: string;
      rate_snapshot: string | null;
      total_amount_egp: string | null;
    }>(
      `SELECT q.id, q.quotation_number, q.customer_id,
              c.full_name AS customer_name, c.phone AS customer_phone,
              q.employee_id, e.full_name AS employee_name,
              q.quotation_date::text AS quotation_date,
              q.valid_until::text AS valid_until,
              CASE
                WHEN q.valid_until IS NOT NULL AND q.valid_until < CURRENT_DATE AND q.status IN ('draft', 'sent')
                THEN 'expired'
                ELSE q.status
              END AS status,
              q.total_amount::text AS total_amount,
              q.converted_invoice_id,
              si.invoice_number AS converted_invoice_number,
              (SELECT COUNT(*)::text FROM quotation_items qi WHERE qi.quotation_id = q.id) AS items_count,
              q.created_at,
              COALESCE(q.currency, 'EGP') AS currency,
              q.rate_snapshot,
              q.total_amount_egp
       FROM quotations q
       JOIN customers c ON c.id = q.customer_id
       LEFT JOIN employees e ON e.id = q.employee_id
       LEFT JOIN sales_invoices si ON si.id = q.converted_invoice_id
       ${whereClause}
       ORDER BY q.created_at DESC`,
      params,
    );

    return res.rows.map((r) => ({
      id: r.id,
      quotationNumber: r.quotation_number,
      customerId: r.customer_id,
      customerName: r.customer_name,
      customerPhone: r.customer_phone,
      employeeId: r.employee_id,
      employeeName: r.employee_name,
      quotationDate: r.quotation_date,
      validUntil: r.valid_until,
      status: r.status,
      totalAmount: Number(r.total_amount),
      convertedInvoiceId: r.converted_invoice_id,
      convertedInvoiceNumber: r.converted_invoice_number,
      itemsCount: Number(r.items_count),
      createdAt: r.created_at.toISOString(),
      currency: (r.currency || 'EGP') as 'EGP' | 'USD',
      rateSnapshot: r.rate_snapshot ? Number(r.rate_snapshot) : null,
      totalAmountEgp: r.total_amount_egp ? Number(r.total_amount_egp) : null,
    }));
  }

  async findOne(id: number, user: TokenPayload) {
    const res = await this.db.query<{
      id: number;
      quotation_number: string;
      customer_id: number;
      customer_name: string;
      customer_phone: string | null;
      customer_address: string | null;
      customer_company: string | null;
      customer_gender: string | null;
      employee_id: number | null;
      employee_name: string | null;
      employee_phone: string | null;
      employee_code: string | null;
      warehouse_id: number | null;
      warehouse_name: string | null;
      quotation_date: string;
      valid_until: string | null;
      status: string;
      subtotal: string;
      discount_type: 'amount' | 'percent';
      discount_value: string;
      discount_amount: string;
      tax_rate: string;
      tax_amount: string;
      delivery_fee: string;
      total_amount: string;
      notes: string | null;
      converted_invoice_id: number | null;
      converted_invoice_number: string | null;
      converted_at: Date | null;
      currency: string;
      rate_snapshot: string | null;
      total_amount_egp: string | null;
      exchange_rate_id: number | null;
    }>(
      `SELECT q.*,
              c.full_name AS customer_name, c.phone AS customer_phone,
              c.address AS customer_address, c.company_name AS customer_company, c.gender AS customer_gender,
              e.full_name AS employee_name, e.phone AS employee_phone, e.employee_code,
              w.name AS warehouse_name,
              q.quotation_date::text AS quotation_date,
              q.valid_until::text AS valid_until,
              CASE
                WHEN q.valid_until IS NOT NULL AND q.valid_until < CURRENT_DATE AND q.status IN ('draft', 'sent')
                THEN 'expired'
                ELSE q.status
              END AS status,
              si.invoice_number AS converted_invoice_number
       FROM quotations q
       JOIN customers c ON c.id = q.customer_id
       LEFT JOIN employees e ON e.id = q.employee_id
       LEFT JOIN warehouses w ON w.id = q.warehouse_id
       LEFT JOIN sales_invoices si ON si.id = q.converted_invoice_id
       WHERE q.id = $1`,
      [id],
    );

    const row = res.rows[0];
    if (!row) {
      throw new NotFoundException('عرض السعر غير موجود');
    }

    const isManager = user.roleKey === 'gm' || user.roleKey === 'sales_manager';
    if (!isManager && row.employee_id !== user.sub) {
      throw new ForbiddenException('لا يمكنك عرض عرض سعر لا يخصك');
    }

    const itemsRes = await this.db.query<{
      id: number;
      item_type: 'product' | 'bundle';
      product_id: number | null;
      variant_id: number | null;
      bundle_id: number | null;
      bundle_variant_id: number | null;
      item_title: string;
      item_sku: string | null;
      quantity: number;
      unit_price: string;
      line_total: string;
      is_custom_bundle: boolean;
      custom_components: CustomBundleComponentInput[] | null;
      product_name: string | null;
      variant_color: string | null;
      variant_leather: string | null;
      length_cm: string | null;
      width_cm: string | null;
      height_cm: string | null;
    }>(
      `SELECT qi.*,
              p.name AS product_name,
              pv.color AS variant_color,
              pv.leather_color AS variant_leather,
              pv.length_cm::text, pv.width_cm::text, pv.height_cm::text
       FROM quotation_items qi
       LEFT JOIN products p ON p.id = qi.product_id
       LEFT JOIN product_variants pv ON pv.id = qi.variant_id
       WHERE qi.quotation_id = $1
       ORDER BY qi.id ASC`,
      [id],
    );

    const items = await Promise.all(
      itemsRes.rows.map(async (it) => {
        let components: CustomBundleComponentInput[] = [];
        if (it.is_custom_bundle && Array.isArray(it.custom_components)) {
          components = it.custom_components;
        } else if (it.item_type === 'bundle' && it.bundle_variant_id) {
          const compRes = await this.db.query<{
            product_id: number;
            variant_id: number | null;
            product_name: string;
            variant_sku: string | null;
            color: string | null;
            leather_color: string | null;
            length_cm: string | null;
            width_cm: string | null;
            height_cm: string | null;
            quantity: number;
          }>(
            `SELECT bvi.product_id, bvi.variant_id,
                    p.name AS product_name,
                    pv.sku AS variant_sku,
                    pv.color, pv.leather_color,
                    pv.length_cm::text, pv.width_cm::text, pv.height_cm::text,
                    bvi.quantity
             FROM product_bundle_items bvi
             JOIN products p ON p.id = bvi.product_id
             LEFT JOIN product_variants pv ON pv.id = bvi.variant_id
             WHERE bvi.bundle_variant_id = $1
             ORDER BY bvi.id ASC`,
            [it.bundle_variant_id],
          );
          components = compRes.rows.map((c) => {
            const dims = [c.length_cm, c.width_cm, c.height_cm].filter(Boolean);
            return {
              productId: c.product_id,
              variantId: c.variant_id,
              productName: c.product_name,
              variantSku: c.variant_sku,
              color: c.color,
              leatherColor: c.leather_color,
              dimensions: dims.length > 0 ? `${dims.join('×')} سم` : null,
              quantity: c.quantity,
            };
          });
        }

        const dims = [it.length_cm, it.width_cm, it.height_cm].filter(Boolean);
        return {
          id: it.id,
          itemType: it.item_type,
          productId: it.product_id,
          variantId: it.variant_id,
          bundleId: it.bundle_id,
          bundleVariantId: it.bundle_variant_id,
          itemTitle: it.item_title,
          productName: it.product_name,
          itemSku: it.item_sku,
          variantColor: it.variant_color,
          variantLeather: it.variant_leather,
          variantDimensions: dims.length > 0 ? `${dims.join('×')} سم` : null,
          quantity: it.quantity,
          unitPrice: Number(it.unit_price),
          lineTotal: Number(it.line_total),
          isCustomBundle: it.is_custom_bundle,
          components,
        };
      }),
    );

    return {
      quotation: {
        id: row.id,
        quotationNumber: row.quotation_number,
        customerId: row.customer_id,
        customerName: row.customer_name,
        customerPhone: row.customer_phone,
        customerAddress: row.customer_address,
        customerCompany: row.customer_company,
        customerGender:
          row.customer_gender === 'male' || row.customer_gender === 'female'
            ? row.customer_gender
            : null,
        employeeId: row.employee_id,
        employeeName: row.employee_name,
        employeePhone: row.employee_phone,
        employeeCode: row.employee_code,
        warehouseId: row.warehouse_id,
        warehouseName: row.warehouse_name,
        quotationDate: row.quotation_date,
        validUntil: row.valid_until,
        status: row.status,
        subtotal: Number(row.subtotal),
        discountType: row.discount_type,
        discountValue: Number(row.discount_value),
        discountAmount: Number(row.discount_amount),
        taxRate: Number(row.tax_rate),
        taxAmount: Number(row.tax_amount),
        deliveryFee: Number(row.delivery_fee),
        totalAmount: Number(row.total_amount),
        notes: row.notes,
        convertedInvoiceId: row.converted_invoice_id,
        convertedInvoiceNumber: row.converted_invoice_number,
        convertedAt: row.converted_at ? row.converted_at.toISOString() : null,
        currency: (row.currency || 'EGP') as 'EGP' | 'USD',
        rateSnapshot: row.rate_snapshot ? Number(row.rate_snapshot) : null,
        totalAmountEgp: row.total_amount_egp ? Number(row.total_amount_egp) : null,
        exchangeRateId: row.exchange_rate_id || null,
      },
      items,
    };
  }

  async create(dto: UpsertQuotationDto, user: TokenPayload) {
    const customerId = Number(dto.customerId);
    if (!customerId) {
      throw new BadRequestException('يرجى اختيار العميل');
    }

    const isManager = user.roleKey === 'gm' || user.roleKey === 'sales_manager';
    const employeeId = isManager && dto.employeeId ? Number(dto.employeeId) : user.sub;
    const warehouseId = dto.warehouseId ? Number(dto.warehouseId) : null;
    const calc = this.computeTotals(dto);

    const year = new Date().getFullYear();
    const seqRes = await this.db.query<{ next_num: string }>(
      `SELECT COALESCE(MAX(id), 0) + 1 AS next_num FROM quotations`,
    );
    const quotationNumber = `QT-${year}-${String(Number(seqRes.rows[0].next_num)).padStart(4, '0')}`;

    const quotationDate =
      dto.quotationDate && dto.quotationDate.trim()
        ? dto.quotationDate.trim()
        : new Date().toISOString().slice(0, 10);

    const validUntil =
      dto.validUntil && dto.validUntil.trim()
        ? dto.validUntil.trim()
        : new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10);

    const currency = dto.currency === 'USD' ? 'USD' : 'EGP';
    let exchangeRateId: number | null = null;
    let rateSnapshot: number | null = null;
    let totalAmountEgp: number | null = null;

    if (currency === 'USD') {
      const rateData = await this.exchangeRateService.getCurrentRate();
      exchangeRateId = rateData.record.id;
      rateSnapshot = rateData.record.adjustedRate;
      totalAmountEgp = Number((calc.totalAmount * rateData.record.adjustedRate).toFixed(2));
    }

    const insRes = await this.db.query<{ id: number }>(
      `INSERT INTO quotations (
         quotation_number, customer_id, employee_id, warehouse_id,
         quotation_date, valid_until, status,
         subtotal, discount_type, discount_value, discount_amount,
         tax_rate, tax_amount, delivery_fee, total_amount, notes, created_by_id,
         currency, exchange_rate_id, rate_snapshot, total_amount_egp
       )
       VALUES ($1,$2,$3,$4,$5::date,$6::date,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21)
       RETURNING id`,
      [
        quotationNumber,
        customerId,
        employeeId,
        warehouseId,
        quotationDate,
        validUntil,
        dto.status || 'sent',
        calc.subtotal,
        calc.discountType,
        calc.discountValue,
        calc.discountAmount,
        calc.taxRate,
        calc.taxAmount,
        calc.deliveryFee,
        calc.totalAmount,
        dto.notes?.trim() || null,
        user.sub,
        currency,
        exchangeRateId,
        rateSnapshot,
        totalAmountEgp,
      ],
    );

    const quotationId = insRes.rows[0].id;
    await this.insertItems(quotationId, calc.normalizedItems);

    const created = await this.findOne(quotationId, user);
    await this.notifications.safeDispatch({
      recipientIds: employeeId ? [employeeId] : [],
      roleKeys: ['gm', 'sales_manager'],
      excludeActorId: user.sub,
      actorId: user.sub,
      actorName: user.username,
      type: 'quotation_created',
      category: 'sales',
      priority: 'normal',
      title: `عرض سعر جديد ${quotationNumber}`,
      message: `تم إصدار عرض السعر ${quotationNumber} للعميل ${created.quotation.customerName} بقيمة ${calc.totalAmount.toLocaleString('en-US')} ${currency === 'USD' ? '$' : 'ج.م'}`,
      actionUrl: `/crm/quotations/${quotationId}`,
      entityType: 'quotation',
      entityId: quotationId,
    });

    return created;
  }

  async update(id: number, dto: UpsertQuotationDto, user: TokenPayload) {
    const existing = await this.findOne(id, user);
    if (existing.quotation.status === 'converted') {
      throw new BadRequestException('لا يمكن تعديل عرض سعر تم تحويله بالفعل إلى فاتورة');
    }

    const isManager = user.roleKey === 'gm' || user.roleKey === 'sales_manager';
    const customerId = Number(dto.customerId || existing.quotation.customerId);
    const employeeId =
      isManager && dto.employeeId ? Number(dto.employeeId) : existing.quotation.employeeId;
    const warehouseId =
      dto.warehouseId !== undefined
        ? dto.warehouseId
          ? Number(dto.warehouseId)
          : null
        : existing.quotation.warehouseId;

    const calc = this.computeTotals(dto);
    const totalAmountEgp =
      existing.quotation.currency === 'USD' && existing.quotation.rateSnapshot
        ? Number((calc.totalAmount * existing.quotation.rateSnapshot).toFixed(2))
        : existing.quotation.totalAmountEgp;

    await this.db.query(
      `UPDATE quotations
       SET customer_id = $1, employee_id = $2, warehouse_id = $3,
           quotation_date = $4::date, valid_until = $5::date, status = $6,
           subtotal = $7, discount_type = $8, discount_value = $9, discount_amount = $10,
           tax_rate = $11, tax_amount = $12, delivery_fee = $13, total_amount = $14,
           notes = $15, total_amount_egp = $16, updated_at = NOW()
       WHERE id = $17`,
      [
        customerId,
        employeeId,
        warehouseId,
        dto.quotationDate?.trim() || existing.quotation.quotationDate,
        dto.validUntil?.trim() || existing.quotation.validUntil,
        dto.status || existing.quotation.status,
        calc.subtotal,
        calc.discountType,
        calc.discountValue,
        calc.discountAmount,
        calc.taxRate,
        calc.taxAmount,
        calc.deliveryFee,
        calc.totalAmount,
        dto.notes?.trim() || null,
        totalAmountEgp,
        id,
      ],
    );

    await this.db.query('DELETE FROM quotation_items WHERE quotation_id = $1', [id]);
    await this.insertItems(id, calc.normalizedItems);
    return this.findOne(id, user);
  }

  async updateStatus(id: number, status: string, user: TokenPayload) {
    const existing = await this.findOne(id, user);
    if (existing.quotation.status === 'converted') {
      throw new BadRequestException('عرض السعر محول بالفعل إلى فاتورة');
    }
    const allowed = ['draft', 'sent', 'approved', 'rejected', 'expired'];
    if (!allowed.includes(status)) {
      throw new BadRequestException('حالة عرض السعر غير صالحة');
    }
    await this.db.query(
      `UPDATE quotations SET status = $1, updated_at = NOW() WHERE id = $2`,
      [status, id],
    );
    return this.findOne(id, user);
  }

  async convertToInvoice(
    id: number,
    dto: {
      deductStock?: boolean;
      warehouseId?: number | null;
      paidAmount?: number;
      deliveryDate?: string | null;
    },
    user: TokenPayload,
  ) {
    const existing = await this.findOne(id, user);
    if (existing.quotation.status === 'converted' && existing.quotation.convertedInvoiceId) {
      throw new BadRequestException('تم تحويل عرض السعر هذا إلى فاتورة مسبقاً');
    }

    const q = existing.quotation;
    const warehouseId =
      dto.warehouseId !== undefined ? dto.warehouseId : q.warehouseId;

    const createdInvoice = await this.invoicesService.create(
      {
        customerId: q.customerId,
        employeeId: q.employeeId,
        warehouseId: warehouseId || null,
        deductStock: Boolean(dto.deductStock && warehouseId),
        invoiceDate: new Date().toISOString().slice(0, 10),
        deliveryDate: dto.deliveryDate || null,
        status: 'confirmed',
        discountType: q.discountType,
        discountValue: q.discountValue,
        taxRate: q.taxRate,
        deliveryFee: q.deliveryFee,
        paidAmount: Number(dto.paidAmount || 0),
        notes: [
          `محول من عرض السعر ${q.quotationNumber}`,
          q.notes || '',
        ]
          .filter(Boolean)
          .join(' — '),
        items: existing.items.map((it) => ({
          itemType: it.itemType,
          productId: it.productId,
          variantId: it.variantId,
          bundleId: it.bundleId,
          bundleVariantId: it.bundleVariantId,
          itemTitle: it.itemTitle,
          itemSku: it.itemSku,
          quantity: it.quantity,
          unitPrice: it.unitPrice,
          isCustomBundle: it.isCustomBundle,
          customComponents: it.isCustomBundle ? it.components : undefined,
        })),
        currency: (q.currency as 'EGP' | 'USD') || 'EGP',
      },
      user,
    );

    await this.db.query(
      `UPDATE quotations
       SET status = 'converted',
           converted_invoice_id = $1,
           converted_at = NOW(),
           updated_at = NOW()
       WHERE id = $2`,
      [createdInvoice.invoice.id, id],
    );

    await this.notifications.safeDispatch({
      recipientIds: q.employeeId ? [q.employeeId] : [],
      roleKeys: ['gm', 'sales_manager'],
      excludeActorId: user.sub,
      actorId: user.sub,
      actorName: user.username,
      type: 'quotation_converted',
      category: 'invoices',
      priority: 'high',
      title: `تحويل عرض السعر ${q.quotationNumber} إلى فاتورة`,
      message: `تمت الموافقة وتحويل عرض السعر ${q.quotationNumber} إلى الفاتورة ${createdInvoice.invoice.invoiceNumber}`,
      actionUrl: `/crm/invoices/${createdInvoice.invoice.id}`,
      entityType: 'invoice',
      entityId: createdInvoice.invoice.id,
    });

    return {
      quotationId: id,
      invoice: createdInvoice.invoice,
    };
  }

  async delete(id: number, user: TokenPayload) {
    const existing = await this.findOne(id, user);
    if (existing.quotation.status === 'converted') {
      throw new BadRequestException('لا يمكن حذف عرض سعر محول إلى فاتورة');
    }
    await this.db.query('DELETE FROM quotations WHERE id = $1', [id]);
    return { deleted: true, id };
  }
}

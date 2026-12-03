import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomBytes } from 'crypto';
import { AuditService } from '../audit/audit.service';
import { type TokenPayload } from '../auth/auth.service';
import { DatabaseService } from '../database/database.service';
import { ExchangeRateService } from '../exchange-rate/exchange-rate.service';
import { InventoryService } from '../inventory/inventory.service';
import { NotificationsService } from '../notifications/notifications.service';

export interface CustomBundleComponentInput {
  productId: number;
  variantId?: number | null;
  productName: string;
  variantSku?: string | null;
  color?: string | null;
  leatherColor?: string | null;
  dimensions?: string | null;
  quantity: number;
}

export interface InvoiceItemInput {
  itemType: 'product' | 'bundle';
  productId?: number | null;
  variantId?: number | null;
  bundleId?: number | null;
  bundleVariantId?: number | null;
  itemTitle: string;
  itemSku?: string | null;
  quantity: number;
  unitPrice: number;
  isCustomBundle?: boolean;
  customComponents?: CustomBundleComponentInput[];
}

export interface UpsertInvoiceDto {
  customerId: number;
  employeeId?: number | null;
  warehouseId?: number | null;
  deductStock?: boolean;
  invoiceDate?: string;
  deliveryDate?: string | null;
  status?: string;
  discountType?: 'amount' | 'percent';
  discountValue?: number;
  taxRate?: number;
  deliveryFee?: number;
  paidAmount?: number;
  notes?: string | null;
  deliveryStatus?: string;
  deliveryNotes?: string | null;
  deliveryAttachments?: {
    url: string;
    publicId?: string | null;
    caption?: string | null;
  }[];
  items: InvoiceItemInput[];
  currency?: 'EGP' | 'USD';
}

@Injectable()
export class InvoicesService {
  constructor(
    private readonly db: DatabaseService,
    private readonly inventoryService: InventoryService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
    private readonly exchangeRateService: ExchangeRateService,
  ) {}

  private computeTotals(dto: UpsertInvoiceDto) {
    if (!Array.isArray(dto.items) || dto.items.length === 0) {
      throw new BadRequestException('يجب إضافة منتج أو باكدج واحد على الأقل للفاتورة');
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
    const rawDiscount =
      discountType === 'percent'
        ? (subtotal * Math.min(100, discountValue)) / 100
        : discountValue;
    const discountAmount = Number(Math.min(subtotal, rawDiscount).toFixed(2));

    const afterDiscount = Math.max(0, subtotal - discountAmount);
    const taxRate = Math.max(0, Math.min(100, Number(dto.taxRate || 0)));
    const taxAmount = Number(((afterDiscount * taxRate) / 100).toFixed(2));
    const deliveryFee = Math.max(0, Number(dto.deliveryFee || 0));
    const totalAmount = Number(
      (afterDiscount + taxAmount + deliveryFee).toFixed(2),
    );
    const paidAmount = Math.max(
      0,
      Math.min(totalAmount, Number(dto.paidAmount || 0)),
    );
    const remainingAmount = Number(
      Math.max(0, totalAmount - paidAmount).toFixed(2),
    );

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
      paidAmount,
      remainingAmount,
    };
  }

  async findAll(
    user: TokenPayload,
    filters?: {
      q?: string;
      status?: string;
      mine?: boolean;
      employeeId?: number;
    },
  ) {
    const isManager =
      user.roleKey === 'gm' ||
      user.roleKey === 'sales_manager' ||
      user.roleKey === 'hr';
    const q = filters?.q?.trim() || null;
    const status = filters?.status?.trim() || null;

    let targetEmployeeId: number | null = null;
    if (filters?.mine || !isManager) {
      targetEmployeeId = user.sub;
    } else if (filters?.employeeId) {
      targetEmployeeId = Number(filters.employeeId);
    }

    const res = await this.db.query<{
      id: number;
      invoice_number: string;
      customer_id: number;
      customer_name: string;
      customer_phone: string | null;
      customer_company: string | null;
      employee_id: number | null;
      employee_name: string | null;
      invoice_date: string;
      delivery_date: string | null;
      status: string;
      subtotal: string;
      discount_type: string;
      discount_value: string;
      discount_amount: string;
      tax_rate: string;
      tax_amount: string;
      delivery_fee: string;
      total_amount: string;
      paid_amount: string;
      remaining_amount: string;
      items_count: string;
      created_at: string;
      currency: string;
      rate_snapshot: string | null;
      total_amount_egp: string | null;
    }>(
      `SELECT
         i.id, i.invoice_number, i.customer_id,
         c.full_name AS customer_name, c.phone AS customer_phone, c.company_name AS customer_company,
         i.employee_id, e.full_name AS employee_name,
         TO_CHAR(i.invoice_date, 'YYYY-MM-DD') AS invoice_date,
         TO_CHAR(i.delivery_date, 'YYYY-MM-DD') AS delivery_date,
         i.status,
         i.subtotal, i.discount_type, i.discount_value, i.discount_amount,
         i.tax_rate, i.tax_amount, i.delivery_fee,
         i.total_amount, i.paid_amount, i.remaining_amount,
         (SELECT COUNT(*) FROM sales_invoice_items si WHERE si.invoice_id = i.id) AS items_count,
         i.created_at,
         COALESCE(i.currency, 'EGP') AS currency,
         i.rate_snapshot,
         i.total_amount_egp
       FROM sales_invoices i
       JOIN customers c ON c.id = i.customer_id
       LEFT JOIN employees e ON e.id = i.employee_id
       WHERE ($1::int IS NULL OR i.employee_id = $1)
         AND ($2::text IS NULL OR i.status = $2)
         AND ($3::text IS NULL OR i.invoice_number ILIKE '%' || $3 || '%' OR c.full_name ILIKE '%' || $3 || '%' OR COALESCE(c.phone, '') ILIKE '%' || $3 || '%')
       ORDER BY i.id DESC`,
      [targetEmployeeId, status, q],
    );

    return res.rows.map((r) => ({
      id: r.id,
      invoiceNumber: r.invoice_number,
      customerId: r.customer_id,
      customerName: r.customer_name,
      customerPhone: r.customer_phone,
      customerCompany: r.customer_company,
      employeeId: r.employee_id,
      employeeName: r.employee_name,
      invoiceDate: r.invoice_date,
      deliveryDate: r.delivery_date,
      status: r.status,
      subtotal: Number(r.subtotal),
      discountType: r.discount_type as 'amount' | 'percent',
      discountValue: Number(r.discount_value),
      discountAmount: Number(r.discount_amount),
      taxRate: Number(r.tax_rate),
      taxAmount: Number(r.tax_amount),
      deliveryFee: Number(r.delivery_fee),
      totalAmount: Number(r.total_amount),
      paidAmount: Number(r.paid_amount),
      remainingAmount: Number(r.remaining_amount),
      itemsCount: Number(r.items_count),
      createdAt: r.created_at,
      currency: (r.currency || 'EGP') as 'EGP' | 'USD',
      rateSnapshot: r.rate_snapshot ? Number(r.rate_snapshot) : null,
      totalAmountEgp: r.total_amount_egp ? Number(r.total_amount_egp) : null,
    }));
  }

  async findOne(id: number, user: TokenPayload) {
    const isManager = user.roleKey === 'gm' || user.roleKey === 'sales_manager';

    const invRes = await this.db.query<{
      id: number;
      invoice_number: string;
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
      invoice_date: string;
      delivery_date: string | null;
      status: string;
      subtotal: string;
      discount_type: string;
      discount_value: string;
      discount_amount: string;
      tax_rate: string;
      tax_amount: string;
      delivery_fee: string;
      total_amount: string;
      paid_amount: string;
      remaining_amount: string;
      notes: string | null;
      warehouse_id: number | null;
      warehouse_name: string | null;
      deducted_from_stock: boolean;
      public_token: string | null;
      delivery_status: string | null;
      delivery_tracking_note: string | null;
      delivery_notes: string | null;
      delivery_attachments: unknown;
      delivered_at: string | null;
      delivery_updated_at: string | null;
      created_at: string;
      currency: string;
      rate_snapshot: string | null;
      total_amount_egp: string | null;
      exchange_rate_id: number | null;
    }>(
      `SELECT
         i.id, i.invoice_number, i.customer_id,
         c.full_name AS customer_name, c.phone AS customer_phone,
         c.address AS customer_address, c.company_name AS customer_company, c.gender AS customer_gender,
         i.employee_id, e.full_name AS employee_name,
         e.phone AS employee_phone, e.employee_code,
         TO_CHAR(i.invoice_date, 'YYYY-MM-DD') AS invoice_date,
         TO_CHAR(i.delivery_date, 'YYYY-MM-DD') AS delivery_date,
         i.status,
         i.subtotal, i.discount_type, i.discount_value, i.discount_amount,
         i.tax_rate, i.tax_amount, i.delivery_fee,
         i.total_amount, i.paid_amount, i.remaining_amount,
         i.notes, i.warehouse_id, w.name AS warehouse_name,
         i.deducted_from_stock,
         i.public_token, i.delivery_status, i.delivery_tracking_note, i.delivery_notes,
         i.delivery_attachments, i.delivered_at, i.delivery_updated_at,
         i.created_at,
         COALESCE(i.currency, 'EGP') AS currency,
         i.rate_snapshot,
         i.total_amount_egp,
         i.exchange_rate_id
       FROM sales_invoices i
       JOIN customers c ON c.id = i.customer_id
       LEFT JOIN employees e ON e.id = i.employee_id
       LEFT JOIN warehouses w ON w.id = i.warehouse_id
       WHERE i.id = $1`,
      [id],
    );

    const inv = invRes.rows[0];
    if (!inv) {
      throw new NotFoundException('الفاتورة غير موجودة');
    }
    if (!isManager && user.roleKey !== 'production' && inv.employee_id !== user.sub) {
      throw new ForbiddenException('غير مسموح لك بالاطلاع على هذه الفاتورة');
    }

    let publicToken = inv.public_token;
    if (!publicToken) {
      publicToken = randomBytes(24).toString('base64url');
      await this.db.query(
        'UPDATE sales_invoices SET public_token = $1 WHERE id = $2',
        [publicToken, inv.id],
      );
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
      product_name: string | null;
      variant_color: string | null;
      variant_leather_color: string | null;
      variant_length_cm: string | null;
      variant_width_cm: string | null;
      variant_height_cm: string | null;
      bundle_name: string | null;
      bundle_variant_title: string | null;
      catalog_image_url: string | null;
      is_custom_bundle: boolean;
      custom_components: CustomBundleComponentInput[] | null;
    }>(
      `SELECT
         si.id, si.item_type, si.product_id, si.variant_id,
         si.bundle_id, si.bundle_variant_id,
         si.item_title, si.item_sku, si.quantity, si.unit_price, si.line_total,
         si.is_custom_bundle, si.custom_components,
         p.name AS product_name,
         pv.color AS variant_color,
         pv.leather_color AS variant_leather_color,
         pv.length_cm AS variant_length_cm,
         pv.width_cm AS variant_width_cm,
         pv.height_cm AS variant_height_cm,
         pb.name AS bundle_name,
         pbv.title AS bundle_variant_title,
         COALESCE(pv.image_url, p.image_url, pbv.image_url, pb.image_url) AS catalog_image_url
       FROM sales_invoice_items si
       LEFT JOIN products p ON p.id = si.product_id
       LEFT JOIN product_variants pv ON pv.id = si.variant_id
       LEFT JOIN product_bundles pb ON pb.id = si.bundle_id
       LEFT JOIN product_bundle_variants pbv ON pbv.id = si.bundle_variant_id
       WHERE si.invoice_id = $1
       ORDER BY si.id ASC`,
      [id],
    );

    const bundleVariantIds = itemsRes.rows
      .map((it) => it.bundle_variant_id)
      .filter((id): id is number => Boolean(id));

    const componentsByVariant = new Map<
      number,
      {
        productName: string;
        variantSku: string | null;
        color: string | null;
        leatherColor: string | null;
        dimensions: string | null;
        quantity: number;
      }[]
    >();

    if (bundleVariantIds.length > 0) {
      const compRes = await this.db.query<{
        bundle_variant_id: number;
        product_name: string;
        variant_sku: string | null;
        color: string | null;
        leather_color: string | null;
        length_cm: string | null;
        width_cm: string | null;
        height_cm: string | null;
        quantity: number;
      }>(
        `SELECT
           bi.bundle_variant_id,
           p.name AS product_name,
           v.sku AS variant_sku,
           v.color,
           v.leather_color,
           v.length_cm,
           v.width_cm,
           v.height_cm,
           bi.quantity
         FROM product_bundle_items bi
         JOIN products p ON p.id = bi.product_id
         LEFT JOIN product_variants v ON v.id = bi.variant_id
         WHERE bi.bundle_variant_id = ANY($1::int[])
         ORDER BY bi.id ASC`,
        [bundleVariantIds],
      );

      for (const c of compRes.rows) {
        const list = componentsByVariant.get(c.bundle_variant_id) || [];
        const dims =
          c.length_cm || c.width_cm || c.height_cm
            ? `${c.length_cm ?? '-'}×${c.width_cm ?? '-'}×${c.height_cm ?? '-'} سم`
            : null;
        list.push({
          productName: c.product_name,
          variantSku: c.variant_sku,
          color: c.color,
          leatherColor: c.leather_color,
          dimensions: dims,
          quantity: c.quantity,
        });
        componentsByVariant.set(c.bundle_variant_id, list);
      }
    }

    return {
      invoice: {
        id: inv.id,
        invoiceNumber: inv.invoice_number,
        customerId: inv.customer_id,
        customerName: inv.customer_name,
        customerPhone: inv.customer_phone,
        customerAddress: inv.customer_address,
        customerCompany: inv.customer_company,
        customerGender:
          inv.customer_gender === 'male' || inv.customer_gender === 'female'
            ? inv.customer_gender
            : null,
        employeeId: inv.employee_id,
        employeeName: inv.employee_name,
        employeePhone: inv.employee_phone,
        employeeCode: inv.employee_code,
        invoiceDate: inv.invoice_date,
        deliveryDate: inv.delivery_date,
        status: inv.status,
        subtotal: Number(inv.subtotal),
        discountType: inv.discount_type as 'amount' | 'percent',
        discountValue: Number(inv.discount_value),
        discountAmount: Number(inv.discount_amount),
        taxRate: Number(inv.tax_rate),
        taxAmount: Number(inv.tax_amount),
        deliveryFee: Number(inv.delivery_fee),
        totalAmount: Number(inv.total_amount),
        paidAmount: Number(inv.paid_amount),
        remainingAmount: Number(inv.remaining_amount),
        notes: inv.notes,
        warehouseId: inv.warehouse_id,
        warehouseName: inv.warehouse_name,
        deductedFromStock: Boolean(inv.deducted_from_stock),
        publicToken,
        nextDueDate: (inv as Record<string, unknown>).next_due_date || null,
        returnedAmount: Number((inv as Record<string, unknown>).returned_amount || 0),
        deliveryStatus: inv.delivery_status || 'pending',
        deliveryTrackingNote: inv.delivery_tracking_note,
        deliveryNotes: inv.delivery_notes,
        deliveryAttachments: Array.isArray(inv.delivery_attachments)
          ? inv.delivery_attachments
          : [],
        deliveredAt: inv.delivered_at,
        deliveryUpdatedAt: inv.delivery_updated_at,
        createdAt: inv.created_at,
        currency: (inv.currency || 'EGP') as 'EGP' | 'USD',
        rateSnapshot: inv.rate_snapshot ? Number(inv.rate_snapshot) : null,
        totalAmountEgp: inv.total_amount_egp ? Number(inv.total_amount_egp) : null,
        exchangeRateId: inv.exchange_rate_id || null,
      },
      payments: (
        await this.db.query<{
          id: number;
          receipt_number: string;
          amount: string;
          payment_method: string;
          payment_date: string;
          next_due_date: string | null;
          reference_number: string | null;
          receipt_url: string | null;
          notes: string | null;
          created_by_name: string | null;
          created_at: Date;
        }>(
          `SELECT p.id, p.receipt_number, p.amount::text, p.payment_method,
                  p.payment_date::text, p.next_due_date::text,
                  p.reference_number, p.receipt_url, p.notes,
                  e.full_name AS created_by_name, p.created_at
           FROM invoice_payments p
           LEFT JOIN employees e ON e.id = p.created_by_id
           WHERE p.invoice_id = $1
           ORDER BY p.payment_date DESC, p.id DESC`,
          [id],
        )
      ).rows.map((p) => ({
        id: p.id,
        receiptNumber: p.receipt_number,
        amount: Number(p.amount),
        paymentMethod: p.payment_method,
        paymentDate: p.payment_date,
        nextDueDate: p.next_due_date,
        referenceNumber: p.reference_number,
        receiptUrl: p.receipt_url,
        notes: p.notes,
        createdByName: p.created_by_name,
        createdAt: p.created_at.toISOString(),
      })),
      returns: await (async () => {
        const retRes = await this.db.query<{
          id: number;
          return_number: string;
          return_type: string;
          warehouse_name: string | null;
          restocked: boolean;
          refund_amount: string;
          reason: string | null;
          return_date: string;
          created_by_name: string | null;
        }>(
          `SELECT r.id, r.return_number, r.return_type,
                  w.name AS warehouse_name, r.restocked,
                  r.refund_amount::text, r.reason, r.return_date::text,
                  e.full_name AS created_by_name
           FROM sales_returns r
           LEFT JOIN warehouses w ON w.id = r.warehouse_id
           LEFT JOIN employees e ON e.id = r.created_by_id
           WHERE r.invoice_id = $1
           ORDER BY r.id DESC`,
          [id],
        );
        return Promise.all(
          retRes.rows.map(async (r) => {
            const rItems = await this.db.query<{
              id: number;
              item_title: string;
              quantity: number;
              unit_price: string;
              line_total: string;
            }>(
              `SELECT id, item_title, quantity, unit_price::text, line_total::text
               FROM sales_return_items WHERE return_id = $1 ORDER BY id ASC`,
              [r.id],
            );
            return {
              id: r.id,
              returnNumber: r.return_number,
              returnType: r.return_type,
              warehouseName: r.warehouse_name,
              restocked: r.restocked,
              refundAmount: Number(r.refund_amount),
              reason: r.reason,
              returnDate: r.return_date,
              createdByName: r.created_by_name,
              items: rItems.rows.map((ri) => ({
                id: ri.id,
                itemTitle: ri.item_title,
                quantity: ri.quantity,
                unitPrice: Number(ri.unit_price),
                lineTotal: Number(ri.line_total),
              })),
            };
          }),
        );
      })(),
      deliveryLogs: (
        await this.db.query<{
          id: number;
          status: string;
          note: string | null;
          attachments: unknown;
          actor_name: string | null;
          created_at: Date;
        }>(
          `SELECT id, status, note, attachments, actor_name, created_at
           FROM invoice_delivery_logs
           WHERE invoice_id = $1
           ORDER BY created_at DESC, id DESC`,
          [id],
        )
      ).rows.map((l) => ({
        id: l.id,
        status: l.status,
        note: l.note,
        attachments: Array.isArray(l.attachments) ? l.attachments : [],
        actorName: l.actor_name,
        createdAt: l.created_at.toISOString(),
      })),
      items: itemsRes.rows.map((it) => {
        const dims =
          it.variant_length_cm || it.variant_width_cm || it.variant_height_cm
            ? `${it.variant_length_cm ?? '-'}×${it.variant_width_cm ?? '-'}×${it.variant_height_cm ?? '-'} سم`
            : null;
        const components =
          it.is_custom_bundle && Array.isArray(it.custom_components)
            ? it.custom_components
            : it.bundle_variant_id
              ? componentsByVariant.get(it.bundle_variant_id) || []
              : [];
        return {
          id: it.id,
          itemType: it.item_type,
          productId: it.product_id,
          variantId: it.variant_id,
          bundleId: it.bundle_id,
          bundleVariantId: it.bundle_variant_id,
          itemTitle: it.item_title,
          productName: it.product_name,
          catalogImageUrl: it.catalog_image_url || null,
          bundleName: it.bundle_name,
          bundleVariantTitle: it.bundle_variant_title,
          variantColor: it.variant_color,
          variantLeatherColor: it.variant_leather_color,
          variantDimensions: dims,
          itemSku: it.item_sku,
          quantity: it.quantity,
          unitPrice: Number(it.unit_price),
          lineTotal: Number(it.line_total),
          isCustomBundle: Boolean(it.is_custom_bundle),
          components,
        };
      }),
    };
  }

  private async insertInvoiceItems(
    invoiceId: number,
    items: ReturnType<InvoicesService['computeTotals']>['normalizedItems'],
  ) {
    for (const item of items) {
      const isCustom = Boolean(item.isCustomBundle);
      const sku =
        isCustom && (!item.itemSku || !item.itemSku.startsWith('CUSTOM-'))
          ? `CUSTOM-${item.itemSku || 'SET'}`
          : item.itemSku || null;

      await this.db.query(
        `INSERT INTO sales_invoice_items (
           invoice_id, item_type, product_id, variant_id, bundle_id, bundle_variant_id,
           item_title, item_sku, quantity, unit_price, line_total,
           is_custom_bundle, custom_components
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13::jsonb)`,
        [
          invoiceId,
          item.itemType,
          item.productId || null,
          item.variantId || null,
          item.bundleId || null,
          item.bundleVariantId || null,
          item.itemTitle,
          sku,
          item.quantity,
          item.unitPrice,
          item.lineTotal,
          isCustom,
          isCustom && item.customComponents
            ? JSON.stringify(item.customComponents)
            : null,
        ],
      );
    }
  }

  private async deductStockForInvoice(
    invoiceId: number,
    invoiceNumber: string,
    warehouseId: number,
    items: ReturnType<InvoicesService['computeTotals']>['normalizedItems'],
    user: TokenPayload,
  ) {
    const note = `صرف فاتورة مبيعات ${invoiceNumber}`;
    for (const item of items) {
      if (item.itemType === 'product' && item.productId) {
        await this.inventoryService.adjustStock(
          {
            warehouseId,
            productId: item.productId,
            variantId: item.variantId || null,
            movementType: 'decrease',
            quantity: item.quantity,
            notes: note,
          },
          user,
        );
      } else if (item.itemType === 'bundle') {
        if (item.isCustomBundle && Array.isArray(item.customComponents)) {
          for (const comp of item.customComponents) {
            if (!comp.productId) continue;
            await this.inventoryService.adjustStock(
              {
                warehouseId,
                productId: comp.productId,
                variantId: comp.variantId || null,
                movementType: 'decrease',
                quantity: Number(comp.quantity || 1) * item.quantity,
                notes: `${note} (طقم مخصص)`,
              },
              user,
            );
          }
        } else if (item.bundleVariantId) {
          const compRes = await this.db.query<{
            product_id: number;
            variant_id: number | null;
            quantity: number;
          }>(
            `SELECT product_id, variant_id, quantity
             FROM product_bundle_items
             WHERE bundle_variant_id = $1`,
            [item.bundleVariantId],
          );
          for (const comp of compRes.rows) {
            await this.inventoryService.adjustStock(
              {
                warehouseId,
                productId: comp.product_id,
                variantId: comp.variant_id,
                movementType: 'decrease',
                quantity: Number(comp.quantity || 1) * item.quantity,
                notes: note,
              },
              user,
            );
          }
        }
      }
    }

    await this.db.query(
      'UPDATE sales_invoices SET deducted_from_stock = TRUE WHERE id = $1',
      [invoiceId],
    );
  }

  async create(dto: UpsertInvoiceDto, user: TokenPayload) {
    const customerId = Number(dto.customerId);
    if (!customerId) {
      throw new BadRequestException('يرجى اختيار العميل');
    }

    const custCheck = await this.db.query(
      'SELECT id FROM customers WHERE id = $1',
      [customerId],
    );
    if (custCheck.rowCount === 0) {
      throw new NotFoundException('العميل غير موجود');
    }

    const isManager = user.roleKey === 'gm' || user.roleKey === 'sales_manager';
    const employeeId =
      isManager && dto.employeeId ? Number(dto.employeeId) : user.sub;

    const calc = this.computeTotals(dto);
    const year = new Date().getFullYear();
    const seqRes = await this.db.query<{ next_num: string }>(
      `SELECT COALESCE(MAX(id), 0) + 1 AS next_num FROM sales_invoices`,
    );
    const nextNum = String(seqRes.rows[0]?.next_num || '1').padStart(4, '0');
    const invoiceNumber = `INV-${year}-${nextNum}`;

    const invoiceDate =
      dto.invoiceDate && dto.invoiceDate.trim()
        ? dto.invoiceDate.trim()
        : new Date().toISOString().slice(0, 10);

    const warehouseId = dto.warehouseId ? Number(dto.warehouseId) : null;
    const status = dto.status || 'confirmed';
    const publicToken = randomBytes(24).toString('base64url');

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

    const deliveryStatus = dto.deliveryStatus?.trim() || 'pending';
    const deliveryNotes = dto.deliveryNotes?.trim() || null;
    const deliveryAttachments = Array.isArray(dto.deliveryAttachments)
      ? dto.deliveryAttachments
          .filter((a) => a && typeof a.url === 'string' && a.url.trim())
          .map((a) => ({
            url: a.url.trim(),
            publicId: a.publicId?.trim() || null,
            caption: a.caption?.trim() || null,
            uploadedAt: new Date().toISOString(),
            uploadedBy: user.username,
          }))
      : [];

    const insRes = await this.db.query<{ id: number }>(
      `INSERT INTO sales_invoices (
         invoice_number, customer_id, employee_id, warehouse_id, public_token,
         invoice_date, delivery_date,
         status, subtotal, discount_type, discount_value, discount_amount,
         tax_rate, tax_amount, delivery_fee, total_amount, paid_amount,
         remaining_amount, notes,
         currency, exchange_rate_id, rate_snapshot, total_amount_egp,
         delivery_status, delivery_notes, delivery_attachments
       )
       VALUES ($1, $2, $3, $4, $5, $6::date, $7::date, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23, $24, $25, $26::jsonb)
       RETURNING id`,
      [
        invoiceNumber,
        customerId,
        employeeId,
        warehouseId,
        publicToken,
        invoiceDate,
        dto.deliveryDate?.trim() || null,
        status,
        calc.subtotal,
        calc.discountType,
        calc.discountValue,
        calc.discountAmount,
        calc.taxRate,
        calc.taxAmount,
        calc.deliveryFee,
        calc.totalAmount,
        calc.paidAmount,
        calc.remainingAmount,
        dto.notes?.trim() || null,
        currency,
        exchangeRateId,
        rateSnapshot,
        totalAmountEgp,
        deliveryStatus,
        deliveryNotes,
        JSON.stringify(deliveryAttachments),
      ],
    );

    const invoiceId = insRes.rows[0].id;
    if (deliveryNotes || deliveryAttachments.length > 0 || deliveryStatus !== 'pending') {
      await this.db.query(
        `INSERT INTO invoice_delivery_logs (invoice_id, status, note, attachments, actor_id, actor_name)
         VALUES ($1, $2, $3, $4::jsonb, $5, $6)`,
        [
          invoiceId,
          deliveryStatus,
          deliveryNotes || 'إنشاء الفاتورة وتجهيز بيانات التسليم',
          JSON.stringify(deliveryAttachments),
          user.sub,
          user.username,
        ],
      );
    }
    await this.insertInvoiceItems(invoiceId, calc.normalizedItems);

    if (
      warehouseId &&
      dto.deductStock &&
      status !== 'draft' &&
      status !== 'cancelled'
    ) {
      await this.deductStockForInvoice(
        invoiceId,
        invoiceNumber,
        warehouseId,
        calc.normalizedItems,
        user,
      );
    }

    const createdInvoice = await this.findOne(invoiceId, user);
    await this.notifications.safeDispatch({
      recipientIds: [employeeId],
      roleKeys: ['gm', 'sales_manager'],
      excludeActorId: user.sub,
      actorId: user.sub,
      actorName: user.username,
      type: 'invoice_created',
      category: 'invoices',
      priority: 'normal',
      title: `فاتورة مبيعات جديدة ${invoiceNumber}`,
      message: `تم إصدار الفاتورة ${invoiceNumber} للعميل ${createdInvoice.invoice.customerName} بقيمة ${calc.totalAmount.toLocaleString('en-US')} ${currency === 'USD' ? '$' : 'ج.م'}`,
      actionUrl: `/crm/invoices/${invoiceId}`,
      entityType: 'invoice',
      entityId: invoiceId,
    });
    return createdInvoice;
  }

  async update(id: number, dto: UpsertInvoiceDto, user: TokenPayload) {
    const existing = await this.findOne(id, user);
    const isManager = user.roleKey === 'gm' || user.roleKey === 'sales_manager';

    const customerId = Number(dto.customerId || existing.invoice.customerId);
    const employeeId =
      isManager && dto.employeeId
        ? Number(dto.employeeId)
        : existing.invoice.employeeId;
    const warehouseId =
      dto.warehouseId !== undefined
        ? dto.warehouseId
          ? Number(dto.warehouseId)
          : null
        : existing.invoice.warehouseId;

    const calc = this.computeTotals(dto);
    const invoiceDate =
      dto.invoiceDate && dto.invoiceDate.trim()
        ? dto.invoiceDate.trim()
        : existing.invoice.invoiceDate;
    const status = dto.status || existing.invoice.status;
    const totalAmountEgp =
      existing.invoice.currency === 'USD' && existing.invoice.rateSnapshot
        ? Number((calc.totalAmount * existing.invoice.rateSnapshot).toFixed(2))
        : existing.invoice.totalAmountEgp;

    await this.db.query(
      `UPDATE sales_invoices
       SET customer_id = $1,
           employee_id = $2,
           warehouse_id = $3,
           invoice_date = $4::date,
           delivery_date = $5::date,
           status = $6,
           subtotal = $7,
           discount_type = $8,
           discount_value = $9,
           discount_amount = $10,
           tax_rate = $11,
           tax_amount = $12,
           delivery_fee = $13,
           total_amount = $14,
           paid_amount = $15,
           remaining_amount = $16,
           notes = $17,
           total_amount_egp = $18,
           updated_at = NOW()
       WHERE id = $19`,
      [
        customerId,
        employeeId,
        warehouseId,
        invoiceDate,
        dto.deliveryDate?.trim() || null,
        status,
        calc.subtotal,
        calc.discountType,
        calc.discountValue,
        calc.discountAmount,
        calc.taxRate,
        calc.taxAmount,
        calc.deliveryFee,
        calc.totalAmount,
        calc.paidAmount,
        calc.remainingAmount,
        dto.notes?.trim() || null,
        totalAmountEgp,
        id,
      ],
    );

    await this.db.query('DELETE FROM sales_invoice_items WHERE invoice_id = $1', [
      id,
    ]);
    await this.insertInvoiceItems(id, calc.normalizedItems);

    if (
      warehouseId &&
      dto.deductStock &&
      !existing.invoice.deductedFromStock &&
      status !== 'draft' &&
      status !== 'cancelled'
    ) {
      await this.deductStockForInvoice(
        id,
        existing.invoice.invoiceNumber,
        warehouseId,
        calc.normalizedItems,
        user,
      );
    }

    const updatedInvoice = await this.findOne(id, user);
    await this.audit.log({
      actor: user,
      category: 'invoices',
      action: 'update',
      entityType: 'invoice',
      entityId: id,
      entityLabel: updatedInvoice.invoice.invoiceNumber,
      summary: `تعديل الفاتورة ${updatedInvoice.invoice.invoiceNumber} (${updatedInvoice.invoice.customerName})`,
      beforeData: {
        status: existing.invoice.status,
        totalAmount: existing.invoice.totalAmount,
        discountAmount: existing.invoice.discountAmount,
        paidAmount: existing.invoice.paidAmount,
        itemsCount: existing.items.length,
      },
      afterData: {
        status: updatedInvoice.invoice.status,
        totalAmount: updatedInvoice.invoice.totalAmount,
        discountAmount: updatedInvoice.invoice.discountAmount,
        paidAmount: updatedInvoice.invoice.paidAmount,
        itemsCount: updatedInvoice.items.length,
      },
    });
    await this.notifications.safeDispatch({
      recipientIds: updatedInvoice.invoice.employeeId
        ? [updatedInvoice.invoice.employeeId]
        : [],
      roleKeys: ['gm', 'sales_manager'],
      excludeActorId: user.sub,
      actorId: user.sub,
      actorName: user.username,
      type: 'invoice_updated',
      category: 'invoices',
      priority: 'normal',
      title: `تحديث الفاتورة ${updatedInvoice.invoice.invoiceNumber}`,
      message: `تم تعديل الفاتورة ${updatedInvoice.invoice.invoiceNumber} للعميل ${updatedInvoice.invoice.customerName}`,
      actionUrl: `/crm/invoices/${id}`,
      entityType: 'invoice',
      entityId: id,
    });
    return updatedInvoice;
  }

  async listDeliveries(
    user: TokenPayload,
    filters?: { deliveryStatus?: string; q?: string },
  ) {
    const canViewAll =
      user.roleKey === 'gm' ||
      user.roleKey === 'sales_manager' ||
      user.roleKey === 'production';
    const targetEmployeeId = canViewAll ? null : user.sub;
    const statusFilter = filters?.deliveryStatus?.trim() || null;
    const q = filters?.q?.trim() || null;

    const res = await this.db.query<{
      id: number;
      invoice_number: string;
      customer_id: number;
      customer_name: string;
      customer_phone: string | null;
      customer_address: string | null;
      employee_name: string | null;
      warehouse_name: string | null;
      invoice_date: string;
      delivery_date: string | null;
      status: string;
      delivery_status: string | null;
      delivery_tracking_note: string | null;
      delivery_notes: string | null;
      delivery_attachments: unknown;
      delivered_at: string | null;
      delivery_updated_at: string | null;
      total_amount: string;
      remaining_amount: string;
      currency: string | null;
      items_count: string;
      catalog_images: unknown;
    }>(
      `SELECT
         i.id, i.invoice_number, i.customer_id,
         c.full_name AS customer_name, c.phone AS customer_phone, c.address AS customer_address,
         e.full_name AS employee_name, w.name AS warehouse_name,
         TO_CHAR(i.invoice_date, 'YYYY-MM-DD') AS invoice_date,
         TO_CHAR(i.delivery_date, 'YYYY-MM-DD') AS delivery_date,
         i.status,
         COALESCE(i.delivery_status, 'pending') AS delivery_status,
         i.delivery_tracking_note,
         i.delivery_notes,
         i.delivery_attachments,
         i.delivered_at,
         i.delivery_updated_at,
         i.total_amount::text,
         i.remaining_amount::text,
         COALESCE(i.currency, 'EGP') AS currency,
         (SELECT COUNT(*) FROM sales_invoice_items si WHERE si.invoice_id = i.id) AS items_count,
         COALESCE((
           SELECT JSON_AGG(JSON_BUILD_OBJECT(
             'title', si.item_title,
             'imageUrl', COALESCE(pv.image_url, p.image_url, pbv.image_url, pb.image_url)
           ))
           FROM sales_invoice_items si
           LEFT JOIN products p ON p.id = si.product_id
           LEFT JOIN product_variants pv ON pv.id = si.variant_id
           LEFT JOIN product_bundles pb ON pb.id = si.bundle_id
           LEFT JOIN product_bundle_variants pbv ON pbv.id = si.bundle_variant_id
           WHERE si.invoice_id = i.id
             AND COALESCE(pv.image_url, p.image_url, pbv.image_url, pb.image_url) IS NOT NULL
         ), '[]'::json) AS catalog_images
       FROM sales_invoices i
       JOIN customers c ON c.id = i.customer_id
       LEFT JOIN employees e ON e.id = i.employee_id
       LEFT JOIN warehouses w ON w.id = i.warehouse_id
       WHERE i.status <> 'cancelled'
         AND ($1::int IS NULL OR i.employee_id = $1)
         AND ($2::text IS NULL OR COALESCE(i.delivery_status, 'pending') = $2)
         AND ($3::text IS NULL OR i.invoice_number ILIKE '%' || $3 || '%' OR c.full_name ILIKE '%' || $3 || '%' OR COALESCE(c.phone, '') ILIKE '%' || $3 || '%')
       ORDER BY
         CASE COALESCE(i.delivery_status, 'pending')
           WHEN 'out_for_delivery' THEN 1
           WHEN 'ready' THEN 2
           WHEN 'preparing' THEN 3
           WHEN 'pending' THEN 4
           WHEN 'postponed' THEN 5
           WHEN 'partial' THEN 6
           WHEN 'delivered' THEN 7
           ELSE 8
         END,
         i.id DESC`,
      [targetEmployeeId, statusFilter, q],
    );

    const rows = res.rows.map((r) => {
      const attachments = Array.isArray(r.delivery_attachments)
        ? r.delivery_attachments
        : [];
      return {
        id: r.id,
        invoiceNumber: r.invoice_number,
        customerId: r.customer_id,
        customerName: r.customer_name,
        customerPhone: r.customer_phone,
        customerAddress: r.customer_address,
        employeeName: r.employee_name,
        warehouseName: r.warehouse_name,
        invoiceDate: r.invoice_date,
        deliveryDate: r.delivery_date,
        status: r.status,
        deliveryStatus: r.delivery_status || 'pending',
        deliveryTrackingNote: r.delivery_tracking_note,
        deliveryNotes: r.delivery_notes,
        deliveryAttachments: attachments,
        attachmentsCount: attachments.length,
        catalogImages: Array.isArray(r.catalog_images) ? r.catalog_images : [],
        deliveredAt: r.delivered_at,
        deliveryUpdatedAt: r.delivery_updated_at,
        totalAmount: Number(r.total_amount || 0),
        remainingAmount: Number(r.remaining_amount || 0),
        currency: (r.currency || 'EGP') as 'EGP' | 'USD',
        itemsCount: Number(r.items_count || 0),
      };
    });

    const summary = {
      total: rows.length,
      pending: rows.filter((r) => r.deliveryStatus === 'pending').length,
      preparing: rows.filter((r) => r.deliveryStatus === 'preparing').length,
      ready: rows.filter((r) => r.deliveryStatus === 'ready').length,
      shipped: rows.filter((r) => r.deliveryStatus === 'shipped').length,
      out_for_delivery: rows.filter((r) => r.deliveryStatus === 'out_for_delivery').length,
      delivered: rows.filter((r) => r.deliveryStatus === 'delivered').length,
      partial: rows.filter((r) => r.deliveryStatus === 'partial').length,
      postponed: rows.filter((r) => r.deliveryStatus === 'postponed').length,
    };

    return { summary, items: rows };
  }

  async updateDeliveryStatus(
    id: number,
    dto: {
      deliveryStatus: string;
      deliveryTrackingNote?: string;
      deliveryNotes?: string;
      deliveryDate?: string | null;
      newAttachments?: { url: string; publicId?: string | null; caption?: string | null }[];
      removeAttachmentUrl?: string | null;
    },
    user: TokenPayload,
  ) {
    const existing = await this.findOne(id, user);
    const allowed = [
      'pending',
      'preparing',
      'ready',
      'shipped',
      'out_for_delivery',
      'delivered',
      'partial',
      'postponed',
      'cancelled',
    ];
    if (!allowed.includes(dto.deliveryStatus)) {
      throw new BadRequestException('حالة التوصيل غير صالحة');
    }

    const nextInvoiceStatus =
      dto.deliveryStatus === 'delivered' &&
      existing.invoice.status !== 'cancelled'
        ? 'delivered'
        : existing.invoice.status;

    const currentAttachments = Array.isArray(existing.invoice.deliveryAttachments)
      ? [...existing.invoice.deliveryAttachments]
      : [];

    const filteredAttachments = dto.removeAttachmentUrl
      ? currentAttachments.filter((a: any) => a?.url !== dto.removeAttachmentUrl)
      : currentAttachments;

    const addedAttachments = Array.isArray(dto.newAttachments)
      ? dto.newAttachments
          .filter((a) => a && typeof a.url === 'string' && a.url.trim())
          .map((a) => ({
            url: a.url.trim(),
            publicId: a.publicId?.trim() || null,
            caption: a.caption?.trim() || null,
            uploadedAt: new Date().toISOString(),
            uploadedBy: user.username,
          }))
      : [];

    const mergedAttachments = [...filteredAttachments, ...addedAttachments];
    const nextDeliveryNotes =
      dto.deliveryNotes !== undefined
        ? dto.deliveryNotes?.trim() || null
        : existing.invoice.deliveryNotes ?? null;

    await this.db.query(
      `UPDATE sales_invoices
       SET delivery_status = $1,
           delivery_tracking_note = $2,
           delivery_notes = $3,
           delivery_attachments = $4::jsonb,
           delivery_date = COALESCE($5::date, delivery_date),
           delivered_at = CASE WHEN $1 = 'delivered' THEN COALESCE(delivered_at, NOW()) ELSE delivered_at END,
           delivery_updated_by = $6,
           delivery_updated_at = NOW(),
           status = $7,
           updated_at = NOW()
       WHERE id = $8`,
      [
        dto.deliveryStatus,
        dto.deliveryTrackingNote?.trim() || null,
        nextDeliveryNotes,
        JSON.stringify(mergedAttachments),
        dto.deliveryDate?.trim() || null,
        user.sub,
        nextInvoiceStatus,
        id,
      ],
    );

    await this.db.query(
      `INSERT INTO invoice_delivery_logs (invoice_id, status, note, attachments, actor_id, actor_name)
       VALUES ($1, $2, $3, $4::jsonb, $5, $6)`,
      [
        id,
        dto.deliveryStatus,
        dto.deliveryTrackingNote?.trim() || dto.deliveryNotes?.trim() || null,
        JSON.stringify(addedAttachments),
        user.sub,
        user.username,
      ],
    );

    const updatedInvoice = await this.findOne(id, user);
    const statusLabels: Record<string, string> = {
      pending: 'قيد الانتظار',
      preparing: 'جاري التجهيز',
      ready: 'جاهز للتسليم',
      shipped: 'تم الشحن',
      out_for_delivery: 'خرج للتوصيل',
      delivered: 'تم التسليم',
      partial: 'تسليم جزئي',
      postponed: 'مؤجل',
      cancelled: 'ملغي التوصيل',
    };
    await this.notifications.safeDispatch({
      recipientIds: updatedInvoice.invoice.employeeId
        ? [updatedInvoice.invoice.employeeId]
        : [],
      roleKeys: ['gm', 'sales_manager', 'production'],
      excludeActorId: user.sub,
      actorId: user.sub,
      actorName: user.username,
      type: 'delivery_updated',
      category: 'delivery',
      priority: dto.deliveryStatus === 'cancelled' ? 'high' : 'normal',
      title: `تحديث توصيل الفاتورة ${updatedInvoice.invoice.invoiceNumber}`,
      message: `أصبحت حالة التوصيل: ${statusLabels[dto.deliveryStatus] || dto.deliveryStatus}${dto.deliveryTrackingNote ? ` — ${dto.deliveryTrackingNote}` : ''}`,
      actionUrl: `/crm/invoices/${id}`,
      entityType: 'invoice',
      entityId: id,
    });
    return updatedInvoice;
  }

  async findByPublicToken(token: string) {
    const clean = token?.trim();
    if (!clean || clean.length < 16) {
      throw new NotFoundException('رابط الفاتورة غير صالح أو غير موجود');
    }

    const res = await this.db.query<{ id: number }>(
      'SELECT id FROM sales_invoices WHERE public_token = $1 LIMIT 1',
      [clean],
    );
    const row = res.rows[0];
    if (!row) {
      throw new NotFoundException('الفاتورة غير موجودة أو انتهت صلاحية الرابط');
    }

    const [full, fbRes] = await Promise.all([
      this.findOne(row.id, {
        sub: 0,
        username: 'public',
        roleKey: 'gm',
        exp: 0,
      }),
      this.db.query<{
        employee_rating: number;
        product_rating: number;
        delivery_rating: number;
        comment: string | null;
        created_at: string;
      }>(
        `SELECT employee_rating, product_rating, delivery_rating, comment, created_at
         FROM customer_feedbacks WHERE invoice_id = $1 LIMIT 1`,
        [row.id],
      ),
    ]);

    const fb = fbRes.rows[0];
    const { invoice, items, deliveryLogs } = full;
    return {
      invoice: {
        invoiceNumber: invoice.invoiceNumber,
        invoiceDate: invoice.invoiceDate,
        deliveryDate: invoice.deliveryDate,
        status: invoice.status,
        deliveryStatus: invoice.deliveryStatus,
        deliveryTrackingNote: invoice.deliveryTrackingNote,
        deliveryUpdatedAt: invoice.deliveryUpdatedAt,
        customerName: invoice.customerName,
        customerPhone: invoice.customerPhone,
        customerAddress: invoice.customerAddress,
        customerCompany: invoice.customerCompany,
        employeeName: invoice.employeeName,
        subtotal: invoice.subtotal,
        discountType: invoice.discountType,
        discountValue: invoice.discountValue,
        discountAmount: invoice.discountAmount,
        taxRate: invoice.taxRate,
        taxAmount: invoice.taxAmount,
        deliveryFee: invoice.deliveryFee,
        totalAmount: invoice.totalAmount,
        paidAmount: invoice.paidAmount,
        remainingAmount: invoice.remainingAmount,
        notes: invoice.notes,
        currency: invoice.currency,
        rateSnapshot: invoice.rateSnapshot,
        totalAmountEgp: invoice.totalAmountEgp,
      },
      items: items.map((it) => ({
        id: it.id,
        itemType: it.itemType,
        itemTitle: it.itemTitle,
        productName: it.productName,
        bundleName: it.bundleName,
        bundleVariantTitle: it.bundleVariantTitle,
        variantColor: it.variantColor,
        variantLeatherColor: it.variantLeatherColor,
        variantDimensions: it.variantDimensions,
        itemSku: it.itemSku,
        quantity: it.quantity,
        unitPrice: it.unitPrice,
        lineTotal: it.lineTotal,
        isCustomBundle: it.isCustomBundle,
        components: it.components,
      })),
      deliveryLogs: (deliveryLogs || []).map((l) => ({
        id: l.id,
        status: l.status,
        note: l.note,
        createdAt: l.createdAt,
      })),
      feedback: fb
        ? {
            employeeRating: fb.employee_rating,
            productRating: fb.product_rating,
            deliveryRating: fb.delivery_rating,
            comment: fb.comment,
            createdAt: fb.created_at,
          }
        : null,
    };
  }

  async submitPublicFeedback(
    token: string,
    dto: {
      employeeRating: number;
      productRating: number;
      deliveryRating: number;
      comment?: string;
    },
  ) {
    const clean = token?.trim();
    if (!clean || clean.length < 16) {
      throw new NotFoundException('رابط الفاتورة غير صالح');
    }
    const invRes = await this.db.query<{
      id: number;
      employee_id: number | null;
      customer_id: number;
    }>(
      'SELECT id, employee_id, customer_id FROM sales_invoices WHERE public_token = $1 LIMIT 1',
      [clean],
    );
    const inv = invRes.rows[0];
    if (!inv) {
      throw new NotFoundException('الفاتورة غير موجودة');
    }

    const empR = Math.min(5, Math.max(1, Math.round(Number(dto.employeeRating || 0))));
    const prodR = Math.min(5, Math.max(1, Math.round(Number(dto.productRating || 0))));
    const delivR = Math.min(5, Math.max(1, Math.round(Number(dto.deliveryRating || 0))));
    if (!empR || !prodR || !delivR) {
      throw new BadRequestException('يرجى تحديد التقييم من 1 إلى 5 نجوم');
    }

    await this.db.query(
      `INSERT INTO customer_feedbacks (
         invoice_id, employee_id, customer_id,
         employee_rating, product_rating, delivery_rating, comment
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (invoice_id) DO UPDATE SET
         employee_rating = EXCLUDED.employee_rating,
         product_rating = EXCLUDED.product_rating,
         delivery_rating = EXCLUDED.delivery_rating,
         comment = EXCLUDED.comment,
         created_at = NOW()`,
      [inv.id, inv.employee_id, inv.customer_id, empR, prodR, delivR, dto.comment?.trim() || null],
    );

    const avg = Number(((empR + prodR + delivR) / 3).toFixed(1));
    await this.notifications.safeDispatch({
      recipientIds: inv.employee_id ? [inv.employee_id] : [],
      roleKeys: ['gm', 'sales_manager'],
      type: 'customer_feedback',
      category: 'feedback',
      priority: avg <= 2 ? 'urgent' : avg >= 4.5 ? 'normal' : 'high',
      title: `تقييم عميل جديد (${avg}/5 ★)`,
      message: `قيّم العميل الموظف (${empR}★) والمنتج (${prodR}★) والتوصيل (${delivR}★)${dto.comment ? `: "${dto.comment.trim()}"` : ''}`,
      actionUrl: `/crm/feedbacks`,
      entityType: 'feedback',
      entityId: inv.id,
    });

    return {
      employeeRating: empR,
      productRating: prodR,
      deliveryRating: delivR,
      comment: dto.comment?.trim() || null,
    };
  }

  async getAllFeedbacks() {
    const res = await this.db.query<{
      id: number;
      invoice_id: number;
      invoice_number: string;
      customer_id: number | null;
      customer_name: string | null;
      employee_id: number | null;
      employee_name: string | null;
      employee_rating: number;
      product_rating: number;
      delivery_rating: number;
      comment: string | null;
      created_at: string;
    }>(`
      SELECT
        cf.id, cf.invoice_id, si.invoice_number,
        cf.customer_id, c.full_name AS customer_name,
        cf.employee_id, e.full_name AS employee_name,
        cf.employee_rating, cf.product_rating, cf.delivery_rating,
        cf.comment, cf.created_at
      FROM customer_feedbacks cf
      JOIN sales_invoices si ON si.id = cf.invoice_id
      LEFT JOIN customers c ON c.id = cf.customer_id
      LEFT JOIN employees e ON e.id = cf.employee_id
      ORDER BY cf.created_at DESC
    `);

    return res.rows.map((r) => ({
      id: r.id,
      invoiceId: r.invoice_id,
      invoiceNumber: r.invoice_number,
      customerId: r.customer_id,
      customerName: r.customer_name || 'عميل',
      employeeId: r.employee_id,
      employeeName: r.employee_name || '—',
      employeeRating: r.employee_rating,
      productRating: r.product_rating,
      deliveryRating: r.delivery_rating,
      avgRating: Number(
        ((r.employee_rating + r.product_rating + r.delivery_rating) / 3).toFixed(1),
      ),
      comment: r.comment,
      createdAt: r.created_at,
    }));
  }

  async delete(id: number, user: TokenPayload) {
    const existing = await this.findOne(id, user);
    await this.db.query('DELETE FROM sales_invoices WHERE id = $1', [id]);
    await this.audit.log({
      actor: user,
      category: 'invoices',
      action: 'delete',
      entityType: 'invoice',
      entityId: id,
      entityLabel: existing.invoice.invoiceNumber,
      summary: `حذف الفاتورة ${existing.invoice.invoiceNumber} (${existing.invoice.customerName})`,
      beforeData: {
        invoiceNumber: existing.invoice.invoiceNumber,
        customerName: existing.invoice.customerName,
        totalAmount: existing.invoice.totalAmount,
        status: existing.invoice.status,
      },
      afterData: null,
    });
    return { deleted: true, id };
  }

  async addPayment(
    invoiceId: number,
    dto: {
      amount: number;
      paymentMethod: string;
      paymentDate?: string;
      nextDueDate?: string | null;
      referenceNumber?: string;
      receiptUrl?: string | null;
      receiptPublicId?: string | null;
      notes?: string;
    },
    user: TokenPayload,
  ) {
    const existing = await this.findOne(invoiceId, user);
    const amount = Number(dto.amount || 0);
    if (amount <= 0) {
      throw new BadRequestException('مبلغ الدفعة يجب أن يكون أكبر من صفر');
    }

    const allowedMethods = ['cash', 'bank_transfer', 'instapay', 'cheque'];
    const method = allowedMethods.includes(dto.paymentMethod)
      ? dto.paymentMethod
      : 'cash';

    const year = new Date().getFullYear();
    const seqRes = await this.db.query<{ next_num: string }>(
      `SELECT COALESCE(MAX(id), 0) + 1 AS next_num FROM invoice_payments`,
    );
    const receiptNumber = `RCP-${year}-${String(Number(seqRes.rows[0].next_num)).padStart(4, '0')}`;

    await this.db.query(
      `INSERT INTO invoice_payments (
         receipt_number, invoice_id, amount, payment_method, payment_date,
         next_due_date, reference_number, receipt_url, receipt_public_id, notes, created_by_id
       )
       VALUES ($1, $2, $3, $4, COALESCE($5::date, CURRENT_DATE), $6::date, $7, $8, $9, $10, $11)`,
      [
        receiptNumber,
        invoiceId,
        amount,
        method,
        dto.paymentDate?.trim() || null,
        dto.nextDueDate?.trim() || null,
        dto.referenceNumber?.trim() || null,
        dto.receiptUrl?.trim() || null,
        dto.receiptPublicId?.trim() || null,
        dto.notes?.trim() || null,
        user.sub,
      ],
    );

    const newPaid = Number((existing.invoice.paidAmount + amount).toFixed(2));
    const netTotal = Math.max(
      0,
      existing.invoice.totalAmount - existing.invoice.returnedAmount,
    );
    const newRemaining = Number(Math.max(0, netTotal - newPaid).toFixed(2));
    const nextStatus =
      existing.invoice.status === 'cancelled' || existing.invoice.status === 'delivered'
        ? existing.invoice.status
        : newRemaining <= 0
          ? 'paid'
          : 'partially_paid';

    await this.db.query(
      `UPDATE sales_invoices
       SET paid_amount = $1,
           remaining_amount = $2,
           status = $3,
           next_due_date = CASE WHEN $2 <= 0 THEN NULL ELSE COALESCE($4::date, next_due_date) END,
           updated_at = NOW()
       WHERE id = $5`,
      [newPaid, newRemaining, nextStatus, dto.nextDueDate?.trim() || null, invoiceId],
    );

    const curLabel = existing.invoice.currency === 'USD' ? '$' : 'ج.م';

    await this.audit.log({
      actor: user,
      category: 'invoices',
      action: 'payment_added',
      entityType: 'invoice',
      entityId: invoiceId,
      entityLabel: existing.invoice.invoiceNumber,
      summary: `تسجيل دفعة ${receiptNumber} بمبلغ ${amount.toLocaleString('en-US')} ${curLabel} على الفاتورة ${existing.invoice.invoiceNumber}`,
      beforeData: {
        paidAmount: existing.invoice.paidAmount,
        remainingAmount: existing.invoice.remainingAmount,
      },
      afterData: {
        paidAmount: newPaid,
        remainingAmount: newRemaining,
        receiptNumber,
        method,
      },
    });

    await this.notifications.safeDispatch({
      recipientIds: existing.invoice.employeeId ? [existing.invoice.employeeId] : [],
      roleKeys: ['gm', 'sales_manager'],
      excludeActorId: user.sub,
      actorId: user.sub,
      actorName: user.username,
      type: 'payment_recorded',
      category: 'invoices',
      priority: 'normal',
      title: `إيصال قبض جديد ${receiptNumber}`,
      message: `تم تحصيل ${amount.toLocaleString('en-US')} ${curLabel} من العميل ${existing.invoice.customerName} (فاتورة ${existing.invoice.invoiceNumber}) — المتبقي ${newRemaining.toLocaleString('en-US')} ${curLabel}`,
      actionUrl: `/crm/invoices/${invoiceId}`,
      entityType: 'invoice',
      entityId: invoiceId,
    });

    return this.findOne(invoiceId, user);
  }

  async deletePayment(invoiceId: number, paymentId: number, user: TokenPayload) {
    const existing = await this.findOne(invoiceId, user);
    const payRes = await this.db.query<{
      id: number;
      receipt_number: string;
      amount: string;
    }>(
      `DELETE FROM invoice_payments WHERE id = $1 AND invoice_id = $2 RETURNING id, receipt_number, amount::text`,
      [paymentId, invoiceId],
    );
    const pay = payRes.rows[0];
    if (!pay) {
      throw new NotFoundException('سجل الدفعة غير موجود');
    }

    const removedAmt = Number(pay.amount);
    const newPaid = Number(Math.max(0, existing.invoice.paidAmount - removedAmt).toFixed(2));
    const netTotal = Math.max(
      0,
      existing.invoice.totalAmount - existing.invoice.returnedAmount,
    );
    const newRemaining = Number(Math.max(0, netTotal - newPaid).toFixed(2));
    const nextStatus =
      existing.invoice.status === 'cancelled' || existing.invoice.status === 'delivered'
        ? existing.invoice.status
        : newRemaining <= 0
          ? 'paid'
          : newPaid > 0
            ? 'partially_paid'
            : 'confirmed';

    await this.db.query(
      `UPDATE sales_invoices
       SET paid_amount = $1, remaining_amount = $2, status = $3, updated_at = NOW()
       WHERE id = $4`,
      [newPaid, newRemaining, nextStatus, invoiceId],
    );

    const curLabel = existing.invoice.currency === 'USD' ? '$' : 'ج.م';

    await this.audit.log({
      actor: user,
      category: 'invoices',
      action: 'payment_deleted',
      entityType: 'invoice',
      entityId: invoiceId,
      entityLabel: existing.invoice.invoiceNumber,
      summary: `حذف إيصال القبض ${pay.receipt_number} (${removedAmt} ${curLabel}) من الفاتورة ${existing.invoice.invoiceNumber}`,
      beforeData: { paidAmount: existing.invoice.paidAmount, receiptNumber: pay.receipt_number },
      afterData: { paidAmount: newPaid, remainingAmount: newRemaining },
    });

    return this.findOne(invoiceId, user);
  }

  async createReturn(
    invoiceId: number,
    dto: {
      returnType: 'return' | 'exchange';
      warehouseId?: number | null;
      restock?: boolean;
      refundAmount: number;
      reason?: string;
      items: {
        productId?: number | null;
        variantId?: number | null;
        itemTitle: string;
        quantity: number;
        unitPrice: number;
      }[];
    },
    user: TokenPayload,
  ) {
    const existing = await this.findOne(invoiceId, user);
    if (!Array.isArray(dto.items) || dto.items.length === 0) {
      throw new BadRequestException('يرجى تحديد صنف واحد على الأقل للمرتجع');
    }

    const year = new Date().getFullYear();
    const seqRes = await this.db.query<{ next_num: string }>(
      `SELECT COALESCE(MAX(id), 0) + 1 AS next_num FROM sales_returns`,
    );
    const returnNumber = `RET-${year}-${String(Number(seqRes.rows[0].next_num)).padStart(4, '0')}`;

    const refundAmount = Math.max(0, Number(dto.refundAmount || 0));
    const warehouseId = dto.warehouseId ? Number(dto.warehouseId) : existing.invoice.warehouseId;
    const willRestock = Boolean(dto.restock && warehouseId);

    const retRes = await this.db.query<{ id: number }>(
      `INSERT INTO sales_returns (
         return_number, invoice_id, customer_id, employee_id,
         return_type, warehouse_id, restocked, refund_amount, reason, created_by_id
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       RETURNING id`,
      [
        returnNumber,
        invoiceId,
        existing.invoice.customerId,
        existing.invoice.employeeId,
        dto.returnType === 'exchange' ? 'exchange' : 'return',
        warehouseId,
        willRestock,
        refundAmount,
        dto.reason?.trim() || null,
        user.sub,
      ],
    );
    const returnId = retRes.rows[0].id;

    for (const item of dto.items) {
      const qty = Math.max(1, Math.round(Number(item.quantity || 1)));
      const price = Math.max(0, Number(item.unitPrice || 0));
      const lineTotal = Number((qty * price).toFixed(2));
      await this.db.query(
        `INSERT INTO sales_return_items (return_id, product_id, variant_id, item_title, quantity, unit_price, line_total)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          returnId,
          item.productId || null,
          item.variantId || null,
          item.itemTitle,
          qty,
          price,
          lineTotal,
        ],
      );

      if (willRestock && warehouseId && item.productId) {
        await this.inventoryService.adjustStock(
          {
            warehouseId,
            productId: item.productId,
            variantId: item.variantId || null,
            movementType: 'in',
            quantity: qty,
            notes: `مرتجع مبيعات ${returnNumber} (فاتورة ${existing.invoice.invoiceNumber})`,
          },
          user,
        );
      }
    }

    const newReturned = Number((existing.invoice.returnedAmount + refundAmount).toFixed(2));
    const netTotal = Math.max(0, existing.invoice.totalAmount - newReturned);
    const newRemaining = Number(Math.max(0, netTotal - existing.invoice.paidAmount).toFixed(2));

    await this.db.query(
      `UPDATE sales_invoices
       SET returned_amount = $1,
           remaining_amount = $2,
           updated_at = NOW()
       WHERE id = $3`,
      [newReturned, newRemaining, invoiceId],
    );

    const curLabel = existing.invoice.currency === 'USD' ? '$' : 'ج.م';

    await this.audit.log({
      actor: user,
      category: 'invoices',
      action: 'sales_return',
      entityType: 'invoice',
      entityId: invoiceId,
      entityLabel: existing.invoice.invoiceNumber,
      summary: `تسجيل ${dto.returnType === 'exchange' ? 'استبدال' : 'مرتجع مبيعات'} ${returnNumber} بقيمة ${refundAmount.toLocaleString('en-US')} ${curLabel} على الفاتورة ${existing.invoice.invoiceNumber}`,
      beforeData: {
        returnedAmount: existing.invoice.returnedAmount,
        remainingAmount: existing.invoice.remainingAmount,
      },
      afterData: {
        returnedAmount: newReturned,
        remainingAmount: newRemaining,
        returnNumber,
        restocked: willRestock,
      },
    });

    await this.notifications.safeDispatch({
      recipientIds: existing.invoice.employeeId ? [existing.invoice.employeeId] : [],
      roleKeys: willRestock ? ['gm', 'sales_manager', 'production'] : ['gm', 'sales_manager'],
      excludeActorId: user.sub,
      actorId: user.sub,
      actorName: user.username,
      type: 'sales_return',
      category: 'invoices',
      priority: 'high',
      title: `${dto.returnType === 'exchange' ? 'استبدال' : 'مرتجع مبيعات'} ${returnNumber}`,
      message: `تم تسجيل ${dto.returnType === 'exchange' ? 'استبدال' : 'مرتجع'} على الفاتورة ${existing.invoice.invoiceNumber} بقيمة ${refundAmount.toLocaleString('en-US')} ${curLabel}${willRestock ? ' وتمت إعادة الأصناف للمخزن' : ''}`,
      actionUrl: `/crm/invoices/${invoiceId}`,
      entityType: 'invoice',
      entityId: invoiceId,
    });

    return this.findOne(invoiceId, user);
  }

  async checkDueInstallments() {
    const dueRes = await this.db.query<{
      id: number;
      invoice_number: string;
      customer_name: string;
      employee_id: number | null;
      remaining_amount: string;
      next_due_date: string;
      currency: string;
    }>(
      `SELECT si.id, si.invoice_number, c.full_name AS customer_name,
              si.employee_id, si.remaining_amount::text, si.next_due_date::text,
              COALESCE(si.currency, 'EGP') AS currency
       FROM sales_invoices si
       JOIN customers c ON c.id = si.customer_id
       WHERE si.remaining_amount > 0
         AND si.next_due_date IS NOT NULL
         AND si.next_due_date <= CURRENT_DATE + INTERVAL '3 days'
         AND si.status <> 'cancelled'`,
    );

    for (const row of dueRes.rows) {
      const curLabel = row.currency === 'USD' ? '$' : 'ج.م';
      await this.notifications.safeDispatch({
        recipientIds: row.employee_id ? [row.employee_id] : [],
        roleKeys: ['gm', 'sales_manager'],
        type: 'installment_due',
        category: 'invoices',
        priority: 'urgent',
        title: `تنبيه استحقاق قسط — فاتورة ${row.invoice_number}`,
        message: `القسط المتبقي للعميل ${row.customer_name} (${Number(row.remaining_amount).toLocaleString('en-US')} ${curLabel}) مستحق بتاريخ ${row.next_due_date}`,
        actionUrl: `/crm/invoices/${row.id}`,
        entityType: 'invoice',
        entityId: row.id,
        dedupeHours: 24,
      });
    }

    return { checked: dueRes.rows.length };
  }
}

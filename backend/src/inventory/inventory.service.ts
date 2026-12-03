import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import { type TokenPayload } from '../auth/auth.service';
import { DatabaseService } from '../database/database.service';
import { NotificationsService } from '../notifications/notifications.service';

export interface WarehouseDto {
  id: number;
  code: string | null;
  name: string;
  address: string | null;
  phone: string | null;
  managerName: string | null;
  notes: string | null;
  itemsCount: number;
  totalUnits: number;
  shortageCount: number;
  createdAt: string;
}

export interface WarehouseStockItemDto {
  id: number;
  warehouseId: number;
  warehouseName: string;
  productId: number;
  productCode: string | null;
  productName: string;
  variantId: number | null;
  variantSku: string | null;
  color: string | null;
  leatherColor: string | null;
  lengthCm: number | null;
  widthCm: number | null;
  heightCm: number | null;
  quantity: number;
  minStock: number;
  status: 'متوفر' | 'عجز' | 'نفد';
  notes: string | null;
  updatedAt: string;
}

export interface BundleAvailabilityDto {
  bundleId: number;
  bundleCode: string | null;
  bundleName: string;
  variantId: number;
  variantSku: string | null;
  variantTitle: string;
  bundlePrice: number;
  availableUnits: number;
  limitingItem: string | null;
}

@Injectable()
export class InventoryService {
  constructor(
    private readonly db: DatabaseService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
  ) {}

  private computeStockStatus(
    qty: number,
    minStock: number,
  ): 'متوفر' | 'عجز' | 'نفد' {
    if (qty <= 0) return 'نفد';
    if (qty <= minStock) return 'عجز';
    return 'متوفر';
  }

  /** منتجات المخزون المنخفض (نفد أو عجز) — للـ Live Dashboard */
  async getLowStockItems(limit = 10): Promise<{
    name: string;
    variantSku: string | null;
    warehouseName: string;
    quantity: number;
    minStock: number;
    status: string;
  }[]> {
    const res = await this.db.query<{
      product_name: string;
      variant_sku: string | null;
      warehouse_name: string;
      quantity: string;
      min_stock: string;
    }>(`
      SELECT
        p.name AS product_name,
        pv.sku AS variant_sku,
        w.name AS warehouse_name,
        ws.quantity,
        ws.min_stock
      FROM warehouse_stocks ws
      JOIN warehouses w ON w.id = ws.warehouse_id
      JOIN products p ON p.id = ws.product_id
      LEFT JOIN product_variants pv ON pv.id = ws.variant_id
      WHERE ws.quantity <= ws.min_stock
      ORDER BY ws.quantity ASC
      LIMIT $1
    `, [limit]);
    return res.rows.map((r) => ({
      name: r.product_name + (r.variant_sku ? ` (${r.variant_sku})` : ''),
      variantSku: r.variant_sku,
      warehouseName: r.warehouse_name,
      quantity: Number(r.quantity),
      minStock: Number(r.min_stock),
      status: Number(r.quantity) <= 0 ? 'نفد' : 'عجز',
    }));
  }

  async findAllWarehouses(): Promise<WarehouseDto[]> {
    const res = await this.db.query<{
      id: number;
      code: string | null;
      name: string;
      address: string | null;
      phone: string | null;
      manager_name: string | null;
      notes: string | null;
      items_count: string;
      total_units: string;
      shortage_count: string;
      created_at: string;
    }>(`
      SELECT
        w.id, w.code, w.name, w.address, w.phone, w.manager_name, w.notes, w.created_at,
        COUNT(ws.id) AS items_count,
        COALESCE(SUM(ws.quantity), 0) AS total_units,
        COUNT(CASE WHEN ws.quantity <= ws.min_stock THEN 1 END) AS shortage_count
      FROM warehouses w
      LEFT JOIN warehouse_stocks ws ON ws.warehouse_id = w.id
      GROUP BY w.id
      ORDER BY w.id ASC
    `);
    return res.rows.map((r) => ({
      id: r.id,
      code: r.code,
      name: r.name,
      address: r.address,
      phone: r.phone,
      managerName: r.manager_name,
      notes: r.notes,
      itemsCount: Number(r.items_count),
      totalUnits: Number(r.total_units),
      shortageCount: Number(r.shortage_count),
      createdAt: r.created_at,
    }));
  }

  async createWarehouse(dto: {
    name: string;
    address?: string;
    phone?: string;
    managerName?: string;
    notes?: string;
  }): Promise<WarehouseDto> {
    const name = dto.name?.trim();
    if (!name) {
      throw new BadRequestException('اسم المخزن مطلوب');
    }
    try {
      const ins = await this.db.query<{ id: number }>(
        `INSERT INTO warehouses (name, address, phone, manager_name, notes)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id`,
        [
          name,
          dto.address?.trim() || null,
          dto.phone?.trim() || null,
          dto.managerName?.trim() || null,
          dto.notes?.trim() || null,
        ],
      );
      const id = ins.rows[0].id;
      const code = `WH-${String(id).padStart(3, '0')}`;
      await this.db.query('UPDATE warehouses SET code = $1 WHERE id = $2', [
        code,
        id,
      ]);
      const list = await this.findAllWarehouses();
      return list.find((w) => w.id === id)!;
    } catch (err: unknown) {
      if ((err as { code?: string })?.code === '23505') {
        throw new ConflictException('اسم المخزن مسجل بالفعل');
      }
      throw err;
    }
  }

  async updateWarehouse(
    id: number,
    dto: {
      name?: string;
      address?: string;
      phone?: string;
      managerName?: string;
      notes?: string;
    },
  ): Promise<WarehouseDto> {
    const curRes = await this.db.query<{
      id: number;
      name: string;
      address: string | null;
      phone: string | null;
      manager_name: string | null;
      notes: string | null;
    }>('SELECT * FROM warehouses WHERE id = $1', [id]);
    const cur = curRes.rows[0];
    if (!cur) {
      throw new NotFoundException('المخزن غير موجود');
    }
    try {
      await this.db.query(
        `UPDATE warehouses
         SET name = $1, address = $2, phone = $3, manager_name = $4, notes = $5
         WHERE id = $6`,
        [
          dto.name?.trim() || cur.name,
          dto.address !== undefined ? dto.address.trim() || null : cur.address,
          dto.phone !== undefined ? dto.phone.trim() || null : cur.phone,
          dto.managerName !== undefined
            ? dto.managerName.trim() || null
            : cur.manager_name,
          dto.notes !== undefined ? dto.notes.trim() || null : cur.notes,
          id,
        ],
      );
      const list = await this.findAllWarehouses();
      return list.find((w) => w.id === id)!;
    } catch (err: unknown) {
      if ((err as { code?: string })?.code === '23505') {
        throw new ConflictException('اسم المخزن مسجل بالفعل');
      }
      throw err;
    }
  }

  async deleteWarehouse(id: number) {
    const whRes = await this.db.query<{ id: number; name: string }>(
      'SELECT id, name FROM warehouses WHERE id = $1',
      [id],
    );
    const wh = whRes.rows[0];
    if (!wh) {
      throw new NotFoundException('المخزن غير موجود');
    }
    const stockRes = await this.db.query<{ total: string }>(
      'SELECT COALESCE(SUM(quantity), 0) AS total FROM warehouse_stocks WHERE warehouse_id = $1 AND quantity > 0',
      [id],
    );
    const total = Number(stockRes.rows[0]?.total ?? 0);
    if (total > 0) {
      throw new ConflictException(
        `لا يمكن حذف المخزن "${wh.name}" لوجود ${total} قطعة مخزنة به حالياً. قم بتصفية أو نقل الكميات أولاً.`,
      );
    }
    await this.db.query('DELETE FROM warehouses WHERE id = $1', [id]);
    return { deleted: true, id };
  }

  async getWarehouseDetail(
    warehouseId: number,
    user?: { roleKey?: string },
  ) {
    const warehouses = await this.findAllWarehouses();
    const warehouse = warehouses.find((w) => w.id === warehouseId);
    if (!warehouse) {
      throw new NotFoundException('المخزن غير موجود');
    }

    const canViewMovements =
      !user || user.roleKey === 'gm' || user.roleKey === 'production';

    const [stocks, movements, bundlesAvailability] = await Promise.all([
      this.getStocks({ warehouseId }),
      canViewMovements
        ? this.getMovements({ warehouseId })
        : Promise.resolve([]),
      this.getBundlesAvailability(warehouseId),
    ]);

    return {
      warehouse,
      stocks,
      movements,
      bundlesAvailability,
    };
  }

  async getStocks(filters: {
    warehouseId?: number;
    productId?: number;
    q?: string;
    status?: string;
  }) {
    const whId = filters.warehouseId || null;
    const prodId = filters.productId || null;
    const q = filters.q?.trim() || null;

    const res = await this.db.query<{
      id: number;
      warehouse_id: number;
      warehouse_name: string;
      product_id: number;
      product_code: string | null;
      product_name: string;
      variant_id: number | null;
      variant_sku: string | null;
      color: string | null;
      leather_color: string | null;
      length_cm: string | null;
      width_cm: string | null;
      height_cm: string | null;
      quantity: number;
      min_stock: number;
      notes: string | null;
      updated_at: string;
    }>(
      `SELECT
         ws.id, ws.warehouse_id, w.name AS warehouse_name,
         ws.product_id, p.product_code, p.name AS product_name,
         ws.variant_id, v.sku AS variant_sku, v.color, v.leather_color,
         v.length_cm, v.width_cm, v.height_cm,
         ws.quantity, ws.min_stock, ws.notes, ws.updated_at
       FROM warehouse_stocks ws
       JOIN warehouses w ON w.id = ws.warehouse_id
       JOIN products p ON p.id = ws.product_id
       LEFT JOIN product_variants v ON v.id = ws.variant_id
       WHERE ($1::int IS NULL OR ws.warehouse_id = $1)
         AND ($2::text IS NULL OR p.name ILIKE '%' || $2 || '%' OR COALESCE(p.product_code, '') ILIKE '%' || $2 || '%' OR COALESCE(v.sku, '') ILIKE '%' || $2 || '%' OR COALESCE(ws.notes, '') ILIKE '%' || $2 || '%')
         AND ($3::int IS NULL OR ws.product_id = $3)
       ORDER BY ws.quantity ASC, ws.updated_at DESC`,
      [whId, q, prodId],
    );

    const list: WarehouseStockItemDto[] = res.rows.map((r) => ({
      id: r.id,
      warehouseId: r.warehouse_id,
      warehouseName: r.warehouse_name,
      productId: r.product_id,
      productCode: r.product_code,
      productName: r.product_name,
      variantId: r.variant_id,
      variantSku: r.variant_sku,
      color: r.color,
      leatherColor: r.leather_color,
      lengthCm: r.length_cm !== null ? Number(r.length_cm) : null,
      widthCm: r.width_cm !== null ? Number(r.width_cm) : null,
      heightCm: r.height_cm !== null ? Number(r.height_cm) : null,
      quantity: Number(r.quantity),
      minStock: Number(r.min_stock),
      status: this.computeStockStatus(Number(r.quantity), Number(r.min_stock)),
      notes: r.notes,
      updatedAt: r.updated_at,
    }));

    if (filters.status) {
      return list.filter((i) => i.status === filters.status);
    }
    return list;
  }

  async adjustStock(
    dto: {
      warehouseId: number;
      productId: number;
      variantId?: number | null;
      movementType: 'increase' | 'decrease' | 'adjustment' | 'in' | 'out' | 'adjust';
      quantity: number;
      minStock?: number;
      notes?: string;
    },
    user: TokenPayload,
  ) {
    const normalizedType: 'increase' | 'decrease' | 'adjustment' =
      dto.movementType === 'in' || dto.movementType === 'increase'
        ? 'increase'
        : dto.movementType === 'out' || dto.movementType === 'decrease'
          ? 'decrease'
          : 'adjustment';

    const warehouseId = Number(dto.warehouseId);
    const productId = Number(dto.productId);
    const variantId = dto.variantId ? Number(dto.variantId) : null;
    const qtyInput = Number(dto.quantity);

    if (!warehouseId || !productId || !Number.isFinite(qtyInput) || qtyInput < 0) {
      throw new BadRequestException('المخزن والمنتج والكمية الصالحة مطلوبة');
    }
    if (
      (normalizedType === 'increase' || normalizedType === 'decrease') &&
      qtyInput === 0
    ) {
      throw new BadRequestException('الكمية يجب أن تكون أكبر من صفر');
    }

    const [whCheck, prodCheck] = await Promise.all([
      this.db.query('SELECT id FROM warehouses WHERE id = $1', [warehouseId]),
      this.db.query('SELECT id FROM products WHERE id = $1', [productId]),
    ]);
    if (whCheck.rowCount === 0) throw new NotFoundException('المخزن غير موجود');
    if (prodCheck.rowCount === 0) throw new NotFoundException('المنتج غير موجود');

    const curRes = await this.db.query<{
      id: number;
      quantity: number;
      min_stock: number;
    }>(
      `SELECT id, quantity, min_stock
       FROM warehouse_stocks
       WHERE warehouse_id = $1 AND product_id = $2 AND COALESCE(variant_id, 0) = COALESCE($3, 0)`,
      [warehouseId, productId, variantId],
    );

    const cur = curRes.rows[0];
    const previousQty = cur ? Number(cur.quantity) : 0;
    const nextMinStock =
      dto.minStock !== undefined ? Math.max(0, Number(dto.minStock)) : cur?.min_stock ?? 5;

    let newQty = previousQty;
    let delta = 0;

    if (normalizedType === 'increase') {
      delta = Math.round(qtyInput);
      newQty = previousQty + delta;
    } else if (normalizedType === 'decrease') {
      delta = -Math.round(qtyInput);
      newQty = previousQty + delta;
      if (newQty < 0) {
        throw new BadRequestException(
          `الكمية المتاحة (${previousQty}) لا تكفي لصرف أو تسجيل عجز بمقدار (${qtyInput})`,
        );
      }
    } else {
      newQty = Math.round(qtyInput);
      delta = newQty - previousQty;
    }

    if (cur) {
      await this.db.query(
        `UPDATE warehouse_stocks
         SET quantity = $1, min_stock = $2, notes = COALESCE($3, notes), updated_at = NOW()
         WHERE id = $4`,
        [newQty, nextMinStock, dto.notes?.trim() || null, cur.id],
      );
    } else {
      await this.db.query(
        `INSERT INTO warehouse_stocks (warehouse_id, product_id, variant_id, quantity, min_stock, notes)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [
          warehouseId,
          productId,
          variantId,
          newQty,
          nextMinStock,
          dto.notes?.trim() || null,
        ],
      );
    }

    await this.db.query(
      `INSERT INTO stock_movements (
         warehouse_id, product_id, variant_id, movement_type,
         quantity_delta, previous_qty, new_qty, notes, created_by_id
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [
        warehouseId,
        productId,
        variantId,
        normalizedType,
        delta,
        previousQty,
        newQty,
        dto.notes?.trim() || null,
        user.sub,
      ],
    );

    await this.audit.log({
      actor: user,
      category: 'inventory',
      action: 'stock_adjust',
      entityType: 'warehouse_stock',
      entityId: productId,
      entityLabel: `منتج #${productId} / مخزن #${warehouseId}`,
      summary: `تعديل رصيد المخزون للمنتج #${productId} في المخزن #${warehouseId} من ${previousQty} إلى ${newQty}`,
      beforeData: {
        warehouseId,
        productId,
        variantId,
        quantity: previousQty,
        minStock: cur?.min_stock ?? 0,
      },
      afterData: {
        warehouseId,
        productId,
        variantId,
        quantity: newQty,
        minStock: nextMinStock,
        delta,
        movementType: normalizedType,
      },
    });

    if (newQty <= nextMinStock) {
      await this.notifications.safeDispatch({
        roleKeys: newQty <= 0 ? ['production', 'gm', 'sales_manager'] : ['production', 'gm'],
        actorId: user.sub,
        actorName: user.username,
        type: 'low_stock',
        category: 'inventory',
        priority: newQty <= 0 ? 'urgent' : 'high',
        title: newQty <= 0 ? 'تنبيه نفاد مخزون' : 'تنبيه عجز مخزون',
        message: `الرصيد الحالي للصنف #${productId} في المخزن #${warehouseId} أصبح ${newQty} (الحد الأدنى ${nextMinStock})`,
        actionUrl: '/inventory',
        entityType: 'inventory',
        entityId: productId,
        dedupeHours: 6,
      });
    }

    return {
      warehouseId,
      productId,
      variantId,
      previousQty,
      newQty,
      delta,
      minStock: nextMinStock,
    };
  }

  async increaseBundleStock(
    dto: {
      warehouseId: number;
      bundleId: number;
      bundleVariantId: number;
      bundleCount: number;
      notes?: string;
    },
    user: TokenPayload,
  ) {
    const warehouseId = Number(dto.warehouseId);
    const bundleId = Number(dto.bundleId);
    const bundleVariantId = Number(dto.bundleVariantId);
    const bundleCount = Math.round(Number(dto.bundleCount));

    if (!warehouseId || !bundleId || !bundleVariantId || !Number.isFinite(bundleCount) || bundleCount <= 0) {
      throw new BadRequestException('المخزن والباكدج والمتغير وعدد الباكدجات مطلوبة');
    }

    const [whRes, bvRes, itemsRes] = await Promise.all([
      this.db.query<{ id: number; name: string }>(
        'SELECT id, name FROM warehouses WHERE id = $1',
        [warehouseId],
      ),
      this.db.query<{
        id: number;
        title: string;
        bundle_name: string;
      }>(
        `SELECT bv.id, bv.title, b.name AS bundle_name
         FROM product_bundle_variants bv
         JOIN product_bundles b ON b.id = bv.bundle_id
         WHERE bv.id = $1 AND bv.bundle_id = $2`,
        [bundleVariantId, bundleId],
      ),
      this.db.query<{
        product_id: number;
        product_name: string;
        variant_id: number | null;
        variant_sku: string | null;
        color: string | null;
        quantity: number;
      }>(
        `SELECT
           bi.product_id, p.name AS product_name,
           bi.variant_id, v.sku AS variant_sku, v.color, bi.quantity
         FROM product_bundle_items bi
         JOIN products p ON p.id = bi.product_id
         LEFT JOIN product_variants v ON v.id = bi.variant_id
         WHERE bi.bundle_variant_id = $1`,
        [bundleVariantId],
      ),
    ]);

    if (whRes.rowCount === 0) throw new NotFoundException('المخزن غير موجود');
    const bv = bvRes.rows[0];
    if (!bv) throw new NotFoundException('متغير الباكدج غير موجود');
    if (itemsRes.rows.length === 0) {
      throw new BadRequestException('هذا المتغير لا يحتوي على مكونات لزيادتها');
    }

    const notePrefix = `توريد طقم كامل: ${bv.bundle_name} (${bv.title}) × ${bundleCount}`;
    const fullNote = dto.notes?.trim()
      ? `${notePrefix} — ${dto.notes.trim()}`
      : notePrefix;

    const updatedComponents = [];
    for (const item of itemsRes.rows) {
      const addedQty = Number(item.quantity) * bundleCount;
      const res = await this.adjustStock(
        {
          warehouseId,
          productId: item.product_id,
          variantId: item.variant_id,
          movementType: 'increase',
          quantity: addedQty,
          notes: fullNote,
        },
        user,
      );
      updatedComponents.push({
        productId: item.product_id,
        productName: item.product_name,
        variantId: item.variant_id,
        variantLabel: item.color || item.variant_sku || 'الأساسي',
        addedQty,
        previousQty: res.previousQty,
        newQty: res.newQty,
      });
    }

    return {
      warehouseId,
      warehouseName: whRes.rows[0].name,
      bundleId,
      bundleVariantId,
      bundleName: bv.bundle_name,
      variantTitle: bv.title,
      bundleCount,
      updatedComponents,
    };
  }

  async getMovements(filters: {
    warehouseId?: number;
    movementType?: string;
    q?: string;
  }) {
    const whId = filters.warehouseId || null;
    const type = filters.movementType?.trim() || null;
    const q = filters.q?.trim() || null;

    const res = await this.db.query<{
      id: number;
      warehouse_id: number;
      warehouse_name: string;
      product_id: number;
      product_name: string;
      product_code: string | null;
      variant_id: number | null;
      variant_sku: string | null;
      movement_type: string;
      quantity_delta: number;
      previous_qty: number;
      new_qty: number;
      notes: string | null;
      author_name: string | null;
      created_at: string;
    }>(
      `SELECT
         m.id, m.warehouse_id, w.name AS warehouse_name,
         m.product_id, p.name AS product_name, p.product_code,
         m.variant_id, v.sku AS variant_sku,
         m.movement_type, m.quantity_delta, m.previous_qty, m.new_qty,
         m.notes, e.full_name AS author_name, m.created_at
       FROM stock_movements m
       JOIN warehouses w ON w.id = m.warehouse_id
       JOIN products p ON p.id = m.product_id
       LEFT JOIN product_variants v ON v.id = m.variant_id
       LEFT JOIN employees e ON e.id = m.created_by_id
       WHERE ($1::int IS NULL OR m.warehouse_id = $1)
         AND ($2::text IS NULL OR m.movement_type = $2)
         AND ($3::text IS NULL OR p.name ILIKE '%' || $3 || '%' OR COALESCE(m.notes, '') ILIKE '%' || $3 || '%' OR COALESCE(v.sku, '') ILIKE '%' || $3 || '%')
       ORDER BY m.created_at DESC
       LIMIT 150`,
      [whId, type, q],
    );

    return res.rows.map((r) => ({
      id: r.id,
      warehouseId: r.warehouse_id,
      warehouseName: r.warehouse_name,
      productId: r.product_id,
      productName: r.product_name,
      productCode: r.product_code,
      variantId: r.variant_id,
      variantSku: r.variant_sku,
      movementType: r.movement_type,
      quantityDelta: r.quantity_delta,
      previousQty: r.previous_qty,
      newQty: r.new_qty,
      notes: r.notes,
      authorName: r.author_name,
      createdAt: r.created_at,
    }));
  }

  async getBundlesAvailability(
    warehouseId?: number,
  ): Promise<BundleAvailabilityDto[]> {
    const whId = warehouseId || null;
    const [bvRes, itemsRes, stockRes] = await Promise.all([
      this.db.query<{
        bundle_id: number;
        bundle_code: string | null;
        bundle_name: string;
        variant_id: number;
        variant_sku: string | null;
        variant_title: string;
        bundle_price: string;
      }>(`
        SELECT
          b.id AS bundle_id, b.bundle_code, b.name AS bundle_name,
          bv.id AS variant_id, bv.sku AS variant_sku, bv.title AS variant_title,
          bv.bundle_price
        FROM product_bundle_variants bv
        JOIN product_bundles b ON b.id = bv.bundle_id
        ORDER BY b.id DESC, bv.id ASC
      `),
      this.db.query<{
        bundle_variant_id: number;
        product_id: number;
        product_name: string;
        variant_id: number | null;
        variant_sku: string | null;
        quantity: number;
      }>(`
        SELECT
          bi.bundle_variant_id, bi.product_id, p.name AS product_name,
          bi.variant_id, v.sku AS variant_sku, bi.quantity
        FROM product_bundle_items bi
        JOIN products p ON p.id = bi.product_id
        LEFT JOIN product_variants v ON v.id = bi.variant_id
        WHERE bi.bundle_variant_id IS NOT NULL
      `),
      this.db.query<{
        product_id: number;
        variant_id: number | null;
        total_qty: string;
      }>(
        `SELECT
           product_id, variant_id,
           COALESCE(SUM(quantity), 0) AS total_qty
         FROM warehouse_stocks
         WHERE ($1::int IS NULL OR warehouse_id = $1)
         GROUP BY product_id, variant_id`,
        [whId],
      ),
    ]);

    const stockMap = new Map<string, number>();
    for (const s of stockRes.rows) {
      const key = `${s.product_id}:${s.variant_id ?? 0}`;
      stockMap.set(key, Number(s.total_qty));
    }

    return bvRes.rows.map((bv) => {
      const comps = itemsRes.rows.filter(
        (i) => i.bundle_variant_id === bv.variant_id,
      );
      if (comps.length === 0) {
        return {
          bundleId: bv.bundle_id,
          bundleCode: bv.bundle_code,
          bundleName: bv.bundle_name,
          variantId: bv.variant_id,
          variantSku: bv.variant_sku,
          variantTitle: bv.variant_title,
          bundlePrice: Number(bv.bundle_price),
          availableUnits: 0,
          limitingItem: 'لا توجد مكونات مسجلة',
        };
      }

      let minUnits = Infinity;
      let limiting: string | null = null;
      for (const c of comps) {
        const key = `${c.product_id}:${c.variant_id ?? 0}`;
        const avail = stockMap.get(key) ?? 0;
        const canMake = Math.floor(avail / Math.max(1, c.quantity));
        if (canMake < minUnits) {
          minUnits = canMake;
          limiting = c.variant_sku
            ? `${c.product_name} (${c.variant_sku})`
            : c.product_name;
        }
      }

      const finalUnits = Number.isFinite(minUnits) ? minUnits : 0;
      return {
        bundleId: bv.bundle_id,
        bundleCode: bv.bundle_code,
        bundleName: bv.bundle_name,
        variantId: bv.variant_id,
        variantSku: bv.variant_sku,
        variantTitle: bv.variant_title,
        bundlePrice: Number(bv.bundle_price),
        availableUnits: finalUnits,
        limitingItem: finalUnits === 0 ? limiting : null,
      };
    });
  }

  async getOverview() {
    const [warehouses, stocks, bundlesAvailability, recentMovements] =
      await Promise.all([
        this.findAllWarehouses(),
        this.getStocks({}),
        this.getBundlesAvailability(),
        this.getMovements({}),
      ]);

    const totalUnits = warehouses.reduce((s, w) => s + w.totalUnits, 0);
    const shortageItems = stocks.filter((s) => s.status !== 'متوفر');
    const availableBundlesCount = bundlesAvailability.filter(
      (b) => b.availableUnits > 0,
    ).length;

    return {
      summary: {
        warehousesCount: warehouses.length,
        totalUnits,
        distinctStockRows: stocks.length,
        shortageCount: shortageItems.length,
        availableBundlesCount,
      },
      warehouses,
      shortageItems: shortageItems.slice(0, 20),
      bundlesAvailability,
      recentMovements: recentMovements.slice(0, 15),
    };
  }

  // ===================== SUPPLIERS & PURCHASES & COST =====================
  async listSuppliers() {
    const res = await this.db.query<{
      id: number;
      supplier_code: string | null;
      name: string;
      company_name: string | null;
      phone: string | null;
      email: string | null;
      address: string | null;
      notes: string | null;
      purchases_count: string;
      total_purchased: string;
    }>(
      `SELECT s.*,
              (SELECT COUNT(*)::text FROM purchase_invoices pi WHERE pi.supplier_id = s.id) AS purchases_count,
              COALESCE((SELECT SUM(pi.total_amount)::text FROM purchase_invoices pi WHERE pi.supplier_id = s.id), '0') AS total_purchased
       FROM suppliers s
       ORDER BY s.id DESC`,
    );
    return res.rows.map((r) => ({
      id: r.id,
      supplierCode: r.supplier_code,
      name: r.name,
      companyName: r.company_name,
      phone: r.phone,
      email: r.email,
      address: r.address,
      notes: r.notes,
      purchasesCount: Number(r.purchases_count),
      totalPurchased: Number(r.total_purchased),
    }));
  }

  async createSupplier(dto: {
    name: string;
    companyName?: string;
    phone?: string;
    email?: string;
    address?: string;
    notes?: string;
  }) {
    if (!dto.name?.trim()) {
      throw new BadRequestException('اسم المورد مطلوب');
    }
    const seqRes = await this.db.query<{ next_num: string }>(
      'SELECT COALESCE(MAX(id), 0) + 1 AS next_num FROM suppliers',
    );
    const code = `SUP-${String(Number(seqRes.rows[0].next_num)).padStart(4, '0')}`;
    const res = await this.db.query<{ id: number }>(
      `INSERT INTO suppliers (supplier_code, name, company_name, phone, email, address, notes)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id`,
      [
        code,
        dto.name.trim(),
        dto.companyName?.trim() || null,
        dto.phone?.trim() || null,
        dto.email?.trim() || null,
        dto.address?.trim() || null,
        dto.notes?.trim() || null,
      ],
    );
    return { id: res.rows[0].id, supplierCode: code };
  }

  async deleteSupplier(id: number) {
    const res = await this.db.query('DELETE FROM suppliers WHERE id = $1', [id]);
    if ((res.rowCount || 0) === 0) throw new NotFoundException('المورد غير موجود');
    return { deleted: true, id };
  }

  private async getCurrentUsdRate(): Promise<number> {
    try {
      const settingsRes = await this.db.query<{
        manual_rate: string | null;
      }>('SELECT manual_rate::text FROM exchange_rate_settings ORDER BY id DESC LIMIT 1');
      const manual = Number(settingsRes.rows[0]?.manual_rate || 0);
      if (manual > 0) return manual;

      const rateRes = await this.db.query<{ adjusted_rate: string }>(
        `SELECT adjusted_rate::text
         FROM exchange_rates
         WHERE asset = 'USD-EGP'
         ORDER BY fetched_at DESC
         LIMIT 1`,
      );
      const r = Number(rateRes.rows[0]?.adjusted_rate || 0);
      return r > 0 ? r : 50;
    } catch {
      return 50;
    }
  }

  private toUsdCeil(egp: number, usdRate: number): number {
    if (!usdRate || usdRate <= 0) return 0;
    if (egp === 0) return 0;
    return egp > 0 ? Math.ceil(egp / usdRate) : -Math.ceil(Math.abs(egp) / usdRate);
  }

  async listProductCosts() {
    const [usdRate, pRes, vRes, bRes, bvRes, biRes] = await Promise.all([
      this.getCurrentUsdRate(),
      this.db.query<{
        id: number;
        product_code: string | null;
        name: string;
        category: string | null;
        base_price: string | null;
        cost_price: string;
      }>(
        `SELECT id, product_code, name, category, base_price::text, cost_price::text
         FROM products
         ORDER BY id DESC`,
      ),
      this.db.query<{
        id: number;
        product_id: number;
        sku: string | null;
        color: string | null;
        leather_color: string | null;
        length_cm: string | null;
        width_cm: string | null;
        height_cm: string | null;
        price: string;
        cost_price: string;
      }>(
        `SELECT id, product_id, sku, color, leather_color, length_cm::text, width_cm::text, height_cm::text, price::text, cost_price::text
         FROM product_variants
         ORDER BY id ASC`,
      ),
      this.db.query<{
        id: number;
        bundle_code: string | null;
        name: string;
        category: string | null;
        bundle_price: string;
        cost_mode: string | null;
        cost_price: string | null;
      }>(
        `SELECT id, bundle_code, name, category, bundle_price::text, cost_mode, cost_price::text
         FROM product_bundles
         ORDER BY id DESC`,
      ),
      this.db.query<{
        id: number;
        bundle_id: number;
        sku: string | null;
        title: string;
        bundle_price: string;
        cost_mode: string | null;
        cost_price: string | null;
      }>(
        `SELECT id, bundle_id, sku, title, bundle_price::text, cost_mode, cost_price::text
         FROM product_bundle_variants
         ORDER BY id ASC`,
      ),
      this.db.query<{
        bundle_id: number;
        bundle_variant_id: number | null;
        quantity: number;
        unit_cost: string;
      }>(
        `SELECT bi.bundle_id, bi.bundle_variant_id, bi.quantity,
                COALESCE(NULLIF(v.cost_price, 0), p.cost_price, 0)::text AS unit_cost
         FROM product_bundle_items bi
         JOIN products p ON p.id = bi.product_id
         LEFT JOIN product_variants v ON v.id = bi.variant_id`,
      ),
    ]);

    const variantsByProduct = new Map<number, typeof vRes.rows>();
    for (const v of vRes.rows) {
      const list = variantsByProduct.get(v.product_id) || [];
      list.push(v);
      variantsByProduct.set(v.product_id, list);
    }

    const products = pRes.rows.map((r) => {
      const sell = Number(r.base_price || 0);
      const cost = Number(r.cost_price || 0);
      const profit = Number((sell - cost).toFixed(2));
      const pVars = (variantsByProduct.get(r.id) || []).map((v) => {
        const vSell = Number(v.price || 0);
        const vCost = Number(v.cost_price || 0);
        const vProfit = Number((vSell - vCost).toFixed(2));
        const parts = [
          v.color,
          v.leather_color,
          v.length_cm && v.width_cm
            ? `${v.length_cm}×${v.width_cm}${v.height_cm ? `×${v.height_cm}` : ''} سم`
            : null,
        ].filter(Boolean);
        return {
          id: v.id,
          productId: v.product_id,
          sku: v.sku,
          label: parts.join(' • ') || v.sku || `متغير #${v.id}`,
          price: vSell,
          costPrice: vCost,
          profit: vProfit,
          profitUsd: this.toUsdCeil(vProfit, usdRate),
          marginPct: vSell > 0 ? Number(((vProfit / vSell) * 100).toFixed(1)) : 0,
        };
      });

      return {
        id: r.id,
        productCode: r.product_code,
        name: r.name,
        category: r.category,
        basePrice: sell,
        costPrice: cost,
        profit,
        profitUsd: this.toUsdCeil(profit, usdRate),
        marginPct: sell > 0 ? Number(((profit / sell) * 100).toFixed(1)) : 0,
        variants: pVars,
      };
    });

    const bvByBundle = new Map<number, typeof bvRes.rows>();
    for (const bv of bvRes.rows) {
      const list = bvByBundle.get(bv.bundle_id) || [];
      list.push(bv);
      bvByBundle.set(bv.bundle_id, list);
    }

    const autoCostByBv = new Map<number, number>();
    const autoCostByBundle = new Map<number, number>();
    for (const bi of biRes.rows) {
      const lineCost = Number(bi.unit_cost || 0) * Number(bi.quantity || 1);
      if (bi.bundle_variant_id) {
        autoCostByBv.set(
          bi.bundle_variant_id,
          (autoCostByBv.get(bi.bundle_variant_id) || 0) + lineCost,
        );
      }
      autoCostByBundle.set(
        bi.bundle_id,
        (autoCostByBundle.get(bi.bundle_id) || 0) + lineCost,
      );
    }

    const bundles = bRes.rows.map((b) => {
      const bVars = (bvByBundle.get(b.id) || []).map((bv) => {
        const vSell = Number(bv.bundle_price || 0);
        const vMode: 'auto' | 'manual' = bv.cost_mode === 'manual' ? 'manual' : 'auto';
        const vAuto = Number((autoCostByBv.get(bv.id) || 0).toFixed(2));
        const vCost = vMode === 'manual' ? Number(bv.cost_price || 0) : vAuto;
        const vProfit = Number((vSell - vCost).toFixed(2));
        return {
          id: bv.id,
          bundleId: bv.bundle_id,
          sku: bv.sku,
          title: bv.title,
          bundlePrice: vSell,
          costMode: vMode,
          autoCostPrice: vAuto,
          costPrice: vCost,
          manualCostPrice: Number(bv.cost_price || 0),
          profit: vProfit,
          profitUsd: this.toUsdCeil(vProfit, usdRate),
          marginPct: vSell > 0 ? Number(((vProfit / vSell) * 100).toFixed(1)) : 0,
        };
      });

      const sell = bVars.length ? Math.min(...bVars.map((v) => v.bundlePrice)) : Number(b.bundle_price || 0);
      const mode: 'auto' | 'manual' = b.cost_mode === 'manual' ? 'manual' : 'auto';
      const autoCost = bVars.length
        ? bVars[0].autoCostPrice
        : Number((autoCostByBundle.get(b.id) || 0).toFixed(2));
      const cost = bVars.length
        ? Math.min(...bVars.map((v) => v.costPrice))
        : mode === 'manual'
          ? Number(b.cost_price || 0)
          : autoCost;
      const profit = Number((sell - cost).toFixed(2));

      return {
        id: b.id,
        bundleCode: b.bundle_code,
        name: b.name,
        category: b.category,
        bundlePrice: sell,
        costMode: mode,
        autoCostPrice: autoCost,
        costPrice: cost,
        manualCostPrice: Number(b.cost_price || 0),
        profit,
        profitUsd: this.toUsdCeil(profit, usdRate),
        marginPct: sell > 0 ? Number(((profit / sell) * 100).toFixed(1)) : 0,
        variants: bVars,
      };
    });

    return { usdRate, products, bundles };
  }

  async updateProductCost(
    dto: {
      productId?: number;
      variantId?: number | null;
      bundleId?: number | null;
      bundleVariantId?: number | null;
      costMode?: 'auto' | 'manual';
      costPrice?: number;
    },
    user: TokenPayload,
  ) {
    const cost = Math.max(0, Number(dto.costPrice || 0));

    if (dto.bundleVariantId) {
      const mode: 'auto' | 'manual' = dto.costMode === 'manual' ? 'manual' : 'auto';
      const cur = await this.db.query<{ cost_price: string; title: string }>(
        'SELECT cost_price::text, title FROM product_bundle_variants WHERE id = $1',
        [dto.bundleVariantId],
      );
      await this.db.query(
        'UPDATE product_bundle_variants SET cost_mode = $1, cost_price = $2 WHERE id = $3',
        [mode, cost, dto.bundleVariantId],
      );
      await this.audit.log({
        actor: user,
        category: 'prices',
        action: 'cost_update',
        entityType: 'bundle_variant',
        entityId: dto.bundleVariantId,
        entityLabel: cur.rows[0]?.title || `فئة طقم #${dto.bundleVariantId}`,
        summary: `تحديث تكلفة فئة الطقم (${mode === 'auto' ? 'تلقائي من المكونات' : `مخصص: ${cost} ج.م`})`,
        beforeData: { costPrice: Number(cur.rows[0]?.cost_price ?? 0) },
        afterData: { costMode: mode, costPrice: cost },
      });
      return { updated: true, costMode: mode, costPrice: cost };
    }

    if (dto.bundleId) {
      const mode: 'auto' | 'manual' = dto.costMode === 'manual' ? 'manual' : 'auto';
      const cur = await this.db.query<{ cost_price: string; name: string }>(
        'SELECT cost_price::text, name FROM product_bundles WHERE id = $1',
        [dto.bundleId],
      );
      await this.db.query(
        'UPDATE product_bundles SET cost_mode = $1, cost_price = $2, updated_at = NOW() WHERE id = $3',
        [mode, cost, dto.bundleId],
      );
      await this.audit.log({
        actor: user,
        category: 'prices',
        action: 'cost_update',
        entityType: 'bundle',
        entityId: dto.bundleId,
        entityLabel: cur.rows[0]?.name || `طقم #${dto.bundleId}`,
        summary: `تحديث تكلفة الطقم "${cur.rows[0]?.name || dto.bundleId}" (${mode === 'auto' ? 'تلقائي من المكونات' : `مخصص: ${cost} ج.م`})`,
        beforeData: { costPrice: Number(cur.rows[0]?.cost_price ?? 0) },
        afterData: { costMode: mode, costPrice: cost },
      });
      return { updated: true, costMode: mode, costPrice: cost };
    }

    if (dto.variantId) {
      const cur = await this.db.query<{ cost_price: string; sku: string | null }>(
        'SELECT cost_price::text, sku FROM product_variants WHERE id = $1',
        [dto.variantId],
      );
      await this.db.query(
        'UPDATE product_variants SET cost_price = $1 WHERE id = $2',
        [cost, dto.variantId],
      );
      await this.audit.log({
        actor: user,
        category: 'prices',
        action: 'cost_update',
        entityType: 'product_variant',
        entityId: dto.variantId,
        entityLabel: cur.rows[0]?.sku || `متغير #${dto.variantId}`,
        summary: `تحديث سعر التوريد للمتغير من ${cur.rows[0]?.cost_price ?? 0} إلى ${cost} ج.م`,
        beforeData: { costPrice: Number(cur.rows[0]?.cost_price ?? 0) },
        afterData: { costPrice: cost },
      });
    } else if (dto.productId) {
      const cur = await this.db.query<{ cost_price: string; name: string }>(
        'SELECT cost_price::text, name FROM products WHERE id = $1',
        [dto.productId],
      );
      await this.db.query(
        'UPDATE products SET cost_price = $1, updated_at = NOW() WHERE id = $2',
        [cost, dto.productId],
      );
      await this.audit.log({
        actor: user,
        category: 'prices',
        action: 'cost_update',
        entityType: 'product',
        entityId: dto.productId,
        entityLabel: cur.rows[0]?.name || `منتج #${dto.productId}`,
        summary: `تحديث سعر التوريد للمنتج "${cur.rows[0]?.name || dto.productId}" من ${cur.rows[0]?.cost_price ?? 0} إلى ${cost} ج.م`,
        beforeData: { costPrice: Number(cur.rows[0]?.cost_price ?? 0) },
        afterData: { costPrice: cost },
      });
    }
    return { updated: true, costPrice: cost };
  }

  async getProfitsReport(period: string = 'all') {
    const usdRate = await this.getCurrentUsdRate();

    let dateCondition = '';
    if (period === 'today') {
      dateCondition = `AND si.invoice_date = CURRENT_DATE`;
    } else if (period === 'week') {
      dateCondition = `AND si.invoice_date >= CURRENT_DATE - INTERVAL '7 days'`;
    } else if (period === 'month') {
      dateCondition = `AND si.invoice_date >= DATE_TRUNC('month', CURRENT_DATE)`;
    } else if (period === 'year') {
      dateCondition = `AND si.invoice_date >= DATE_TRUNC('year', CURRENT_DATE)`;
    }

    const [invRes, catalogData] = await Promise.all([
      this.db.query<{
        invoice_id: number;
        invoice_number: string;
        invoice_date: string;
        customer_name: string | null;
        total_amount: string;
        item_title: string;
        item_type: string;
        quantity: number;
        line_total: string;
        resolved_unit_cost: string;
      }>(
        `SELECT
           si.id AS invoice_id,
           si.invoice_number,
           si.invoice_date::text,
           c.full_name AS customer_name,
           si.total_amount::text,
           sii.item_title,
           sii.item_type,
           sii.quantity,
           sii.line_total::text,
           COALESCE(
             NULLIF(sii.cost_price, 0),
             NULLIF(pv.cost_price, 0),
             NULLIF(p.cost_price, 0),
             CASE
               WHEN bv.cost_mode = 'manual' AND bv.cost_price > 0 THEN bv.cost_price
               WHEN b.cost_mode = 'manual' AND b.cost_price > 0 THEN b.cost_price
               ELSE (
                 SELECT SUM(COALESCE(NULLIF(pv2.cost_price, 0), p2.cost_price, 0) * bi.quantity)
                 FROM product_bundle_items bi
                 JOIN products p2 ON p2.id = bi.product_id
                 LEFT JOIN product_variants pv2 ON pv2.id = bi.variant_id
                 WHERE bi.bundle_id = sii.bundle_id
                   AND (sii.bundle_variant_id IS NULL OR bi.bundle_variant_id = sii.bundle_variant_id)
               )
             END,
             0
           )::text AS resolved_unit_cost
         FROM sales_invoices si
         JOIN sales_invoice_items sii ON sii.invoice_id = si.id
         LEFT JOIN customers c ON c.id = si.customer_id
         LEFT JOIN products p ON p.id = sii.product_id
         LEFT JOIN product_variants pv ON pv.id = sii.variant_id
         LEFT JOIN product_bundles b ON b.id = sii.bundle_id
         LEFT JOIN product_bundle_variants bv ON bv.id = sii.bundle_variant_id
         WHERE si.status <> 'cancelled' ${dateCondition}
         ORDER BY si.invoice_date DESC, si.id DESC`,
      ),
      this.listProductCosts(),
    ]);

    const invoiceMap = new Map<
      number,
      {
        id: number;
        invoiceNumber: string;
        invoiceDate: string;
        customerName: string;
        revenueEgp: number;
        costEgp: number;
        itemsCount: number;
      }
    >();

    const itemMap = new Map<
      string,
      {
        title: string;
        itemType: string;
        quantity: number;
        revenueEgp: number;
        costEgp: number;
      }
    >();

    let totalRevenueEgp = 0;
    let totalCostEgp = 0;

    for (const row of invRes.rows) {
      const lineRev = Number(row.line_total || 0);
      const qty = Number(row.quantity || 1);
      const lineCost = Number(row.resolved_unit_cost || 0) * qty;

      totalRevenueEgp += lineRev;
      totalCostEgp += lineCost;

      const inv = invoiceMap.get(row.invoice_id) || {
        id: row.invoice_id,
        invoiceNumber: row.invoice_number,
        invoiceDate: row.invoice_date,
        customerName: row.customer_name || 'عميل',
        revenueEgp: Number(row.total_amount || 0),
        costEgp: 0,
        itemsCount: 0,
      };
      inv.costEgp += lineCost;
      inv.itemsCount += qty;
      invoiceMap.set(row.invoice_id, inv);

      const itemKey = `${row.item_type}:${row.item_title}`;
      const it = itemMap.get(itemKey) || {
        title: row.item_title,
        itemType: row.item_type,
        quantity: 0,
        revenueEgp: 0,
        costEgp: 0,
      };
      it.quantity += qty;
      it.revenueEgp += lineRev;
      it.costEgp += lineCost;
      itemMap.set(itemKey, it);
    }

    const netProfitEgp = Number((totalRevenueEgp - totalCostEgp).toFixed(2));
    const marginPct =
      totalRevenueEgp > 0 ? Number(((netProfitEgp / totalRevenueEgp) * 100).toFixed(1)) : 0;

    const invoices = Array.from(invoiceMap.values()).map((inv) => {
      const profitEgp = Number((inv.revenueEgp - inv.costEgp).toFixed(2));
      return {
        ...inv,
        revenueUsd: this.toUsdCeil(inv.revenueEgp, usdRate),
        costUsd: this.toUsdCeil(inv.costEgp, usdRate),
        profitEgp,
        profitUsd: this.toUsdCeil(profitEgp, usdRate),
        marginPct:
          inv.revenueEgp > 0 ? Number(((profitEgp / inv.revenueEgp) * 100).toFixed(1)) : 0,
      };
    });

    const topItems = Array.from(itemMap.values())
      .map((it) => {
        const profitEgp = Number((it.revenueEgp - it.costEgp).toFixed(2));
        return {
          ...it,
          revenueUsd: this.toUsdCeil(it.revenueEgp, usdRate),
          costUsd: this.toUsdCeil(it.costEgp, usdRate),
          profitEgp,
          profitUsd: this.toUsdCeil(profitEgp, usdRate),
          marginPct:
            it.revenueEgp > 0 ? Number(((profitEgp / it.revenueEgp) * 100).toFixed(1)) : 0,
        };
      })
      .sort((a, b) => b.profitEgp - a.profitEgp);

    // Catalog margin stats
    const catalogRows: {
      id: number;
      kind: 'product' | 'variant' | 'bundle';
      code: string | null;
      name: string;
      category: string | null;
      sellEgp: number;
      sellUsd: number;
      costEgp: number;
      costUsd: number;
      profitEgp: number;
      profitUsd: number;
      marginPct: number;
      costMode?: 'auto' | 'manual';
    }[] = [];

    for (const p of catalogData.products) {
      if (p.variants.length > 0) {
        for (const v of p.variants) {
          catalogRows.push({
            id: p.id,
            kind: 'variant',
            code: v.sku || p.productCode,
            name: `${p.name} — ${v.label}`,
            category: p.category,
            sellEgp: v.price,
            sellUsd: this.toUsdCeil(v.price, usdRate),
            costEgp: v.costPrice,
            costUsd: this.toUsdCeil(v.costPrice, usdRate),
            profitEgp: v.profit,
            profitUsd: v.profitUsd,
            marginPct: v.marginPct,
          });
        }
      } else {
        catalogRows.push({
          id: p.id,
          kind: 'product',
          code: p.productCode,
          name: p.name,
          category: p.category,
          sellEgp: p.basePrice,
          sellUsd: this.toUsdCeil(p.basePrice, usdRate),
          costEgp: p.costPrice,
          costUsd: this.toUsdCeil(p.costPrice, usdRate),
          profitEgp: p.profit,
          profitUsd: p.profitUsd,
          marginPct: p.marginPct,
        });
      }
    }

    for (const b of catalogData.bundles) {
      catalogRows.push({
        id: b.id,
        kind: 'bundle',
        code: b.bundleCode,
        name: b.name,
        category: b.category,
        sellEgp: b.bundlePrice,
        sellUsd: this.toUsdCeil(b.bundlePrice, usdRate),
        costEgp: b.costPrice,
        costUsd: this.toUsdCeil(b.costPrice, usdRate),
        profitEgp: b.profit,
        profitUsd: b.profitUsd,
        marginPct: b.marginPct,
        costMode: b.costMode,
      });
    }

    const missingCostCount = catalogRows.filter((r) => r.costEgp <= 0).length;
    const negativeMarginCount = catalogRows.filter(
      (r) => r.costEgp > 0 && r.profitEgp <= 0,
    ).length;

    return {
      period,
      usdRate,
      salesSummary: {
        invoicesCount: invoices.length,
        totalRevenueEgp: Number(totalRevenueEgp.toFixed(2)),
        totalRevenueUsd: this.toUsdCeil(totalRevenueEgp, usdRate),
        totalCostEgp: Number(totalCostEgp.toFixed(2)),
        totalCostUsd: this.toUsdCeil(totalCostEgp, usdRate),
        netProfitEgp,
        netProfitUsd: this.toUsdCeil(netProfitEgp, usdRate),
        marginPct,
      },
      catalogSummary: {
        totalItems: catalogRows.length,
        missingCostCount,
        negativeMarginCount,
      },
      invoices,
      topItems,
      catalogRows,
    };
  }

  async getInvoiceProfitDetail(invoiceId: number) {
    const usdRate = await this.getCurrentUsdRate();
    const invRes = await this.db.query<{
      id: number;
      invoice_number: string;
      invoice_date: string;
      status: string;
      total_amount: string;
      customer_name: string | null;
    }>(
      `SELECT si.id, si.invoice_number, si.invoice_date::text, si.status, si.total_amount::text, c.full_name AS customer_name
       FROM sales_invoices si
       LEFT JOIN customers c ON c.id = si.customer_id
       WHERE si.id = $1`,
      [invoiceId],
    );
    const inv = invRes.rows[0];
    if (!inv) throw new NotFoundException('الفاتورة غير موجودة');

    const itemsRes = await this.db.query<{
      id: number;
      item_title: string;
      item_type: string;
      item_sku: string | null;
      quantity: number;
      unit_price: string;
      line_total: string;
      resolved_unit_cost: string;
    }>(
      `SELECT
         sii.id,
         sii.item_title,
         sii.item_type,
         sii.item_sku,
         sii.quantity,
         sii.unit_price::text,
         sii.line_total::text,
         COALESCE(
           NULLIF(sii.cost_price, 0),
           NULLIF(pv.cost_price, 0),
           NULLIF(p.cost_price, 0),
           CASE
             WHEN bv.cost_mode = 'manual' AND bv.cost_price > 0 THEN bv.cost_price
             WHEN b.cost_mode = 'manual' AND b.cost_price > 0 THEN b.cost_price
             ELSE (
               SELECT SUM(COALESCE(NULLIF(pv2.cost_price, 0), p2.cost_price, 0) * bi.quantity)
               FROM product_bundle_items bi
               JOIN products p2 ON p2.id = bi.product_id
               LEFT JOIN product_variants pv2 ON pv2.id = bi.variant_id
               WHERE bi.bundle_id = sii.bundle_id
                 AND (sii.bundle_variant_id IS NULL OR bi.bundle_variant_id = sii.bundle_variant_id)
             )
           END,
           0
         )::text AS resolved_unit_cost
       FROM sales_invoice_items sii
       LEFT JOIN products p ON p.id = sii.product_id
       LEFT JOIN product_variants pv ON pv.id = sii.variant_id
       LEFT JOIN product_bundles b ON b.id = sii.bundle_id
       LEFT JOIN product_bundle_variants bv ON bv.id = sii.bundle_variant_id
       WHERE sii.invoice_id = $1
       ORDER BY sii.id ASC`,
      [invoiceId],
    );

    let totalCostEgp = 0;
    const items = itemsRes.rows.map((r) => {
      const qty = Number(r.quantity || 1);
      const unitSell = Number(r.unit_price || 0);
      const lineRev = Number(r.line_total || 0);
      const unitCost = Number(r.resolved_unit_cost || 0);
      const lineCost = Number((unitCost * qty).toFixed(2));
      totalCostEgp += lineCost;
      const lineProfit = Number((lineRev - lineCost).toFixed(2));
      return {
        id: r.id,
        title: r.item_title,
        itemType: r.item_type,
        sku: r.item_sku,
        quantity: qty,
        unitSellEgp: unitSell,
        unitCostEgp: unitCost,
        revenueEgp: lineRev,
        revenueUsd: this.toUsdCeil(lineRev, usdRate),
        costEgp: lineCost,
        costUsd: this.toUsdCeil(lineCost, usdRate),
        profitEgp: lineProfit,
        profitUsd: this.toUsdCeil(lineProfit, usdRate),
        marginPct: lineRev > 0 ? Number(((lineProfit / lineRev) * 100).toFixed(1)) : 0,
      };
    });

    const revenueEgp = Number(inv.total_amount || 0);
    const profitEgp = Number((revenueEgp - totalCostEgp).toFixed(2));
    return {
      usdRate,
      invoice: {
        id: inv.id,
        invoiceNumber: inv.invoice_number,
        invoiceDate: inv.invoice_date,
        status: inv.status,
        customerName: inv.customer_name || 'عميل',
        revenueEgp,
        revenueUsd: this.toUsdCeil(revenueEgp, usdRate),
        costEgp: Number(totalCostEgp.toFixed(2)),
        costUsd: this.toUsdCeil(totalCostEgp, usdRate),
        profitEgp,
        profitUsd: this.toUsdCeil(profitEgp, usdRate),
        marginPct: revenueEgp > 0 ? Number(((profitEgp / revenueEgp) * 100).toFixed(1)) : 0,
      },
      items,
    };
  }

  async listPurchases() {
    const res = await this.db.query<{
      id: number;
      purchase_number: string;
      supplier_id: number;
      supplier_name: string;
      warehouse_id: number | null;
      warehouse_name: string | null;
      purchase_date: string;
      total_amount: string;
      paid_amount: string;
      received_to_stock: boolean;
      notes: string | null;
      items_count: string;
    }>(
      `SELECT pi.*,
              s.name AS supplier_name,
              w.name AS warehouse_name,
              pi.purchase_date::text,
              (SELECT COUNT(*)::text FROM purchase_invoice_items pii WHERE pii.purchase_id = pi.id) AS items_count
       FROM purchase_invoices pi
       JOIN suppliers s ON s.id = pi.supplier_id
       LEFT JOIN warehouses w ON w.id = pi.warehouse_id
       ORDER BY pi.id DESC`,
    );
    return res.rows.map((r) => ({
      id: r.id,
      purchaseNumber: r.purchase_number,
      supplierId: r.supplier_id,
      supplierName: r.supplier_name,
      warehouseId: r.warehouse_id,
      warehouseName: r.warehouse_name,
      purchaseDate: r.purchase_date,
      totalAmount: Number(r.total_amount),
      paidAmount: Number(r.paid_amount),
      receivedToStock: r.received_to_stock,
      notes: r.notes,
      itemsCount: Number(r.items_count),
    }));
  }

  async createPurchase(
    dto: {
      supplierId: number;
      warehouseId?: number | null;
      purchaseDate?: string;
      paidAmount?: number;
      receiveToStock?: boolean;
      updateCostPrice?: boolean;
      notes?: string;
      items: {
        productId?: number | null;
        variantId?: number | null;
        itemTitle: string;
        quantity: number;
        unitCost: number;
      }[];
    },
    user: TokenPayload,
  ) {
    if (!dto.supplierId || !Array.isArray(dto.items) || dto.items.length === 0) {
      throw new BadRequestException('المورد وبنود فاتورة الشراء مطلوبة');
    }
    const year = new Date().getFullYear();
    const seqRes = await this.db.query<{ next_num: string }>(
      'SELECT COALESCE(MAX(id), 0) + 1 AS next_num FROM purchase_invoices',
    );
    const purchaseNumber = `PO-${year}-${String(Number(seqRes.rows[0].next_num)).padStart(4, '0')}`;

    const totalAmount = Number(
      dto.items
        .reduce(
          (s, it) => s + Math.max(1, Number(it.quantity || 1)) * Math.max(0, Number(it.unitCost || 0)),
          0,
        )
        .toFixed(2),
    );
    const warehouseId = dto.warehouseId ? Number(dto.warehouseId) : null;
    const willReceive = Boolean(warehouseId && dto.receiveToStock);

    const ins = await this.db.query<{ id: number }>(
      `INSERT INTO purchase_invoices (
         purchase_number, supplier_id, warehouse_id, purchase_date,
         total_amount, paid_amount, received_to_stock, notes, created_by_id
       )
       VALUES ($1, $2, $3, COALESCE($4::date, CURRENT_DATE), $5, $6, $7, $8, $9)
       RETURNING id`,
      [
        purchaseNumber,
        Number(dto.supplierId),
        warehouseId,
        dto.purchaseDate?.trim() || null,
        totalAmount,
        Math.max(0, Number(dto.paidAmount || 0)),
        willReceive,
        dto.notes?.trim() || null,
        user.sub,
      ],
    );
    const purchaseId = ins.rows[0].id;

    for (const item of dto.items) {
      const qty = Math.max(1, Math.round(Number(item.quantity || 1)));
      const unitCost = Math.max(0, Number(item.unitCost || 0));
      await this.db.query(
        `INSERT INTO purchase_invoice_items (purchase_id, product_id, variant_id, item_title, quantity, unit_cost, line_total)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          purchaseId,
          item.productId || null,
          item.variantId || null,
          item.itemTitle,
          qty,
          unitCost,
          Number((qty * unitCost).toFixed(2)),
        ],
      );

      if (willReceive && warehouseId && item.productId) {
        await this.adjustStock(
          {
            warehouseId,
            productId: item.productId,
            variantId: item.variantId || null,
            movementType: 'in',
            quantity: qty,
            notes: `توريد فاتورة مشتريات ${purchaseNumber}`,
          },
          user,
        );
      }

      if (dto.updateCostPrice && item.productId && unitCost > 0) {
        await this.updateProductCost(
          {
            productId: item.productId,
            variantId: item.variantId || null,
            costPrice: unitCost,
          },
          user,
        );
      }
    }

    return { id: purchaseId, purchaseNumber, totalAmount };
  }

  // ===================== STOCK TRANSFERS =====================
  async listTransfers() {
    const res = await this.db.query<{
      id: number;
      transfer_number: string;
      from_warehouse_id: number;
      from_warehouse_name: string;
      to_warehouse_id: number;
      to_warehouse_name: string;
      status: string;
      dispatched_by_name: string | null;
      dispatched_at: Date;
      received_by_name: string | null;
      received_at: Date | null;
      notes: string | null;
    }>(
      `SELECT st.*,
              wf.name AS from_warehouse_name,
              wt.name AS to_warehouse_name,
              ed.full_name AS dispatched_by_name,
              er.full_name AS received_by_name
       FROM stock_transfers st
       JOIN warehouses wf ON wf.id = st.from_warehouse_id
       JOIN warehouses wt ON wt.id = st.to_warehouse_id
       LEFT JOIN employees ed ON ed.id = st.dispatched_by_id
       LEFT JOIN employees er ON er.id = st.received_by_id
       ORDER BY st.id DESC`,
    );

    return Promise.all(
      res.rows.map(async (r) => {
        const itemsRes = await this.db.query<{
          id: number;
          product_id: number;
          variant_id: number | null;
          item_title: string;
          quantity: number;
        }>(
          'SELECT id, product_id, variant_id, item_title, quantity FROM stock_transfer_items WHERE transfer_id = $1 ORDER BY id ASC',
          [r.id],
        );
        return {
          id: r.id,
          transferNumber: r.transfer_number,
          fromWarehouseId: r.from_warehouse_id,
          fromWarehouseName: r.from_warehouse_name,
          toWarehouseId: r.to_warehouse_id,
          toWarehouseName: r.to_warehouse_name,
          status: r.status,
          dispatchedByName: r.dispatched_by_name,
          dispatchedAt: r.dispatched_at.toISOString(),
          receivedByName: r.received_by_name,
          receivedAt: r.received_at ? r.received_at.toISOString() : null,
          notes: r.notes,
          items: itemsRes.rows.map((it) => ({
            id: it.id,
            productId: it.product_id,
            variantId: it.variant_id,
            itemTitle: it.item_title,
            quantity: it.quantity,
          })),
        };
      }),
    );
  }

  async createTransfer(
    dto: {
      fromWarehouseId: number;
      toWarehouseId: number;
      notes?: string;
      items: {
        productId: number;
        variantId?: number | null;
        itemTitle: string;
        quantity: number;
      }[];
    },
    user: TokenPayload,
  ) {
    const fromId = Number(dto.fromWarehouseId);
    const toId = Number(dto.toWarehouseId);
    if (!fromId || !toId || fromId === toId) {
      throw new BadRequestException('يرجى اختيار مخزنين مختلفين للصرف والاستلام');
    }
    if (!Array.isArray(dto.items) || dto.items.length === 0) {
      throw new BadRequestException('يرجى إضافة صنف واحد على الأقل للتحويل');
    }

    const year = new Date().getFullYear();
    const seqRes = await this.db.query<{ next_num: string }>(
      'SELECT COALESCE(MAX(id), 0) + 1 AS next_num FROM stock_transfers',
    );
    const transferNumber = `TRF-${year}-${String(Number(seqRes.rows[0].next_num)).padStart(4, '0')}`;

    const ins = await this.db.query<{ id: number }>(
      `INSERT INTO stock_transfers (
         transfer_number, from_warehouse_id, to_warehouse_id, status, dispatched_by_id, notes
       )
       VALUES ($1, $2, $3, 'dispatched', $4, $5)
       RETURNING id`,
      [transferNumber, fromId, toId, user.sub, dto.notes?.trim() || null],
    );
    const transferId = ins.rows[0].id;

    for (const it of dto.items) {
      const qty = Math.max(1, Math.round(Number(it.quantity || 1)));
      await this.db.query(
        `INSERT INTO stock_transfer_items (transfer_id, product_id, variant_id, item_title, quantity)
         VALUES ($1, $2, $3, $4, $5)`,
        [transferId, it.productId, it.variantId || null, it.itemTitle, qty],
      );

      // Dispatch (إذن صرف) from source warehouse
      await this.adjustStock(
        {
          warehouseId: fromId,
          productId: it.productId,
          variantId: it.variantId || null,
          movementType: 'out',
          quantity: qty,
          notes: `إذن صرف تحويل ${transferNumber} إلى مخزن #${toId}`,
        },
        user,
      );
    }

    const toWhRes = await this.db.query<{ name: string; manager_id: number | null }>(
      'SELECT name, manager_id FROM warehouses WHERE id = $1',
      [toId],
    );
    const toWh = toWhRes.rows[0];

    await this.notifications.safeDispatch({
      recipientIds: toWh?.manager_id ? [toWh.manager_id] : [],
      roleKeys: ['production', 'gm'],
      excludeActorId: user.sub,
      actorId: user.sub,
      actorName: user.username,
      type: 'stock_transfer_dispatched',
      category: 'inventory',
      priority: 'high',
      title: `إذن صرف تحويل مخزني ${transferNumber}`,
      message: `تم صرف ${dto.items.length} صنف متجه إلى "${toWh?.name || `مخزن #${toId}`}" — يرجى تأكيد الاستلام عند الوصول`,
      actionUrl: '/inventory/transfers',
      entityType: 'stock_transfer',
      entityId: transferId,
    });

    return { id: transferId, transferNumber };
  }

  async receiveTransfer(transferId: number, user: TokenPayload) {
    const trRes = await this.db.query<{
      id: number;
      transfer_number: string;
      from_warehouse_id: number;
      to_warehouse_id: number;
      status: string;
      dispatched_by_id: number | null;
    }>('SELECT * FROM stock_transfers WHERE id = $1', [transferId]);
    const tr = trRes.rows[0];
    if (!tr) throw new NotFoundException('إذن التحويل غير موجود');
    if (tr.status === 'received') {
      throw new BadRequestException('تم استلام هذا التحويل مسبقاً');
    }

    const itemsRes = await this.db.query<{
      product_id: number;
      variant_id: number | null;
      quantity: number;
    }>('SELECT product_id, variant_id, quantity FROM stock_transfer_items WHERE transfer_id = $1', [
      transferId,
    ]);

    for (const it of itemsRes.rows) {
      // Receive (إذن استلام) into destination warehouse
      await this.adjustStock(
        {
          warehouseId: tr.to_warehouse_id,
          productId: it.product_id,
          variantId: it.variant_id,
          movementType: 'in',
          quantity: it.quantity,
          notes: `إذن استلام تحويل ${tr.transfer_number} من مخزن #${tr.from_warehouse_id}`,
        },
        user,
      );
    }

    await this.db.query(
      `UPDATE stock_transfers
       SET status = 'received', received_by_id = $1, received_at = NOW()
       WHERE id = $2`,
      [user.sub, transferId],
    );

    await this.notifications.safeDispatch({
      recipientIds: tr.dispatched_by_id ? [tr.dispatched_by_id] : [],
      roleKeys: ['production', 'gm'],
      excludeActorId: user.sub,
      actorId: user.sub,
      actorName: user.username,
      type: 'stock_transfer_received',
      category: 'inventory',
      priority: 'normal',
      title: `تم استلام التحويل ${tr.transfer_number}`,
      message: `تم تأكيد إذن الاستلام وإضافة الأرصدة إلى المخزن المستلم بنجاح`,
      actionUrl: '/inventory/transfers',
      entityType: 'stock_transfer',
      entityId: transferId,
    });

    return { received: true, id: transferId };
  }
}

import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomBytes } from 'crypto';
import { AuditService } from '../audit/audit.service';
import { type TokenPayload } from '../auth/auth.service';
import { DatabaseService } from '../database/database.service';

export interface ProductCategoryDto {
  id: number;
  name: string;
  codePrefix: string;
  description: string | null;
  productsCount: number;
  bundlesCount: number;
  variantsCount: number;
  createdAt: string;
}

export interface ProductVariantDto {
  id: number;
  productId: number;
  sku: string | null;
  color: string | null;
  leatherColor: string | null;
  lengthCm: number | null;
  widthCm: number | null;
  heightCm: number | null;
  price: number;
  costPrice?: number;
  imageUrl: string | null;
  imagePublicId: string | null;
  notes: string | null;
  createdAt: string;
}

export interface ProductDto {
  id: number;
  categoryId: number | null;
  productCode: string | null;
  name: string;
  category: string | null;
  basePrice: number | null;
  costPrice?: number;
  minCostPrice?: number | null;
  maxCostPrice?: number | null;
  imageUrl: string | null;
  imagePublicId: string | null;
  notes: string | null;
  publicToken?: string;
  qrScanCount?: number;
  variantsCount: number;
  minPrice: number | null;
  maxPrice: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface VariantInput {
  sku?: string;
  color?: string;
  leatherColor?: string;
  lengthCm?: number | string | null;
  widthCm?: number | string | null;
  heightCm?: number | string | null;
  price: number | string;
  costPrice?: number | string | null;
  imageUrl?: string;
  imagePublicId?: string;
  notes?: string;
}

export interface BundleItemInput {
  productId: number;
  variantId?: number | null;
  quantity?: number;
  notes?: string;
}

export interface BundleVariantInput {
  sku?: string;
  title: string;
  bundlePrice: number | string;
  costMode?: 'auto' | 'manual';
  costPrice?: number | string | null;
  imageUrl?: string;
  imagePublicId?: string;
  notes?: string;
  items?: BundleItemInput[];
}

export interface ProductBundleItemDto {
  id: number;
  bundleVariantId: number | null;
  productId: number;
  productCode: string | null;
  productName: string;
  productImageUrl: string | null;
  variantId: number | null;
  variantSku: string | null;
  color: string | null;
  leatherColor: string | null;
  lengthCm: number | null;
  widthCm: number | null;
  heightCm: number | null;
  variantImageUrl: string | null;
  unitPrice: number;
  unitCost?: number;
  quantity: number;
  subtotal: number;
  notes: string | null;
}

export interface ProductBundleVariantDto {
  id: number;
  bundleId: number;
  sku: string | null;
  title: string;
  bundlePrice: number;
  componentsTotalPrice: number;
  savings: number;
  costMode?: 'auto' | 'manual';
  costPrice?: number;
  autoCostPrice?: number;
  imageUrl: string | null;
  imagePublicId: string | null;
  notes: string | null;
  publicToken?: string;
  qrScanCount?: number;
  itemsCount: number;
  items: ProductBundleItemDto[];
  createdAt: string;
}

export interface ProductBundleDto {
  id: number;
  categoryId: number | null;
  bundleCode: string | null;
  name: string;
  category: string | null;
  bundlePrice: number;
  minPrice: number | null;
  maxPrice: number | null;
  variantsCount: number;
  componentsTotalPrice: number;
  savings: number;
  costMode?: 'auto' | 'manual';
  costPrice?: number;
  autoCostPrice?: number;
  imageUrl: string | null;
  imagePublicId: string | null;
  notes: string | null;
  publicToken?: string;
  qrScanCount?: number;
  itemsCount: number;
  createdAt: string;
  updatedAt: string;
}

@Injectable()
export class ProductsService {
  constructor(
    private readonly db: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  private normalizePrefix(raw: string): string {
    const clean = (raw || '')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '');
    if (clean.length < 2 || clean.length > 8) {
      throw new BadRequestException(
        'الكود الرئيسي للقسم يجب أن يكون من 2 إلى 8 أحرف أو أرقام إنجليزية (مثال: DSK)',
      );
    }
    return clean;
  }

  async findAllCategories(): Promise<ProductCategoryDto[]> {
    const res = await this.db.query<{
      id: number;
      name: string;
      code_prefix: string;
      description: string | null;
      products_count: string;
      bundles_count: string;
      variants_count: string;
      created_at: string;
    }>(`
      SELECT
        c.id, c.name, c.code_prefix, c.description, c.created_at,
        (SELECT COUNT(*) FROM products p WHERE p.category_id = c.id OR (p.category_id IS NULL AND p.category = c.name)) AS products_count,
        (SELECT COUNT(*) FROM product_bundles b WHERE b.category_id = c.id OR (b.category_id IS NULL AND b.category = c.name)) AS bundles_count,
        (SELECT COUNT(*) FROM product_variants v JOIN products p ON p.id = v.product_id WHERE p.category_id = c.id OR (p.category_id IS NULL AND p.category = c.name)) AS variants_count
      FROM product_categories c
      ORDER BY c.id ASC
    `);
    return res.rows.map((r) => ({
      id: r.id,
      name: r.name,
      codePrefix: r.code_prefix,
      description: r.description,
      productsCount: Number(r.products_count),
      bundlesCount: Number(r.bundles_count),
      variantsCount: Number(r.variants_count),
      createdAt: r.created_at,
    }));
  }

  async findOneCategory(catId: number) {
    const allCats = await this.findAllCategories();
    const cat = allCats.find((c) => c.id === catId);
    if (!cat) {
      throw new NotFoundException('القسم غير موجود');
    }

    const [products, bundles] = await Promise.all([
      this.findAll({ category: cat.name }),
      this.findAllBundles({ category: cat.name }),
    ]);

    const ratedProducts = products
      .map((p) => p.minPrice ?? p.basePrice)
      .filter((n): n is number => n !== null);
    const avgProductPrice = ratedProducts.length
      ? Math.round(
          ratedProducts.reduce((s, n) => s + n, 0) / ratedProducts.length,
        )
      : null;

    const avgBundlePrice = bundles.length
      ? Math.round(
          bundles.reduce((s, b) => s + b.bundlePrice, 0) / bundles.length,
        )
      : null;

    return {
      category: {
        ...cat,
        avgProductPrice,
        avgBundlePrice,
      },
      products,
      bundles,
    };
  }

  async createCategory(dto: {
    name: string;
    codePrefix: string;
    description?: string;
  }): Promise<ProductCategoryDto> {
    const name = dto.name?.trim();
    if (!name) {
      throw new BadRequestException('اسم القسم مطلوب');
    }
    const codePrefix = this.normalizePrefix(dto.codePrefix);
    try {
      const res = await this.db.query<{ id: number }>(
        `INSERT INTO product_categories (name, code_prefix, description)
         VALUES ($1, $2, $3)
         RETURNING id`,
        [name, codePrefix, dto.description?.trim() || null],
      );
      const all = await this.findAllCategories();
      return all.find((c) => c.id === res.rows[0].id)!;
    } catch (err: unknown) {
      if ((err as { code?: string })?.code === '23505') {
        throw new ConflictException('اسم القسم أو الكود الرئيسي مسجل بالفعل');
      }
      throw err;
    }
  }

  async updateCategory(
    id: number,
    dto: { name?: string; codePrefix?: string; description?: string },
  ): Promise<ProductCategoryDto> {
    const curRes = await this.db.query<{
      id: number;
      name: string;
      code_prefix: string;
      description: string | null;
    }>('SELECT * FROM product_categories WHERE id = $1', [id]);
    const cur = curRes.rows[0];
    if (!cur) {
      throw new NotFoundException('القسم غير موجود');
    }
    const nextName = dto.name?.trim() || cur.name;
    const nextPrefix =
      dto.codePrefix !== undefined
        ? this.normalizePrefix(dto.codePrefix)
        : cur.code_prefix;
    const nextDesc =
      dto.description !== undefined
        ? dto.description.trim() || null
        : cur.description;
    try {
      await this.db.query(
        `UPDATE product_categories
         SET name = $1, code_prefix = $2, description = $3
         WHERE id = $4`,
        [nextName, nextPrefix, nextDesc, id],
      );
      await this.db.query(
        'UPDATE products SET category = $1 WHERE category_id = $2',
        [nextName, id],
      );
      const all = await this.findAllCategories();
      return all.find((c) => c.id === id)!;
    } catch (err: unknown) {
      if ((err as { code?: string })?.code === '23505') {
        throw new ConflictException('اسم القسم أو الكود الرئيسي مسجل بالفعل');
      }
      throw err;
    }
  }

  async deleteCategory(id: number) {
    const catRes = await this.db.query<{ id: number; name: string }>(
      'SELECT id, name FROM product_categories WHERE id = $1',
      [id],
    );
    const cat = catRes.rows[0];
    if (!cat) {
      throw new NotFoundException('القسم غير موجود');
    }

    const [prodRes, bundleRes] = await Promise.all([
      this.db.query<{ name: string }>(
        `SELECT name FROM products
         WHERE category_id = $1 OR (category_id IS NULL AND category = $2)
         ORDER BY id ASC`,
        [id, cat.name],
      ),
      this.db.query<{ name: string }>(
        `SELECT name FROM product_bundles
         WHERE category_id = $1 OR (category_id IS NULL AND category = $2)
         ORDER BY id ASC`,
        [id, cat.name],
      ),
    ]);

    const pCount = prodRes.rows.length;
    const bCount = bundleRes.rows.length;
    if (pCount > 0 || bCount > 0) {
      const samples = [
        ...prodRes.rows.slice(0, 3).map((p) => p.name),
        ...bundleRes.rows.slice(0, 2).map((b) => b.name),
      ].join('، ');
      throw new ConflictException(
        `لا يمكن حذف القسم "${cat.name}" لوجود ${pCount} منتج و ${bCount} باكدج/طقم مرتبطة به (${samples}). انقلها لقسم آخر أو احذفها أولاً.`,
      );
    }

    await this.db.query('DELETE FROM product_categories WHERE id = $1', [id]);
    return { deleted: true, id };
  }

  private async resolveCategory(
    categoryId?: number | string | null,
    categoryName?: string,
  ): Promise<{ id: number | null; name: string | null; prefix: string }> {
    const cid = this.toNumOrNull(categoryId);
    if (cid) {
      const res = await this.db.query<{
        id: number;
        name: string;
        code_prefix: string;
      }>('SELECT id, name, code_prefix FROM product_categories WHERE id = $1', [
        cid,
      ]);
      if (res.rows[0]) {
        return {
          id: res.rows[0].id,
          name: res.rows[0].name,
          prefix: res.rows[0].code_prefix,
        };
      }
    }
    if (categoryName?.trim()) {
      const res = await this.db.query<{
        id: number;
        name: string;
        code_prefix: string;
      }>('SELECT id, name, code_prefix FROM product_categories WHERE name = $1', [
        categoryName.trim(),
      ]);
      if (res.rows[0]) {
        return {
          id: res.rows[0].id,
          name: res.rows[0].name,
          prefix: res.rows[0].code_prefix,
        };
      }
      return { id: null, name: categoryName.trim(), prefix: 'PRD' };
    }
    return { id: null, name: null, prefix: 'PRD' };
  }

  private async generateNextProductCode(prefix: string): Promise<string> {
    const res = await this.db.query<{ product_code: string }>(
      `SELECT product_code FROM products WHERE product_code LIKE $1`,
      [`${prefix}-%`],
    );
    let maxSeq = 0;
    const re = new RegExp(`^${prefix}-(\\d+)$`);
    for (const r of res.rows) {
      const m = r.product_code?.match(re);
      if (m) {
        const n = Number(m[1]);
        if (n > maxSeq) maxSeq = n;
      }
    }
    return `${prefix}-${String(maxSeq + 1).padStart(4, '0')}`;
  }

  private async generateNextVariantSku(
    productId: number,
    productCode: string,
  ): Promise<string> {
    const res = await this.db.query<{ sku: string | null }>(
      'SELECT sku FROM product_variants WHERE product_id = $1',
      [productId],
    );
    let maxSeq = res.rows.length;
    for (const r of res.rows) {
      const m = r.sku?.match(/-V(\d+)$/);
      if (m) {
        const n = Number(m[1]);
        if (n > maxSeq) maxSeq = n;
      }
    }
    return `${productCode}-V${String(maxSeq + 1).padStart(2, '0')}`;
  }

  private toNumOrNull(val: unknown): number | null {
    if (val === undefined || val === null || val === '') return null;
    const n = Number(val);
    return Number.isFinite(n) ? n : null;
  }

  private canViewCost(user?: TokenPayload): boolean {
    return user?.roleKey === 'gm' || user?.roleKey === 'production';
  }

  private mapVariant(
    v: {
      id: number;
      product_id: number;
      sku: string | null;
      color: string | null;
      leather_color: string | null;
      length_cm: string | null;
      width_cm: string | null;
      height_cm: string | null;
      price: string;
      cost_price?: string | null;
      image_url: string | null;
      image_public_id: string | null;
      notes: string | null;
      created_at: string;
    },
    includeCost = false,
  ): ProductVariantDto {
    return {
      id: v.id,
      productId: v.product_id,
      sku: v.sku,
      color: v.color,
      leatherColor: v.leather_color,
      lengthCm: v.length_cm !== null ? Number(v.length_cm) : null,
      widthCm: v.width_cm !== null ? Number(v.width_cm) : null,
      heightCm: v.height_cm !== null ? Number(v.height_cm) : null,
      price: Number(v.price),
      ...(includeCost ? { costPrice: Number(v.cost_price || 0) } : {}),
      imageUrl: v.image_url,
      imagePublicId: v.image_public_id,
      notes: v.notes,
      createdAt: v.created_at,
    };
  }

  async findAll(
    filters: { q?: string; category?: string },
    user?: TokenPayload,
  ): Promise<ProductDto[]> {
    const q = filters.q?.trim() || null;
    const category = filters.category?.trim() || null;
    const showCost = this.canViewCost(user);

    const res = await this.db.query<{
      id: number;
      category_id: number | null;
      product_code: string | null;
      name: string;
      category: string | null;
      base_price: string | null;
      cost_price: string;
      image_url: string | null;
      image_public_id: string | null;
      notes: string | null;
      variants_count: string;
      min_price: string | null;
      max_price: string | null;
      min_cost_price: string | null;
      max_cost_price: string | null;
      created_at: string;
      updated_at: string;
    }>(
      `SELECT
         p.id, p.category_id, p.product_code, p.name, p.category, p.base_price, p.cost_price,
         p.image_url, p.image_public_id, p.notes, p.created_at, p.updated_at,
         COUNT(v.id) AS variants_count,
         MIN(v.price) AS min_price,
         MAX(v.price) AS max_price,
         MIN(COALESCE(NULLIF(v.cost_price, 0), p.cost_price, 0)) AS min_cost_price,
         MAX(COALESCE(NULLIF(v.cost_price, 0), p.cost_price, 0)) AS max_cost_price
       FROM products p
       LEFT JOIN product_variants v ON v.product_id = p.id
       WHERE ($1::text IS NULL OR p.name ILIKE '%' || $1 || '%' OR p.product_code ILIKE '%' || $1 || '%' OR COALESCE(p.notes, '') ILIKE '%' || $1 || '%')
         AND ($2::text IS NULL OR p.category = $2)
       GROUP BY p.id
       ORDER BY p.id DESC`,
      [q, category],
    );

    return res.rows.map((r) => ({
      id: r.id,
      categoryId: r.category_id,
      productCode: r.product_code,
      name: r.name,
      category: r.category,
      basePrice: r.base_price !== null ? Number(r.base_price) : null,
      ...(showCost
        ? {
            costPrice: Number(r.cost_price || 0),
            minCostPrice: r.min_cost_price !== null ? Number(r.min_cost_price) : null,
            maxCostPrice: r.max_cost_price !== null ? Number(r.max_cost_price) : null,
          }
        : {}),
      imageUrl: r.image_url,
      imagePublicId: r.image_public_id,
      notes: r.notes,
      variantsCount: Number(r.variants_count),
      minPrice: r.min_price !== null ? Number(r.min_price) : null,
      maxPrice: r.max_price !== null ? Number(r.max_price) : null,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    }));
  }

  async findOne(
    id: number,
    user?: TokenPayload,
  ): Promise<{
    product: ProductDto;
    variants: ProductVariantDto[];
  }> {
    const showCost = this.canViewCost(user);
    const [pRes, vRes] = await Promise.all([
      this.db.query<{
        id: number;
        category_id: number | null;
        product_code: string | null;
        name: string;
        category: string | null;
        base_price: string | null;
        cost_price: string;
        image_url: string | null;
        image_public_id: string | null;
        notes: string | null;
        public_token: string | null;
        qr_scan_count: number;
        created_at: string;
        updated_at: string;
      }>('SELECT * FROM products WHERE id = $1', [id]),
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
        image_url: string | null;
        image_public_id: string | null;
        notes: string | null;
        created_at: string;
      }>('SELECT * FROM product_variants WHERE product_id = $1 ORDER BY id ASC', [id]),
    ]);

    const p = pRes.rows[0];
    if (!p) {
      throw new NotFoundException('المنتج غير موجود');
    }

    let publicToken = p.public_token;
    if (!publicToken) {
      publicToken = randomBytes(16).toString('base64url');
      await this.db.query('UPDATE products SET public_token = $1 WHERE id = $2', [
        publicToken,
        p.id,
      ]);
    }

    const variants = vRes.rows.map((v) => this.mapVariant(v, showCost));
    const prices = variants.map((v) => v.price);

    return {
      product: {
        id: p.id,
        categoryId: p.category_id,
        productCode: p.product_code,
        name: p.name,
        category: p.category,
        basePrice: p.base_price !== null ? Number(p.base_price) : null,
        ...(showCost ? { costPrice: Number(p.cost_price || 0) } : {}),
        imageUrl: p.image_url,
        imagePublicId: p.image_public_id,
        notes: p.notes,
        publicToken,
        qrScanCount: Number(p.qr_scan_count || 0),
        variantsCount: variants.length,
        minPrice: prices.length ? Math.min(...prices) : null,
        maxPrice: prices.length ? Math.max(...prices) : null,
        createdAt: p.created_at,
        updatedAt: p.updated_at,
      },
      variants,
    };
  }

  async create(
    dto: {
      name: string;
      categoryId?: number | string | null;
      category?: string;
      basePrice?: number | string | null;
      costPrice?: number | string | null;
      imageUrl?: string;
      imagePublicId?: string;
      notes?: string;
      variants?: VariantInput[];
    },
    user: TokenPayload,
  ) {
    const name = dto.name?.trim();
    if (!name) {
      throw new BadRequestException('اسم المنتج مطلوب');
    }

    const resolvedCat = await this.resolveCategory(dto.categoryId, dto.category);
    const code = await this.generateNextProductCode(resolvedCat.prefix);

    const basePrice = this.toNumOrNull(dto.basePrice);
    const costPrice = Math.max(0, Number(this.toNumOrNull(dto.costPrice) ?? 0));
    const ins = await this.db.query<{ id: number }>(
      `INSERT INTO products (category_id, product_code, name, category, base_price, cost_price, image_url, image_public_id, notes, created_by_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       RETURNING id`,
      [
        resolvedCat.id,
        code,
        name,
        resolvedCat.name,
        basePrice,
        costPrice,
        dto.imageUrl?.trim() || null,
        dto.imagePublicId?.trim() || null,
        dto.notes?.trim() || null,
        user.sub,
      ],
    );

    const productId = ins.rows[0].id;

    if (Array.isArray(dto.variants)) {
      for (const v of dto.variants) {
        const price = this.toNumOrNull(v.price);
        if (price === null || price < 0) continue;
        await this.addVariant(productId, v);
      }
    }

    return this.findOne(productId, user);
  }

  async update(
    id: number,
    dto: {
      name?: string;
      categoryId?: number | string | null;
      category?: string;
      basePrice?: number | string | null;
      costPrice?: number | string | null;
      imageUrl?: string;
      imagePublicId?: string;
      notes?: string;
    },
    user?: TokenPayload,
  ) {
    const existing = await this.findOne(id, user || ({ roleKey: 'gm' } as TokenPayload));
    const p = existing.product;

    let nextCategoryId = p.categoryId;
    let nextCategory = p.category;
    if (dto.categoryId !== undefined || dto.category !== undefined) {
      const resolved = await this.resolveCategory(dto.categoryId, dto.category);
      nextCategoryId = resolved.id;
      nextCategory = resolved.name;
    }

    const nextCostPrice =
      dto.costPrice !== undefined
        ? Math.max(0, Number(this.toNumOrNull(dto.costPrice) ?? 0))
        : Number(p.costPrice ?? 0);

    await this.db.query(
      `UPDATE products
       SET name = $1,
           category_id = $2,
           category = $3,
           base_price = $4,
           cost_price = $5,
           image_url = $6,
           image_public_id = $7,
           notes = $8,
           updated_at = NOW()
       WHERE id = $9`,
      [
        dto.name?.trim() || p.name,
        nextCategoryId,
        nextCategory,
        dto.basePrice !== undefined ? this.toNumOrNull(dto.basePrice) : p.basePrice,
        nextCostPrice,
        dto.imageUrl !== undefined ? dto.imageUrl.trim() || null : p.imageUrl,
        dto.imagePublicId !== undefined
          ? dto.imagePublicId.trim() || null
          : p.imagePublicId,
        dto.notes !== undefined ? dto.notes.trim() || null : p.notes,
        id,
      ],
    );

    const nextBasePrice =
      dto.basePrice !== undefined ? this.toNumOrNull(dto.basePrice) : p.basePrice;
    const updatedProduct = await this.findOne(id, user || ({ roleKey: 'gm' } as TokenPayload));
    if (Number(p.basePrice ?? 0) !== Number(nextBasePrice ?? 0)) {
      await this.audit.log({
        category: 'prices',
        action: 'price_update',
        entityType: 'product',
        entityId: id,
        entityLabel: updatedProduct.product.name,
        summary: `تعديل السعر الأساسي للمنتج "${updatedProduct.product.name}" من ${p.basePrice ?? 0} إلى ${nextBasePrice ?? 0}`,
        beforeData: { basePrice: p.basePrice },
        afterData: { basePrice: nextBasePrice },
      });
    }
    if (dto.costPrice !== undefined && Number(p.costPrice ?? 0) !== nextCostPrice) {
      await this.audit.log({
        actor: user,
        category: 'prices',
        action: 'cost_update',
        entityType: 'product',
        entityId: id,
        entityLabel: updatedProduct.product.name,
        summary: `تعديل سعر التوريد/التكلفة للمنتج "${updatedProduct.product.name}" من ${p.costPrice ?? 0} إلى ${nextCostPrice}`,
        beforeData: { costPrice: p.costPrice ?? 0 },
        afterData: { costPrice: nextCostPrice },
      });
    }
    return updatedProduct;
  }

  async remove(id: number) {
    const prodRes = await this.db.query<{ id: number; name: string }>(
      'SELECT id, name FROM products WHERE id = $1',
      [id],
    );
    const prod = prodRes.rows[0];
    if (!prod) {
      throw new NotFoundException('المنتج غير موجود');
    }

    const depRes = await this.db.query<{ name: string; bundle_code: string | null }>(
      `SELECT DISTINCT b.name, b.bundle_code
       FROM product_bundle_items bi
       JOIN product_bundles b ON b.id = bi.bundle_id
       WHERE bi.product_id = $1`,
      [id],
    );
    if (depRes.rows.length > 0) {
      const list = depRes.rows
        .slice(0, 4)
        .map((b) => (b.bundle_code ? `${b.name} (${b.bundle_code})` : b.name))
        .join('، ');
      throw new ConflictException(
        `لا يمكن حذف المنتج "${prod.name}" لأنه مستخدم داخل ${depRes.rows.length} باكدج/طقم: ${list}. أزل المنتج من تلك الأطقم أولاً.`,
      );
    }

    await this.db.query('DELETE FROM products WHERE id = $1', [id]);
    return { deleted: true, id };
  }

  async addVariant(productId: number, dto: VariantInput): Promise<ProductVariantDto> {
    const check = await this.db.query<{ id: number; product_code: string | null }>(
      'SELECT id, product_code FROM products WHERE id = $1',
      [productId],
    );
    if (check.rowCount === 0) {
      throw new NotFoundException('المنتج غير موجود');
    }
    const price = this.toNumOrNull(dto.price);
    if (price === null || price < 0) {
      throw new BadRequestException('سعر المتغير مطلوب ويجب أن يكون رقماً صالحاً');
    }

    const parentCode = check.rows[0].product_code || `PRD-${String(productId).padStart(4, '0')}`;
    const autoSku =
      dto.sku?.trim() || (await this.generateNextVariantSku(productId, parentCode));

    const costPrice = Math.max(0, Number(this.toNumOrNull(dto.costPrice) ?? 0));

    const res = await this.db.query<{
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
      image_url: string | null;
      image_public_id: string | null;
      notes: string | null;
      created_at: string;
    }>(
      `INSERT INTO product_variants (
         product_id, sku, color, leather_color, length_cm, width_cm, height_cm,
         price, cost_price, image_url, image_public_id, notes
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
       RETURNING *`,
      [
        productId,
        autoSku,
        dto.color?.trim() || null,
        dto.leatherColor?.trim() || null,
        this.toNumOrNull(dto.lengthCm),
        this.toNumOrNull(dto.widthCm),
        this.toNumOrNull(dto.heightCm),
        price,
        costPrice,
        dto.imageUrl?.trim() || null,
        dto.imagePublicId?.trim() || null,
        dto.notes?.trim() || null,
      ],
    );

    return this.mapVariant(res.rows[0], true);
  }

  async updateVariant(
    productId: number,
    variantId: number,
    dto: Partial<VariantInput>,
  ): Promise<ProductVariantDto> {
    const curRes = await this.db.query<{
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
      image_url: string | null;
      image_public_id: string | null;
      notes: string | null;
    }>('SELECT * FROM product_variants WHERE id = $1 AND product_id = $2', [
      variantId,
      productId,
    ]);
    const cur = curRes.rows[0];
    if (!cur) {
      throw new NotFoundException('المتغير غير موجود');
    }

    const nextPrice =
      dto.price !== undefined ? this.toNumOrNull(dto.price) : Number(cur.price);
    if (nextPrice === null || nextPrice < 0) {
      throw new BadRequestException('السعر غير صالح');
    }
    const nextCostPrice =
      dto.costPrice !== undefined
        ? Math.max(0, Number(this.toNumOrNull(dto.costPrice) ?? 0))
        : Number(cur.cost_price ?? 0);

    const upd = await this.db.query<{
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
      image_url: string | null;
      image_public_id: string | null;
      notes: string | null;
      created_at: string;
    }>(
      `UPDATE product_variants
       SET sku = $1,
           color = $2,
           leather_color = $3,
           length_cm = $4,
           width_cm = $5,
           height_cm = $6,
           price = $7,
           cost_price = $8,
           image_url = $9,
           image_public_id = $10,
           notes = $11
       WHERE id = $12 AND product_id = $13
       RETURNING *`,
      [
        dto.sku !== undefined ? dto.sku.trim() || null : cur.sku,
        dto.color !== undefined ? dto.color.trim() || null : cur.color,
        dto.leatherColor !== undefined
          ? dto.leatherColor.trim() || null
          : cur.leather_color,
        dto.lengthCm !== undefined
          ? this.toNumOrNull(dto.lengthCm)
          : this.toNumOrNull(cur.length_cm),
        dto.widthCm !== undefined
          ? this.toNumOrNull(dto.widthCm)
          : this.toNumOrNull(cur.width_cm),
        dto.heightCm !== undefined
          ? this.toNumOrNull(dto.heightCm)
          : this.toNumOrNull(cur.height_cm),
        nextPrice,
        nextCostPrice,
        dto.imageUrl !== undefined ? dto.imageUrl.trim() || null : cur.image_url,
        dto.imagePublicId !== undefined
          ? dto.imagePublicId.trim() || null
          : cur.image_public_id,
        dto.notes !== undefined ? dto.notes.trim() || null : cur.notes,
        variantId,
        productId,
      ],
    );

    const mapped = this.mapVariant(upd.rows[0], true);
    if (Number(cur.price) !== Number(nextPrice)) {
      await this.audit.log({
        category: 'prices',
        action: 'price_update',
        entityType: 'product_variant',
        entityId: variantId,
        entityLabel: mapped.sku || `متغير #${variantId}`,
        summary: `تعديل سعر المتغير ${mapped.sku || `#${variantId}`} من ${cur.price} إلى ${nextPrice}`,
        beforeData: { price: Number(cur.price), productId, variantId },
        afterData: { price: nextPrice, productId, variantId },
      });
    }
    if (dto.costPrice !== undefined && Number(cur.cost_price ?? 0) !== nextCostPrice) {
      await this.audit.log({
        category: 'prices',
        action: 'cost_update',
        entityType: 'product_variant',
        entityId: variantId,
        entityLabel: mapped.sku || `متغير #${variantId}`,
        summary: `تعديل سعر التوريد/التكلفة للمتغير ${mapped.sku || `#${variantId}`} من ${cur.cost_price ?? 0} إلى ${nextCostPrice}`,
        beforeData: { costPrice: Number(cur.cost_price ?? 0), productId, variantId },
        afterData: { costPrice: nextCostPrice, productId, variantId },
      });
    }
    return mapped;
  }

  async deleteVariant(productId: number, variantId: number) {
    const varRes = await this.db.query<{ id: number; sku: string | null }>(
      'SELECT id, sku FROM product_variants WHERE id = $1 AND product_id = $2',
      [variantId, productId],
    );
    if (!varRes.rows[0]) {
      throw new NotFoundException('المتغير غير موجود');
    }

    const depRes = await this.db.query<{ name: string; bundle_code: string | null }>(
      `SELECT DISTINCT b.name, b.bundle_code
       FROM product_bundle_items bi
       JOIN product_bundles b ON b.id = bi.bundle_id
       WHERE bi.variant_id = $1`,
      [variantId],
    );
    if (depRes.rows.length > 0) {
      const list = depRes.rows
        .slice(0, 4)
        .map((b) => (b.bundle_code ? `${b.name} (${b.bundle_code})` : b.name))
        .join('، ');
      throw new ConflictException(
        `لا يمكن حذف هذا المتغير (${varRes.rows[0].sku || `#${variantId}`}) لأنه مستخدم داخل ${depRes.rows.length} باكدج/طقم: ${list}. أزله من تلك الأطقم أولاً.`,
      );
    }

    await this.db.query(
      'DELETE FROM product_variants WHERE id = $1 AND product_id = $2',
      [variantId, productId],
    );
    return { deleted: true, id: variantId };
  }

  private async generateNextBundleCode(prefix: string): Promise<string> {
    const res = await this.db.query<{ bundle_code: string }>(
      `SELECT bundle_code FROM product_bundles WHERE bundle_code LIKE $1`,
      [`${prefix}-%`],
    );
    let maxSeq = 0;
    const re = new RegExp(`^${prefix}-(\\d+)$`);
    for (const r of res.rows) {
      const m = r.bundle_code?.match(re);
      if (m) {
        const n = Number(m[1]);
        if (n > maxSeq) maxSeq = n;
      }
    }
    return `${prefix}-${String(maxSeq + 1).padStart(4, '0')}`;
  }

  private async generateNextBundleVariantSku(
    bundleId: number,
    bundleCode: string,
  ): Promise<string> {
    const res = await this.db.query<{ sku: string | null }>(
      'SELECT sku FROM product_bundle_variants WHERE bundle_id = $1',
      [bundleId],
    );
    let maxSeq = res.rows.length;
    for (const r of res.rows) {
      const m = r.sku?.match(/-V(\d+)$/);
      if (m) {
        const n = Number(m[1]);
        if (n > maxSeq) maxSeq = n;
      }
    }
    return `${bundleCode}-V${String(maxSeq + 1).padStart(2, '0')}`;
  }

  async findAllBundles(
    filters: {
      q?: string;
      category?: string;
    },
    user?: TokenPayload,
  ): Promise<ProductBundleDto[]> {
    const q = filters.q?.trim() || null;
    const category = filters.category?.trim() || null;
    const showCost = this.canViewCost(user);

    const res = await this.db.query<{
      id: number;
      category_id: number | null;
      bundle_code: string | null;
      name: string;
      category: string | null;
      bundle_price: string;
      cost_mode: string | null;
      cost_price: string | null;
      min_price: string | null;
      max_price: string | null;
      variants_count: string;
      image_url: string | null;
      image_public_id: string | null;
      notes: string | null;
      items_count: string;
      components_total: string | null;
      auto_cost_total: string | null;
      created_at: string;
      updated_at: string;
    }>(
      `SELECT
         b.id, b.category_id, b.bundle_code, b.name, b.category, b.bundle_price,
         b.cost_mode, b.cost_price,
         b.image_url, b.image_public_id, b.notes, b.created_at, b.updated_at,
         (SELECT COUNT(*) FROM product_bundle_variants bv WHERE bv.bundle_id = b.id) AS variants_count,
         (SELECT MIN(bv.bundle_price) FROM product_bundle_variants bv WHERE bv.bundle_id = b.id) AS min_price,
         (SELECT MAX(bv.bundle_price) FROM product_bundle_variants bv WHERE bv.bundle_id = b.id) AS max_price,
         COALESCE((SELECT SUM(bi.quantity) FROM product_bundle_items bi WHERE bi.bundle_id = b.id), 0) AS items_count,
         COALESCE((
           SELECT SUM(COALESCE(v.price, p.base_price, 0) * bi.quantity)
           FROM product_bundle_items bi
           JOIN products p ON p.id = bi.product_id
           LEFT JOIN product_variants v ON v.id = bi.variant_id
           WHERE bi.bundle_id = b.id
         ), 0) AS components_total,
         COALESCE((
           SELECT SUM(COALESCE(NULLIF(v.cost_price, 0), p.cost_price, 0) * bi.quantity)
           FROM product_bundle_items bi
           JOIN products p ON p.id = bi.product_id
           LEFT JOIN product_variants v ON v.id = bi.variant_id
           WHERE bi.bundle_id = b.id
         ), 0) AS auto_cost_total
       FROM product_bundles b
       WHERE ($1::text IS NULL OR b.name ILIKE '%' || $1 || '%' OR b.bundle_code ILIKE '%' || $1 || '%' OR COALESCE(b.notes, '') ILIKE '%' || $1 || '%')
         AND ($2::text IS NULL OR b.category = $2)
       ORDER BY b.id DESC`,
      [q, category],
    );

    return res.rows.map((r) => {
      const bundlePrice = Number(r.bundle_price);
      const componentsTotalPrice = Number(r.components_total ?? 0);
      const costMode: 'auto' | 'manual' = r.cost_mode === 'manual' ? 'manual' : 'auto';
      const autoCostPrice = Number(r.auto_cost_total ?? 0);
      const costPrice = costMode === 'manual' ? Number(r.cost_price ?? 0) : autoCostPrice;
      return {
        id: r.id,
        categoryId: r.category_id,
        bundleCode: r.bundle_code,
        name: r.name,
        category: r.category,
        bundlePrice,
        minPrice: r.min_price !== null ? Number(r.min_price) : bundlePrice,
        maxPrice: r.max_price !== null ? Number(r.max_price) : bundlePrice,
        variantsCount: Number(r.variants_count),
        componentsTotalPrice,
        savings: Math.max(0, componentsTotalPrice - bundlePrice),
        ...(showCost
          ? {
              costMode,
              costPrice,
              autoCostPrice,
            }
          : {}),
        imageUrl: r.image_url,
        imagePublicId: r.image_public_id,
        notes: r.notes,
        itemsCount: Number(r.items_count),
        createdAt: r.created_at,
        updatedAt: r.updated_at,
      };
    });
  }

  async findOneBundle(
    bundleId: number,
    user?: TokenPayload,
  ): Promise<{
    bundle: ProductBundleDto;
    variants: ProductBundleVariantDto[];
    items: ProductBundleItemDto[];
  }> {
    const showCost = this.canViewCost(user);
    const [bRes, bvRes, itemsRes] = await Promise.all([
      this.db.query<{
        id: number;
        category_id: number | null;
        bundle_code: string | null;
        name: string;
        category: string | null;
        bundle_price: string;
        cost_mode: string | null;
        cost_price: string | null;
        image_url: string | null;
        image_public_id: string | null;
        notes: string | null;
        public_token: string | null;
        qr_scan_count: number;
        created_at: string;
        updated_at: string;
      }>('SELECT * FROM product_bundles WHERE id = $1', [bundleId]),
      this.db.query<{
        id: number;
        bundle_id: number;
        sku: string | null;
        title: string;
        bundle_price: string;
        cost_mode: string | null;
        cost_price: string | null;
        image_url: string | null;
        image_public_id: string | null;
        notes: string | null;
        created_at: string;
      }>('SELECT * FROM product_bundle_variants WHERE bundle_id = $1 ORDER BY id ASC', [
        bundleId,
      ]),
      this.db.query<{
        id: number;
        bundle_variant_id: number | null;
        product_id: number;
        product_code: string | null;
        product_name: string;
        product_image_url: string | null;
        variant_id: number | null;
        variant_sku: string | null;
        color: string | null;
        leather_color: string | null;
        length_cm: string | null;
        width_cm: string | null;
        height_cm: string | null;
        variant_image_url: string | null;
        unit_price: string;
        unit_cost: string;
        quantity: number;
        notes: string | null;
      }>(
        `SELECT
           bi.id, bi.bundle_variant_id, bi.product_id,
           p.product_code, p.name AS product_name, p.image_url AS product_image_url,
           bi.variant_id,
           v.sku AS variant_sku, v.color, v.leather_color,
           v.length_cm, v.width_cm, v.height_cm,
           v.image_url AS variant_image_url,
           COALESCE(v.price, p.base_price, 0) AS unit_price,
           COALESCE(NULLIF(v.cost_price, 0), p.cost_price, 0) AS unit_cost,
           bi.quantity, bi.notes
         FROM product_bundle_items bi
         JOIN products p ON p.id = bi.product_id
         LEFT JOIN product_variants v ON v.id = bi.variant_id
         WHERE bi.bundle_id = $1
         ORDER BY bi.id ASC`,
        [bundleId],
      ),
    ]);

    const b = bRes.rows[0];
    if (!b) {
      throw new NotFoundException('الباكدج / الطقم غير موجود');
    }

    const itemCostMap = new Map<number, number>();
    const allItems: ProductBundleItemDto[] = itemsRes.rows.map((r) => {
      const unitPrice = Number(r.unit_price);
      const unitCost = Number(r.unit_cost || 0);
      itemCostMap.set(r.id, unitCost);
      const quantity = Number(r.quantity);
      return {
        id: r.id,
        bundleVariantId: r.bundle_variant_id,
        productId: r.product_id,
        productCode: r.product_code,
        productName: r.product_name,
        productImageUrl: r.product_image_url,
        variantId: r.variant_id,
        variantSku: r.variant_sku,
        color: r.color,
        leatherColor: r.leather_color,
        lengthCm: r.length_cm !== null ? Number(r.length_cm) : null,
        widthCm: r.width_cm !== null ? Number(r.width_cm) : null,
        heightCm: r.height_cm !== null ? Number(r.height_cm) : null,
        variantImageUrl: r.variant_image_url,
        unitPrice,
        ...(showCost ? { unitCost } : {}),
        quantity,
        subtotal: unitPrice * quantity,
        notes: r.notes,
      };
    });

    const variants: ProductBundleVariantDto[] = bvRes.rows.map((bv) => {
      const vItems = allItems.filter((it) => it.bundleVariantId === bv.id);
      const vPrice = Number(bv.bundle_price);
      const vCompTotal = vItems.reduce((s, i) => s + i.subtotal, 0);
      const vAutoCost = vItems.reduce(
        (s, i) => s + (itemCostMap.get(i.id) || 0) * i.quantity,
        0,
      );
      const vCostMode: 'auto' | 'manual' = bv.cost_mode === 'manual' ? 'manual' : 'auto';
      const vCostPrice = vCostMode === 'manual' ? Number(bv.cost_price || 0) : vAutoCost;
      return {
        id: bv.id,
        bundleId: bv.bundle_id,
        sku: bv.sku,
        title: bv.title,
        bundlePrice: vPrice,
        componentsTotalPrice: vCompTotal,
        savings: Math.max(0, vCompTotal - vPrice),
        ...(showCost
          ? {
              costMode: vCostMode,
              costPrice: vCostPrice,
              autoCostPrice: vAutoCost,
            }
          : {}),
        imageUrl: bv.image_url,
        imagePublicId: bv.image_public_id,
        notes: bv.notes,
        itemsCount: vItems.reduce((s, i) => s + i.quantity, 0),
        items: vItems,
        createdAt: bv.created_at,
      };
    });

    const bundlePrice = variants.length
      ? Math.min(...variants.map((v) => v.bundlePrice))
      : Number(b.bundle_price);
    const prices = variants.map((v) => v.bundlePrice);
    const componentsTotalPrice = variants.length
      ? variants[0].componentsTotalPrice
      : allItems.reduce((s, i) => s + i.subtotal, 0);

    const bCostMode: 'auto' | 'manual' = b.cost_mode === 'manual' ? 'manual' : 'auto';
    const bAutoCost = variants.length
      ? (variants[0].autoCostPrice ?? 0)
      : allItems.reduce((s, i) => s + (itemCostMap.get(i.id) || 0) * i.quantity, 0);
    const bCostPrice = variants.length
      ? Math.min(...variants.map((v) => v.costPrice ?? 0))
      : bCostMode === 'manual'
        ? Number(b.cost_price || 0)
        : bAutoCost;

    let publicToken = (b as Record<string, any>).public_token as string | null;
    if (!publicToken) {
      publicToken = randomBytes(16).toString('base64url');
      await this.db.query(
        'UPDATE product_bundles SET public_token = $1 WHERE id = $2',
        [publicToken, b.id],
      );
    }

    return {
      bundle: {
        id: b.id,
        categoryId: b.category_id,
        bundleCode: b.bundle_code,
        name: b.name,
        category: b.category,
        bundlePrice,
        minPrice: prices.length ? Math.min(...prices) : bundlePrice,
        maxPrice: prices.length ? Math.max(...prices) : bundlePrice,
        variantsCount: variants.length,
        componentsTotalPrice,
        savings: Math.max(0, componentsTotalPrice - bundlePrice),
        ...(showCost
          ? {
              costMode: bCostMode,
              costPrice: bCostPrice,
              autoCostPrice: bAutoCost,
            }
          : {}),
        imageUrl: b.image_url,
        imagePublicId: b.image_public_id,
        notes: b.notes,
        publicToken,
        qrScanCount: Number((b as Record<string, any>).qr_scan_count || 0),
        itemsCount: allItems.reduce((s, i) => s + i.quantity, 0),
        createdAt: b.created_at,
        updatedAt: b.updated_at,
      } as ProductBundleDto & { publicToken: string; qrScanCount: number },
      variants,
      items: allItems,
    };
  }

  async addBundleVariant(bundleId: number, dto: BundleVariantInput) {
    const check = await this.db.query<{ id: number; bundle_code: string | null }>(
      'SELECT id, bundle_code FROM product_bundles WHERE id = $1',
      [bundleId],
    );
    if (check.rowCount === 0) {
      throw new NotFoundException('الباكدج / الطقم غير موجود');
    }
    const price = this.toNumOrNull(dto.bundlePrice);
    if (!dto.title?.trim() || price === null || price < 0) {
      throw new BadRequestException('اسم متغير الطقم وسعره مطلوبان');
    }
    const bundleCode = check.rows[0].bundle_code || `PKG-${String(bundleId).padStart(4, '0')}`;
    const sku =
      dto.sku?.trim() || (await this.generateNextBundleVariantSku(bundleId, bundleCode));

    const costMode: 'auto' | 'manual' = dto.costMode === 'manual' ? 'manual' : 'auto';
    const costPrice = Math.max(0, Number(this.toNumOrNull(dto.costPrice) ?? 0));

    const vRes = await this.db.query<{ id: number }>(
      `INSERT INTO product_bundle_variants (
         bundle_id, sku, title, bundle_price, cost_mode, cost_price, image_url, image_public_id, notes
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       RETURNING id`,
      [
        bundleId,
        sku,
        dto.title.trim(),
        price,
        costMode,
        costPrice,
        dto.imageUrl?.trim() || null,
        dto.imagePublicId?.trim() || null,
        dto.notes?.trim() || null,
      ],
    );
    const bvId = vRes.rows[0].id;

    if (Array.isArray(dto.items)) {
      for (const item of dto.items) {
        if (!item.productId) continue;
        await this.db.query(
          `INSERT INTO product_bundle_items (bundle_id, bundle_variant_id, product_id, variant_id, quantity, notes)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [
            bundleId,
            bvId,
            Number(item.productId),
            item.variantId ? Number(item.variantId) : null,
            Math.max(1, Number(item.quantity || 1)),
            item.notes?.trim() || null,
          ],
        );
      }
    }

    const updatedBundle = await this.findOneBundle(bundleId, { roleKey: 'gm' } as TokenPayload);
    return updatedBundle;
  }

  async updateBundleVariant(
    bundleId: number,
    variantId: number,
    dto: Partial<BundleVariantInput>,
  ) {
    const curRes = await this.db.query<{
      id: number;
      title: string;
      bundle_price: string;
      cost_mode: string | null;
      cost_price: string | null;
      image_url: string | null;
      image_public_id: string | null;
      notes: string | null;
    }>(
      'SELECT * FROM product_bundle_variants WHERE id = $1 AND bundle_id = $2',
      [variantId, bundleId],
    );
    const cur = curRes.rows[0];
    if (!cur) {
      throw new NotFoundException('متغير الطقم غير موجود');
    }
    const nextPrice =
      dto.bundlePrice !== undefined
        ? this.toNumOrNull(dto.bundlePrice)
        : Number(cur.bundle_price);
    if (nextPrice === null || nextPrice < 0) {
      throw new BadRequestException('السعر غير صالح');
    }
    const nextCostMode: 'auto' | 'manual' =
      dto.costMode !== undefined
        ? dto.costMode === 'manual'
          ? 'manual'
          : 'auto'
        : cur.cost_mode === 'manual'
          ? 'manual'
          : 'auto';
    const nextCostPrice =
      dto.costPrice !== undefined
        ? Math.max(0, Number(this.toNumOrNull(dto.costPrice) ?? 0))
        : Number(cur.cost_price ?? 0);

    await this.db.query(
      `UPDATE product_bundle_variants
       SET title = $1, bundle_price = $2, cost_mode = $3, cost_price = $4, image_url = $5, image_public_id = $6, notes = $7
       WHERE id = $8 AND bundle_id = $9`,
      [
        dto.title?.trim() || cur.title,
        nextPrice,
        nextCostMode,
        nextCostPrice,
        dto.imageUrl !== undefined ? dto.imageUrl.trim() || null : cur.image_url,
        dto.imagePublicId !== undefined
          ? dto.imagePublicId.trim() || null
          : cur.image_public_id,
        dto.notes !== undefined ? dto.notes.trim() || null : cur.notes,
        variantId,
        bundleId,
      ],
    );

    if (Array.isArray(dto.items)) {
      await this.db.query(
        'DELETE FROM product_bundle_items WHERE bundle_variant_id = $1',
        [variantId],
      );
      for (const item of dto.items) {
        if (!item.productId) continue;
        await this.db.query(
          `INSERT INTO product_bundle_items (bundle_id, bundle_variant_id, product_id, variant_id, quantity, notes)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [
            bundleId,
            variantId,
            Number(item.productId),
            item.variantId ? Number(item.variantId) : null,
            Math.max(1, Number(item.quantity || 1)),
            item.notes?.trim() || null,
          ],
        );
      }
    }

    const updatedBundle = await this.findOneBundle(bundleId, { roleKey: 'gm' } as TokenPayload);
    if (Number(cur.bundle_price) !== Number(nextPrice)) {
      await this.audit.log({
        category: 'prices',
        action: 'price_update',
        entityType: 'bundle_variant',
        entityId: variantId,
        entityLabel: `${updatedBundle.bundle.name} (${dto.title?.trim() || cur.title})`,
        summary: `تعديل سعر فئة الطقم "${dto.title?.trim() || cur.title}" من ${cur.bundle_price} إلى ${nextPrice}`,
        beforeData: { bundlePrice: Number(cur.bundle_price), bundleId, variantId },
        afterData: { bundlePrice: nextPrice, bundleId, variantId },
      });
    }
    return updatedBundle;
  }

  async deleteBundleVariant(bundleId: number, variantId: number) {
    const res = await this.db.query<{ id: number }>(
      'DELETE FROM product_bundle_variants WHERE id = $1 AND bundle_id = $2 RETURNING id',
      [variantId, bundleId],
    );
    if (res.rowCount === 0) {
      throw new NotFoundException('متغير الطقم غير موجود');
    }
    return { deleted: true, id: variantId };
  }

  async createBundle(
    dto: {
      name: string;
      categoryId?: number | string | null;
      category?: string;
      bundlePrice?: number | string;
      costMode?: 'auto' | 'manual';
      costPrice?: number | string | null;
      imageUrl?: string;
      imagePublicId?: string;
      notes?: string;
      items?: BundleItemInput[];
      variants?: BundleVariantInput[];
    },
    user: TokenPayload,
  ) {
    const name = dto.name?.trim();
    if (!name) {
      throw new BadRequestException('اسم الباكدج / الطقم مطلوب');
    }

    const bundleCostMode: 'auto' | 'manual' =
      dto.costMode === 'manual' ? 'manual' : 'auto';
    const bundleCostPrice = Math.max(
      0,
      Number(this.toNumOrNull(dto.costPrice) ?? 0),
    );

    const variantList: BundleVariantInput[] =
      Array.isArray(dto.variants) && dto.variants.length > 0
        ? dto.variants.map((v) => ({
            ...v,
            costMode: v.costMode ?? bundleCostMode,
            costPrice: v.costPrice !== undefined ? v.costPrice : bundleCostPrice,
          }))
        : [
            {
              title: 'النسخة الأساسية',
              bundlePrice: dto.bundlePrice ?? 0,
              costMode: bundleCostMode,
              costPrice: bundleCostPrice,
              items: dto.items || [],
            },
          ];

    const firstPrice = this.toNumOrNull(
      dto.bundlePrice ?? variantList[0]?.bundlePrice ?? 0,
    );
    if (firstPrice === null || firstPrice < 0) {
      throw new BadRequestException('سعر الباكدج غير صالح');
    }

    const resolvedCat = await this.resolveCategory(
      dto.categoryId,
      dto.category || 'أطقم مكاتب',
    );
    const prefix = resolvedCat.id ? resolvedCat.prefix : 'PKG';
    const bundleCode = await this.generateNextBundleCode(prefix);

    const ins = await this.db.query<{ id: number }>(
      `INSERT INTO product_bundles (
         category_id, bundle_code, name, category, bundle_price,
         cost_mode, cost_price, image_url, image_public_id, notes, created_by_id
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
       RETURNING id`,
      [
        resolvedCat.id,
        bundleCode,
        name,
        resolvedCat.name,
        firstPrice,
        bundleCostMode,
        bundleCostPrice,
        dto.imageUrl?.trim() || null,
        dto.imagePublicId?.trim() || null,
        dto.notes?.trim() || null,
        user.sub,
      ],
    );

    const bundleId = ins.rows[0].id;
    for (const v of variantList) {
      await this.addBundleVariant(bundleId, v);
    }

    return this.findOneBundle(bundleId, user);
  }

  async updateBundle(
    bundleId: number,
    dto: {
      name?: string;
      categoryId?: number | string | null;
      category?: string;
      bundlePrice?: number | string;
      costMode?: 'auto' | 'manual';
      costPrice?: number | string | null;
      imageUrl?: string;
      imagePublicId?: string;
      notes?: string;
      items?: BundleItemInput[];
      variants?: BundleVariantInput[];
    },
    user?: TokenPayload,
  ) {
    const existing = await this.findOneBundle(
      bundleId,
      user || ({ roleKey: 'gm' } as TokenPayload),
    );
    const b = existing.bundle;

    let nextCatId = b.categoryId;
    let nextCat = b.category;
    if (dto.categoryId !== undefined || dto.category !== undefined) {
      const resolved = await this.resolveCategory(dto.categoryId, dto.category);
      nextCatId = resolved.id;
      nextCat = resolved.name;
    }

    const nextPrice =
      dto.bundlePrice !== undefined
        ? this.toNumOrNull(dto.bundlePrice)
        : b.bundlePrice;
    if (nextPrice === null || nextPrice < 0) {
      throw new BadRequestException('سعر الباكدج غير صالح');
    }

    const nextCostMode: 'auto' | 'manual' =
      dto.costMode !== undefined
        ? dto.costMode === 'manual'
          ? 'manual'
          : 'auto'
        : b.costMode === 'manual'
          ? 'manual'
          : 'auto';
    const nextCostPrice =
      dto.costPrice !== undefined
        ? Math.max(0, Number(this.toNumOrNull(dto.costPrice) ?? 0))
        : Number(b.costPrice ?? 0);

    await this.db.query(
      `UPDATE product_bundles
       SET name = $1,
           category_id = $2,
           category = $3,
           bundle_price = $4,
           cost_mode = $5,
           cost_price = $6,
           image_url = $7,
           image_public_id = $8,
           notes = $9,
           updated_at = NOW()
       WHERE id = $10`,
      [
        dto.name?.trim() || b.name,
        nextCatId,
        nextCat,
        nextPrice,
        nextCostMode,
        nextCostPrice,
        dto.imageUrl !== undefined ? dto.imageUrl.trim() || null : b.imageUrl,
        dto.imagePublicId !== undefined
          ? dto.imagePublicId.trim() || null
          : b.imagePublicId,
        dto.notes !== undefined ? dto.notes.trim() || null : b.notes,
        bundleId,
      ],
    );

    if (Array.isArray(dto.variants)) {
      await this.db.query(
        'DELETE FROM product_bundle_variants WHERE bundle_id = $1',
        [bundleId],
      );
      for (const v of dto.variants) {
        await this.addBundleVariant(bundleId, v);
      }
    }

    const updatedBundle = await this.findOneBundle(
      bundleId,
      user || ({ roleKey: 'gm' } as TokenPayload),
    );
    if (Number(b.bundlePrice) !== Number(nextPrice)) {
      await this.audit.log({
        category: 'prices',
        action: 'price_update',
        entityType: 'bundle',
        entityId: bundleId,
        entityLabel: updatedBundle.bundle.name,
        summary: `تعديل سعر الطقم "${updatedBundle.bundle.name}" من ${b.bundlePrice} إلى ${nextPrice}`,
        beforeData: { bundlePrice: b.bundlePrice },
        afterData: { bundlePrice: nextPrice },
      });
    }
    return updatedBundle;
  }

  async deleteBundle(bundleId: number) {
    const res = await this.db.query<{ id: number; name: string; bundle_price: string }>(
      'DELETE FROM product_bundles WHERE id = $1 RETURNING id, name, bundle_price::text',
      [bundleId],
    );
    if (res.rowCount === 0) {
      throw new NotFoundException('الباكدج / الطقم غير موجود');
    }
    await this.audit.log({
      category: 'prices',
      action: 'delete',
      entityType: 'bundle',
      entityId: bundleId,
      entityLabel: res.rows[0].name,
      summary: `حذف الطقم "${res.rows[0].name}"`,
      beforeData: { name: res.rows[0].name, bundlePrice: Number(res.rows[0].bundle_price) },
      afterData: null,
    });
    return { deleted: true, id: bundleId };
  }

  // ===================== PUBLIC SHOWROOM QR CATALOG =====================
  private async recordRealQrScan(
    entityType: 'product' | 'bundle',
    entityId: number,
    visitorKey: string,
    variantSku?: string,
  ): Promise<number> {
    const cleanVisitor = (visitorKey || 'anonymous').slice(0, 128);
    const recent = await this.db.query<{ id: number }>(
      `SELECT id
       FROM qr_scan_logs
       WHERE entity_type = $1
         AND entity_id = $2
         AND visitor_key = $3
         AND scanned_at >= NOW() - INTERVAL '10 minutes'
       LIMIT 1`,
      [entityType, entityId, cleanVisitor],
    );

    if (recent.rows.length === 0) {
      await this.db.query(
        `INSERT INTO qr_scan_logs (entity_type, entity_id, variant_sku, visitor_key)
         VALUES ($1, $2, $3, $4)`,
        [entityType, entityId, variantSku || null, cleanVisitor],
      );
      const table = entityType === 'product' ? 'products' : 'product_bundles';
      const upd = await this.db.query<{ qr_scan_count: number }>(
        `UPDATE ${table} SET qr_scan_count = qr_scan_count + 1 WHERE id = $1 RETURNING qr_scan_count`,
        [entityId],
      );
      return Number(upd.rows[0]?.qr_scan_count || 0);
    }

    const table = entityType === 'product' ? 'products' : 'product_bundles';
    const cur = await this.db.query<{ qr_scan_count: number }>(
      `SELECT qr_scan_count FROM ${table} WHERE id = $1`,
      [entityId],
    );
    return Number(cur.rows[0]?.qr_scan_count || 0);
  }

  private async getPublicCompanyAndShowrooms() {
    const [compRes, srRes] = await Promise.all([
      this.db.query<{
        company_name: string;
        phone: string | null;
        address: string | null;
        email: string | null;
        website: string | null;
      }>('SELECT company_name, phone, address, email, website FROM company_profile LIMIT 1'),
      this.db.query<{
        id: number;
        name: string;
        address: string;
        phone: string | null;
        secondary_phone: string | null;
        location_url: string | null;
      }>('SELECT id, name, address, phone, secondary_phone, location_url FROM showrooms ORDER BY id ASC'),
    ]);

    return {
      company: compRes.rows[0]
        ? {
            companyName: compRes.rows[0].company_name,
            phone: compRes.rows[0].phone,
            address: compRes.rows[0].address,
            email: compRes.rows[0].email,
            website: compRes.rows[0].website,
          }
        : {
            companyName: 'شركة الطيب للأثاث المكتبي',
            phone: null,
            address: null,
            email: null,
            website: null,
          },
      showrooms: srRes.rows.map((s) => ({
        id: s.id,
        name: s.name,
        address: s.address,
        phone: s.phone,
        secondaryPhone: s.secondary_phone,
        locationUrl: s.location_url,
      })),
    };
  }

  async findPublicProduct(
    token: string,
    visitorKey: string,
    variantSku?: string,
  ) {
    const clean = token?.trim();
    if (!clean || clean.length < 12) {
      throw new NotFoundException('رابط المنتج غير صالح');
    }

    const res = await this.db.query<{ id: number }>(
      'SELECT id FROM products WHERE public_token = $1 LIMIT 1',
      [clean],
    );
    if (!res.rows[0]) {
      throw new NotFoundException('المنتج غير موجود');
    }

    const detail = await this.findOne(res.rows[0].id);
    const scanCount = await this.recordRealQrScan(
      'product',
      detail.product.id,
      visitorKey,
      variantSku,
    );

    const stockRes = await this.db.query<{ total_qty: string }>(
      `SELECT COALESCE(SUM(quantity), 0)::text AS total_qty
       FROM warehouse_stocks
       WHERE product_id = $1`,
      [detail.product.id],
    );
    const totalQty = Number(stockRes.rows[0]?.total_qty || 0);
    const availabilityLabel =
      totalQty > 3
        ? 'متوفر للتسليم الفوري'
        : totalQty > 0
          ? 'متوفر بكمية محدودة'
          : 'يُصنّع حسب الطلب';

    const { company, showrooms } = await this.getPublicCompanyAndShowrooms();

    return {
      product: {
        id: detail.product.id,
        productCode: detail.product.productCode,
        name: detail.product.name,
        category: detail.product.category,
        basePrice: detail.product.basePrice,
        imageUrl: detail.product.imageUrl,
        notes: detail.product.notes,
        qrScanCount: scanCount,
        availabilityLabel,
      },
      variants: detail.variants.map((v) => ({
        id: v.id,
        sku: v.sku,
        color: v.color,
        leatherColor: v.leatherColor,
        lengthCm: v.lengthCm,
        widthCm: v.widthCm,
        heightCm: v.heightCm,
        price: v.price,
        imageUrl: v.imageUrl,
        notes: v.notes,
      })),
      company,
      showrooms,
    };
  }

  async findPublicBundle(
    token: string,
    visitorKey: string,
    variantSku?: string,
  ) {
    const clean = token?.trim();
    if (!clean || clean.length < 12) {
      throw new NotFoundException('رابط الطقم غير صالح');
    }

    const res = await this.db.query<{ id: number }>(
      'SELECT id FROM product_bundles WHERE public_token = $1 LIMIT 1',
      [clean],
    );
    if (!res.rows[0]) {
      throw new NotFoundException('الطقم غير موجود');
    }

    const detail = await this.findOneBundle(res.rows[0].id);
    const scanCount = await this.recordRealQrScan(
      'bundle',
      detail.bundle.id,
      visitorKey,
      variantSku,
    );

    const { company, showrooms } = await this.getPublicCompanyAndShowrooms();

    return {
      bundle: {
        id: detail.bundle.id,
        bundleCode: detail.bundle.bundleCode,
        name: detail.bundle.name,
        category: detail.bundle.category,
        bundlePrice: detail.bundle.bundlePrice,
        minPrice: detail.bundle.minPrice,
        maxPrice: detail.bundle.maxPrice,
        componentsTotalPrice: detail.bundle.componentsTotalPrice,
        savings: detail.bundle.savings,
        imageUrl: detail.bundle.imageUrl,
        notes: detail.bundle.notes,
        qrScanCount: scanCount,
      },
      variants: detail.variants.map((v) => ({
        id: v.id,
        sku: v.sku,
        title: v.title,
        bundlePrice: v.bundlePrice,
        componentsTotalPrice: v.componentsTotalPrice,
        savings: v.savings,
        imageUrl: v.imageUrl,
        notes: v.notes,
        items: v.items.map((it) => ({
          id: it.id,
          productName: it.productName,
          productCode: it.productCode,
          variantSku: it.variantSku,
          color: it.color,
          leatherColor: it.leatherColor,
          lengthCm: it.lengthCm,
          widthCm: it.widthCm,
          heightCm: it.heightCm,
          imageUrl: it.variantImageUrl || it.productImageUrl,
          quantity: it.quantity,
        })),
      })),
      company,
      showrooms,
    };
  }

  async bulkImport(
    rows: {
      name: string;
      category?: string;
      basePrice?: number | string | null;
      costPrice?: number | string | null;
      notes?: string;
    }[],
    user: TokenPayload,
  ) {
    if (!Array.isArray(rows) || rows.length === 0) {
      throw new BadRequestException('ملف الاستيراد فارغ');
    }

    let importedCount = 0;
    const errors: { row: number; reason: string }[] = [];

    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      const name = r.name?.trim();
      if (!name) {
        errors.push({ row: i + 1, reason: 'اسم المنتج مفقود' });
        continue;
      }
      try {
        const created = await this.create(
          {
            name,
            category: r.category?.trim() || undefined,
            basePrice: r.basePrice ?? null,
            notes: r.notes?.trim() || undefined,
          },
          user,
        );
        const cost = this.toNumOrNull(r.costPrice);
        if (cost !== null && cost > 0) {
          await this.db.query(
            'UPDATE products SET cost_price = $1 WHERE id = $2',
            [cost, created.product.id],
          );
        }
        importedCount++;
      } catch (err) {
        errors.push({
          row: i + 1,
          reason: err instanceof Error ? err.message : 'خطأ في السطر',
        });
      }
    }

    await this.audit.log({
      actor: user,
      category: 'prices',
      action: 'bulk_import',
      entityType: 'product',
      entityLabel: `${importedCount} منتج`,
      summary: `استيراد جماعي لعدد ${importedCount} منتج من ملف Excel/CSV`,
    });

    return {
      importedCount,
      skippedCount: errors.length,
      errors: errors.slice(0, 20),
    };
  }
}

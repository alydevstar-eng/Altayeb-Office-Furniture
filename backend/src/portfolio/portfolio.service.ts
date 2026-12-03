import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { type TokenPayload } from '../auth/auth.service';
import { DatabaseService } from '../database/database.service';

export interface PortfolioMediaItem {
  url: string;
  publicId?: string | null;
  mediaType: 'image' | 'video';
  caption?: string | null;
}

export interface CreatePortfolioDto {
  title: string;
  description?: string;
  clientName?: string;
  location?: string;
  projectDate?: string;
  productId?: number | null;
  bundleId?: number | null;
  invoiceId?: number | null;
  mediaItems?: PortfolioMediaItem[];
  isFeatured?: boolean;
  isPublished?: boolean;
}

@Injectable()
export class PortfolioService {
  constructor(private readonly db: DatabaseService) {}

  private mapRow(r: {
    id: number;
    title: string;
    description: string | null;
    client_name: string | null;
    location: string | null;
    project_date: string | null;
    product_id: number | null;
    product_name: string | null;
    product_code: string | null;
    product_image: string | null;
    bundle_id: number | null;
    bundle_name: string | null;
    bundle_code: string | null;
    bundle_image: string | null;
    invoice_id: number | null;
    invoice_number: string | null;
    invoice_date: string | null;
    delivery_status: string | null;
    delivery_date: string | null;
    delivered_at: string | null;
    delivery_tracking_note: string | null;
    invoice_customer_name: string | null;
    invoice_total_amount: string | null;
    invoice_currency: string | null;
    media_items: PortfolioMediaItem[];
    is_featured: boolean;
    is_published: boolean;
    created_at: string;
    updated_at: string;
  }) {
    return {
      id: r.id,
      title: r.title,
      description: r.description,
      clientName: r.client_name,
      location: r.location,
      projectDate: r.project_date,
      productId: r.product_id,
      productName: r.product_name,
      productCode: r.product_code,
      productImageUrl: r.product_image,
      bundleId: r.bundle_id,
      bundleName: r.bundle_name,
      bundleCode: r.bundle_code,
      bundleImageUrl: r.bundle_image,
      invoiceId: r.invoice_id,
      invoiceNumber: r.invoice_number,
      invoiceDate: r.invoice_date,
      deliveryStatus: r.delivery_status,
      deliveryDate: r.delivery_date,
      deliveredAt: r.delivered_at,
      deliveryTrackingNote: r.delivery_tracking_note,
      invoiceCustomerName: r.invoice_customer_name,
      invoiceTotalAmount: r.invoice_total_amount ? Number(r.invoice_total_amount) : null,
      invoiceCurrency: r.invoice_currency,
      mediaItems: Array.isArray(r.media_items) ? r.media_items : [],
      isFeatured: r.is_featured,
      isPublished: r.is_published,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    };
  }

  private readonly BASE_SELECT = `
    SELECT
      pf.id, pf.title, pf.description, pf.client_name, pf.location,
      pf.project_date::text AS project_date,
      pf.product_id, p.name AS product_name, p.product_code, p.image_url AS product_image,
      pf.bundle_id, b.name AS bundle_name, b.bundle_code, b.image_url AS bundle_image,
      pf.invoice_id, si.invoice_number, si.invoice_date::text AS invoice_date,
      si.delivery_status, si.delivery_date::text AS delivery_date,
      si.delivered_at::text AS delivered_at, si.delivery_tracking_note,
      c.full_name AS invoice_customer_name,
      si.total_amount::text AS invoice_total_amount, si.currency AS invoice_currency,
      pf.media_items, pf.is_featured, pf.is_published,
      pf.created_at, pf.updated_at
    FROM portfolio_projects pf
    LEFT JOIN products p ON p.id = pf.product_id
    LEFT JOIN product_bundles b ON b.id = pf.bundle_id
    LEFT JOIN sales_invoices si ON si.id = pf.invoice_id
    LEFT JOIN customers c ON c.id = si.customer_id
  `;

  async findAll(filters: {
    q?: string;
    productId?: number;
    bundleId?: number;
    invoiceId?: number;
    featured?: boolean;
  }) {
    const q = filters.q?.trim() || null;
    const res = await this.db.query<Parameters<PortfolioService['mapRow']>[0]>(
      `${this.BASE_SELECT}
       WHERE ($1::text IS NULL OR pf.title ILIKE '%' || $1 || '%' OR COALESCE(pf.client_name, '') ILIKE '%' || $1 || '%' OR COALESCE(pf.location, '') ILIKE '%' || $1 || '%' OR COALESCE(p.name, '') ILIKE '%' || $1 || '%' OR COALESCE(b.name, '') ILIKE '%' || $1 || '%')
         AND ($2::int IS NULL OR pf.product_id = $2)
         AND ($3::int IS NULL OR pf.bundle_id = $3)
         AND ($4::int IS NULL OR pf.invoice_id = $4)
         AND ($5::boolean IS NULL OR pf.is_featured = $5)
       ORDER BY pf.is_featured DESC, pf.id DESC`,
      [
        q,
        filters.productId || null,
        filters.bundleId || null,
        filters.invoiceId || null,
        filters.featured ?? null,
      ],
    );
    return res.rows.map((r) => this.mapRow(r));
  }

  async findOne(id: number) {
    const res = await this.db.query<Parameters<PortfolioService['mapRow']>[0]>(
      `${this.BASE_SELECT} WHERE pf.id = $1`,
      [id],
    );
    const r = res.rows[0];
    if (!r) throw new NotFoundException('مشروع سابقة الأعمال غير موجود');
    return this.mapRow(r);
  }

  async create(dto: CreatePortfolioDto, user: TokenPayload) {
    const title = dto.title?.trim();
    if (!title) throw new BadRequestException('عنوان العمل / المشروع مطلوب');

    const projectDate =
      dto.projectDate && /^\d{4}-\d{2}-\d{2}$/.test(dto.projectDate)
        ? dto.projectDate
        : null;

    const ins = await this.db.query<{ id: number }>(
      `INSERT INTO portfolio_projects (
         title, description, client_name, location, project_date,
         product_id, bundle_id, invoice_id, media_items,
         is_featured, is_published, created_by_id
       )
       VALUES ($1, $2, $3, $4, $5::date, $6, $7, $8, $9::jsonb, $10, $11, $12)
       RETURNING id`,
      [
        title,
        dto.description?.trim() || null,
        dto.clientName?.trim() || null,
        dto.location?.trim() || null,
        projectDate,
        dto.productId ? Number(dto.productId) : null,
        dto.bundleId ? Number(dto.bundleId) : null,
        dto.invoiceId ? Number(dto.invoiceId) : null,
        JSON.stringify(Array.isArray(dto.mediaItems) ? dto.mediaItems : []),
        dto.isFeatured ?? false,
        dto.isPublished ?? true,
        user.sub,
      ],
    );

    return this.findOne(ins.rows[0].id);
  }

  async update(id: number, dto: Partial<CreatePortfolioDto>) {
    const cur = await this.findOne(id);
    const projectDate =
      dto.projectDate !== undefined
        ? /^\d{4}-\d{2}-\d{2}$/.test(dto.projectDate)
          ? dto.projectDate
          : null
        : cur.projectDate;

    await this.db.query(
      `UPDATE portfolio_projects
       SET title = $1,
           description = $2,
           client_name = $3,
           location = $4,
           project_date = $5::date,
           product_id = $6,
           bundle_id = $7,
           invoice_id = $8,
           media_items = $9::jsonb,
           is_featured = $10,
           is_published = $11,
           updated_at = NOW()
       WHERE id = $12`,
      [
        dto.title?.trim() || cur.title,
        dto.description !== undefined ? dto.description.trim() || null : cur.description,
        dto.clientName !== undefined ? dto.clientName.trim() || null : cur.clientName,
        dto.location !== undefined ? dto.location.trim() || null : cur.location,
        projectDate,
        dto.productId !== undefined ? (dto.productId ? Number(dto.productId) : null) : cur.productId,
        dto.bundleId !== undefined ? (dto.bundleId ? Number(dto.bundleId) : null) : cur.bundleId,
        dto.invoiceId !== undefined ? (dto.invoiceId ? Number(dto.invoiceId) : null) : cur.invoiceId,
        JSON.stringify(dto.mediaItems !== undefined ? dto.mediaItems : cur.mediaItems),
        dto.isFeatured ?? cur.isFeatured,
        dto.isPublished ?? cur.isPublished,
        id,
      ],
    );

    return this.findOne(id);
  }

  async remove(id: number) {
    await this.findOne(id);
    await this.db.query('DELETE FROM portfolio_projects WHERE id = $1', [id]);
    return { deleted: true, id };
  }
}

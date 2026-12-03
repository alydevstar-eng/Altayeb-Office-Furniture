import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { type TokenPayload } from '../auth/auth.service';
import { CloudinaryService } from '../cloudinary/cloudinary.service';
import { DatabaseService } from '../database/database.service';
import { NotificationsService } from '../notifications/notifications.service';

export interface CustomerPhoneDto {
  id?: number;
  phone: string;
  label: string;
}

export interface CustomerAddressDto {
  id?: number;
  address: string;
  label: string;
}

export interface CustomerDocumentDto {
  id: number;
  customerId: number;
  docType: string;
  title: string | null;
  url: string;
  publicId: string;
  format: string | null;
  createdAt: string;
}

export interface CustomerDto {
  id: number;
  customerCode: string | null;
  fullName: string;
  companyName: string | null;
  gender: 'male' | 'female' | null;
  phone: string;
  email: string | null;
  address: string | null;
  avatarUrl?: string | null;
  status: string;
  assignedSalesId: number;
  assignedSalesName: string;
  assignedSalesUsername: string;
  createdAt: string;
  updatedAt: string;
}

export interface CustomerNoteDto {
  id: number;
  customerId: number;
  authorId: number;
  authorName: string;
  authorUsername: string;
  note: string;
  createdAt: string;
}

export interface CreateCustomerInput {
  fullName: string;
  companyName?: string;
  gender?: 'male' | 'female' | null;
  phone?: string;
  phones?: Array<{ phone: string; label?: string }>;
  email?: string;
  address?: string;
  addresses?: Array<{ address: string; label?: string }>;
  avatarUrl?: string | null;
  status?: string;
  assignedSalesId?: number;
  documents?: Array<{
    docType: string;
    title?: string;
    url: string;
    publicId: string;
    format?: string;
  }>;
}

export interface UpdateCustomerInput {
  fullName?: string;
  companyName?: string;
  gender?: 'male' | 'female' | null;
  phone?: string;
  phones?: Array<{ phone: string; label?: string }>;
  email?: string;
  address?: string;
  addresses?: Array<{ address: string; label?: string }>;
  avatarUrl?: string | null;
  status?: string;
}

interface CustomerRow {
  id: number;
  customer_code: string | null;
  full_name: string;
  company_name: string | null;
  gender: string | null;
  phone: string;
  email: string | null;
  address: string | null;
  avatar_url?: string | null;
  status: string;
  assigned_sales_id: number;
  assigned_sales_name: string;
  assigned_sales_username: string;
  created_at: string;
  updated_at: string;
}

function toCustomerDto(r: CustomerRow): CustomerDto {
  return {
    id: r.id,
    customerCode: r.customer_code,
    fullName: r.full_name,
    companyName: r.company_name,
    gender: r.gender === 'male' || r.gender === 'female' ? r.gender : null,
    phone: r.phone,
    email: r.email,
    address: r.address,
    avatarUrl: r.avatar_url ?? null,
    status: r.status,
    assignedSalesId: r.assigned_sales_id,
    assignedSalesName: r.assigned_sales_name,
    assignedSalesUsername: r.assigned_sales_username,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

const BASE_SELECT = `
  SELECT
    c.id, c.customer_code, c.full_name, c.company_name, c.gender, c.phone, c.email, c.address, c.avatar_url, c.status,
    c.assigned_sales_id,
    e.full_name AS assigned_sales_name,
    e.username AS assigned_sales_username,
    c.created_at, c.updated_at
  FROM customers c
  JOIN employees e ON e.id = c.assigned_sales_id
`;

@Injectable()
export class CustomersService {
  constructor(
    private readonly db: DatabaseService,
    private readonly cloudinaryService: CloudinaryService,
    private readonly notifications: NotificationsService,
  ) {}

  private isManagerOrGm(user: TokenPayload): boolean {
    return user.roleKey === 'gm' || user.roleKey === 'sales_manager';
  }

  private normalizePhones(
    phones?: Array<{ phone: string; label?: string }>,
    fallbackPhone?: string,
  ): Array<{ phone: string; label: string }> {
    const raw =
      phones && phones.length > 0
        ? phones
        : fallbackPhone
          ? [{ phone: fallbackPhone, label: 'أساسي' }]
          : [];

    const seen = new Set<string>();
    const list: Array<{ phone: string; label: string }> = [];
    for (const item of raw) {
      const p = item.phone?.trim();
      if (!p || seen.has(p)) continue;
      seen.add(p);
      list.push({ phone: p, label: item.label?.trim() || 'أساسي' });
    }
    return list;
  }

  private normalizeAddresses(
    addresses?: Array<{ address: string; label?: string }>,
    fallbackAddress?: string,
  ): Array<{ address: string; label: string }> {
    const raw =
      addresses && addresses.length > 0
        ? addresses
        : fallbackAddress
          ? [{ address: fallbackAddress, label: 'رئيسي' }]
          : [];

    const list: Array<{ address: string; label: string }> = [];
    for (const item of raw) {
      const a = item.address?.trim();
      if (!a) continue;
      list.push({ address: a, label: item.label?.trim() || 'رئيسي' });
    }
    return list;
  }

  private async ensurePhonesUnique(
    phones: string[],
    excludeCustomerId?: number,
  ): Promise<void> {
    if (phones.length === 0) return;

    const dupPhones = await this.db.query<{
      phone: string;
      assigned_sales_name: string;
    }>(
      `SELECT p.phone, e.full_name AS assigned_sales_name
       FROM (
         SELECT id AS customer_id, phone, assigned_sales_id FROM customers
         UNION ALL
         SELECT cp.customer_id, cp.phone, c.assigned_sales_id
         FROM customer_phones cp
         JOIN customers c ON c.id = cp.customer_id
       ) p
       JOIN employees e ON e.id = p.assigned_sales_id
       WHERE p.phone = ANY($1)
         AND ($2::int IS NULL OR p.customer_id <> $2)
       LIMIT 1`,
      [phones, excludeCustomerId ?? null],
    );

    if (dupPhones.rows[0]) {
      throw new ConflictException(
        `رقم الهاتف "${dupPhones.rows[0].phone}" مسجل بالفعل لدى موظف المبيعات: ${dupPhones.rows[0].assigned_sales_name}`,
      );
    }
  }

  async findAll(user: TokenPayload, salesIdFilter?: number): Promise<CustomerDto[]> {
    if (!this.isManagerOrGm(user)) {
      const res = await this.db.query<CustomerRow>(
        `${BASE_SELECT} WHERE c.assigned_sales_id = $1 ORDER BY c.updated_at DESC`,
        [user.sub],
      );
      return res.rows.map(toCustomerDto);
    }

    if (salesIdFilter) {
      const res = await this.db.query<CustomerRow>(
        `${BASE_SELECT} WHERE c.assigned_sales_id = $1 ORDER BY c.updated_at DESC`,
        [salesIdFilter],
      );
      return res.rows.map(toCustomerDto);
    }

    const res = await this.db.query<CustomerRow>(
      `${BASE_SELECT} ORDER BY c.updated_at DESC`,
    );
    return res.rows.map(toCustomerDto);
  }

  async findSalesReps(): Promise<
    Array<{ id: number; fullName: string; username: string; role: string; roleKey: string }>
  > {
    const res = await this.db.query<{
      id: number;
      full_name: string;
      username: string;
      role: string;
      role_key: string;
    }>(
      `SELECT id, full_name, username, role, role_key
       FROM employees
       WHERE role_key IN ('sales', 'sales_manager', 'gm')
       ORDER BY id ASC`,
    );
    return res.rows.map((r) => ({
      id: r.id,
      fullName: r.full_name,
      username: r.username,
      role: r.role,
      roleKey: r.role_key,
    }));
  }

  async findOne(
    id: number,
    user: TokenPayload,
  ): Promise<{
    customer: CustomerDto;
    notes: CustomerNoteDto[];
    phones: CustomerPhoneDto[];
    addresses: CustomerAddressDto[];
    documents: CustomerDocumentDto[];
    financialSummary: {
      totalInvoiced: number;
      totalPaid: number;
      totalRemaining: number;
      invoicesCount: number;
      quotationsCount: number;
    };
    invoices: Array<{
      id: number;
      invoiceNumber: string;
      publicToken: string | null;
      invoiceDate: string;
      deliveryDate: string | null;
      deliveryStatus: string;
      status: string;
      totalAmount: number;
      paidAmount: number;
      remainingAmount: number;
    }>;
    quotations: Array<{
      id: number;
      quotationNumber: string;
      quotationDate: string;
      validUntil: string | null;
      status: string;
      totalAmount: number;
    }>;
  }> {
    const res = await this.db.query<CustomerRow>(
      `${BASE_SELECT} WHERE c.id = $1`,
      [id],
    );
    const row = res.rows[0];
    if (!row) {
      throw new NotFoundException('العميل غير موجود');
    }
    if (!this.isManagerOrGm(user) && row.assigned_sales_id !== user.sub) {
      throw new ForbiddenException('لا يمكنك معاينة عميل غير مسجل باسمك');
    }

    const [notesRes, phonesRes, addressesRes, docsRes, invRes, quotRes] =
      await Promise.all([
        this.db.query<{
          id: number;
          customer_id: number;
          author_id: number;
          author_name: string;
          author_username: string;
          note: string;
          created_at: string;
        }>(
          `SELECT n.id, n.customer_id, n.author_id,
                  e.full_name AS author_name, e.username AS author_username,
                  n.note, n.created_at
           FROM customer_notes n
           JOIN employees e ON e.id = n.author_id
           WHERE n.customer_id = $1
           ORDER BY n.created_at DESC`,
          [id],
        ),
        this.db.query<{ id: number; phone: string; label: string }>(
          'SELECT id, phone, label FROM customer_phones WHERE customer_id = $1 ORDER BY id ASC',
          [id],
        ),
        this.db.query<{ id: number; address: string; label: string }>(
          'SELECT id, address, label FROM customer_addresses WHERE customer_id = $1 ORDER BY id ASC',
          [id],
        ),
        this.db.query<{
          id: number;
          customer_id: number;
          doc_type: string;
          title: string | null;
          url: string;
          public_id: string;
          format: string | null;
          created_at: string;
        }>(
          `SELECT id, customer_id, doc_type, title, url, public_id, format, created_at
           FROM customer_documents
           WHERE customer_id = $1
           ORDER BY created_at DESC`,
          [id],
        ),
        this.db.query<{
          id: number;
          invoice_number: string;
          public_token: string | null;
          invoice_date: string;
          delivery_date: string | null;
          delivery_status: string;
          status: string;
          total_amount: string;
          paid_amount: string;
          remaining_amount: string;
        }>(
          `SELECT id, invoice_number, public_token, invoice_date, delivery_date,
                  delivery_status, status, total_amount, paid_amount, remaining_amount
           FROM sales_invoices
           WHERE customer_id = $1
           ORDER BY id DESC
           LIMIT 30`,
          [id],
        ),
        this.db.query<{
          id: number;
          quotation_number: string;
          quotation_date: string;
          valid_until: string | null;
          status: string;
          total_amount: string;
        }>(
          `SELECT id, quotation_number, quotation_date, valid_until, status, total_amount
           FROM quotations
           WHERE customer_id = $1
           ORDER BY id DESC
           LIMIT 30`,
          [id],
        ),
      ]);

    const phones =
      phonesRes.rows.length > 0
        ? phonesRes.rows
        : [{ phone: row.phone, label: 'أساسي' }];

    const addresses =
      addressesRes.rows.length > 0
        ? addressesRes.rows
        : row.address
          ? [{ address: row.address, label: 'رئيسي' }]
          : [];

    const invoices = invRes.rows.map((inv) => ({
      id: inv.id,
      invoiceNumber: inv.invoice_number,
      publicToken: inv.public_token,
      invoiceDate: inv.invoice_date,
      deliveryDate: inv.delivery_date,
      deliveryStatus: inv.delivery_status,
      status: inv.status,
      totalAmount: Number(inv.total_amount || 0),
      paidAmount: Number(inv.paid_amount || 0),
      remainingAmount: Number(inv.remaining_amount || 0),
    }));

    const quotations = quotRes.rows.map((q) => ({
      id: q.id,
      quotationNumber: q.quotation_number,
      quotationDate: q.quotation_date,
      validUntil: q.valid_until,
      status: q.status,
      totalAmount: Number(q.total_amount || 0),
    }));

    const activeInvoices = invoices.filter((i) => i.status !== 'cancelled');
    const financialSummary = {
      totalInvoiced: activeInvoices.reduce((s, i) => s + i.totalAmount, 0),
      totalPaid: activeInvoices.reduce((s, i) => s + i.paidAmount, 0),
      totalRemaining: activeInvoices.reduce((s, i) => s + i.remainingAmount, 0),
      invoicesCount: activeInvoices.length,
      quotationsCount: quotations.length,
    };

    return {
      customer: toCustomerDto(row),
      notes: notesRes.rows.map((n) => ({
        id: n.id,
        customerId: n.customer_id,
        authorId: n.author_id,
        authorName: n.author_name,
        authorUsername: n.author_username,
        note: n.note,
        createdAt: n.created_at,
      })),
      phones,
      addresses,
      documents: docsRes.rows.map((d) => ({
        id: d.id,
        customerId: d.customer_id,
        docType: d.doc_type,
        title: d.title,
        url: d.url,
        publicId: d.public_id,
        format: d.format,
        createdAt: d.created_at,
      })),
      financialSummary,
      invoices,
      quotations,
    };
  }

  async create(
    dto: CreateCustomerInput,
    user: TokenPayload,
  ): Promise<CustomerDto> {
    const fullName = dto.fullName?.trim();
    const phones = this.normalizePhones(dto.phones, dto.phone);
    const addresses = this.normalizeAddresses(dto.addresses, dto.address);

    if (!fullName || phones.length === 0) {
      throw new BadRequestException('اسم العميل ورقم هاتف واحد على الأقل مطلوبان');
    }

    await this.ensurePhonesUnique(phones.map((p) => p.phone));

    const assignedSalesId =
      this.isManagerOrGm(user) && dto.assignedSalesId
        ? Number(dto.assignedSalesId)
        : user.sub;

    const gender =
      dto.gender === 'male' || dto.gender === 'female' ? dto.gender : null;

    const inserted = await this.db.query<{ id: number }>(
      `INSERT INTO customers (full_name, company_name, gender, phone, email, address, status, assigned_sales_id, created_by_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       RETURNING id`,
      [
        fullName,
        dto.companyName?.trim() || null,
        gender,
        phones[0].phone,
        dto.email?.trim() || null,
        addresses[0]?.address || null,
        dto.status?.trim() || 'جديد',
        assignedSalesId,
        user.sub,
      ],
    );

    const customerId = inserted.rows[0].id;
    const customerCode = `C-${String(customerId).padStart(4, '0')}`;
    await this.db.query(
      'UPDATE customers SET customer_code = $1 WHERE id = $2',
      [customerCode, customerId],
    );

    for (const p of phones) {
      await this.db.query(
        'INSERT INTO customer_phones (customer_id, phone, label) VALUES ($1, $2, $3)',
        [customerId, p.phone, p.label],
      );
    }

    for (const a of addresses) {
      await this.db.query(
        'INSERT INTO customer_addresses (customer_id, address, label) VALUES ($1, $2, $3)',
        [customerId, a.address, a.label],
      );
    }

    if (dto.documents && dto.documents.length > 0) {
      for (const doc of dto.documents) {
        await this.db.query(
          `INSERT INTO customer_documents (customer_id, doc_type, title, url, public_id, format)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [
            customerId,
            doc.docType,
            doc.title?.trim() || null,
            doc.url,
            doc.publicId,
            doc.format || null,
          ],
        );
      }
    }

    const created = await this.db.query<CustomerRow>(
      `${BASE_SELECT} WHERE c.id = $1`,
      [customerId],
    );
    const createdDto = toCustomerDto(created.rows[0]);
    await this.notifications.safeDispatch({
      recipientIds: [createdDto.assignedSalesId],
      roleKeys: ['gm', 'sales_manager'],
      excludeActorId: user.sub,
      actorId: user.sub,
      actorName: user.username,
      type: 'customer_created',
      category: 'customers',
      priority: 'normal',
      title: `عميل جديد: ${createdDto.fullName}`,
      message: `تم تسجيل العميل ${createdDto.fullName} وتعيينه إلى ${createdDto.assignedSalesName}`,
      actionUrl: `/crm/customers/${customerId}`,
      entityType: 'customer',
      entityId: customerId,
    });
    return createdDto;
  }

  async update(
    id: number,
    dto: UpdateCustomerInput,
    user: TokenPayload,
  ): Promise<CustomerDto> {
    const existingRes = await this.db.query<CustomerRow>(
      `${BASE_SELECT} WHERE c.id = $1`,
      [id],
    );
    const existing = existingRes.rows[0];
    if (!existing) {
      throw new NotFoundException('العميل غير موجود');
    }
    if (!this.isManagerOrGm(user) && existing.assigned_sales_id !== user.sub) {
      throw new ForbiddenException('لا يمكنك تعديل عميل غير مسجل باسمك');
    }

    const hasPhonesUpdate = dto.phones !== undefined || dto.phone !== undefined;
    const phones = hasPhonesUpdate
      ? this.normalizePhones(dto.phones, dto.phone ?? existing.phone)
      : null;

    if (phones) {
      if (phones.length === 0) {
        throw new BadRequestException('يجب إدخال رقم هاتف واحد على الأقل');
      }
      await this.ensurePhonesUnique(
        phones.map((p) => p.phone),
        id,
      );
    }

    const hasAddressesUpdate =
      dto.addresses !== undefined || dto.address !== undefined;
    const addresses = hasAddressesUpdate
      ? this.normalizeAddresses(dto.addresses, dto.address)
      : null;

    const primaryPhone = phones ? phones[0].phone : existing.phone;
    const primaryAddress = addresses
      ? addresses[0]?.address || null
      : existing.address;

    const nextGender =
      dto.gender !== undefined
        ? dto.gender === 'male' || dto.gender === 'female'
          ? dto.gender
          : null
        : existing.gender;

    await this.db.query(
      `UPDATE customers
       SET full_name = $1,
           company_name = $2,
           gender = $3,
           phone = $4,
           email = $5,
           address = $6,
           status = $7,
           avatar_url = $8,
           updated_at = NOW()
       WHERE id = $9`,
      [
        dto.fullName?.trim() || existing.full_name,
        dto.companyName !== undefined
          ? dto.companyName.trim() || null
          : existing.company_name,
        nextGender,
        primaryPhone,
        dto.email !== undefined ? dto.email.trim() || null : existing.email,
        primaryAddress,
        dto.status?.trim() || existing.status,
        dto.avatarUrl !== undefined
          ? dto.avatarUrl?.trim() || null
          : existing.avatar_url ?? null,
        id,
      ],
    );

    if (phones) {
      await this.db.query('DELETE FROM customer_phones WHERE customer_id = $1', [
        id,
      ]);
      for (const p of phones) {
        await this.db.query(
          'INSERT INTO customer_phones (customer_id, phone, label) VALUES ($1, $2, $3)',
          [id, p.phone, p.label],
        );
      }
    }

    if (addresses) {
      await this.db.query(
        'DELETE FROM customer_addresses WHERE customer_id = $1',
        [id],
      );
      for (const a of addresses) {
        await this.db.query(
          'INSERT INTO customer_addresses (customer_id, address, label) VALUES ($1, $2, $3)',
          [id, a.address, a.label],
        );
      }
    }

    const updated = await this.db.query<CustomerRow>(
      `${BASE_SELECT} WHERE c.id = $1`,
      [id],
    );
    return toCustomerDto(updated.rows[0]);
  }

  async addDocument(
    customerId: number,
    dto: {
      docType: string;
      title?: string;
      url: string;
      publicId: string;
      format?: string;
    },
    user: TokenPayload,
  ): Promise<CustomerDocumentDto> {
    const existingRes = await this.db.query<{
      id: number;
      assigned_sales_id: number;
    }>('SELECT id, assigned_sales_id FROM customers WHERE id = $1', [
      customerId,
    ]);
    const existing = existingRes.rows[0];
    if (!existing) {
      throw new NotFoundException('العميل غير موجود');
    }
    if (!this.isManagerOrGm(user) && existing.assigned_sales_id !== user.sub) {
      throw new ForbiddenException('لا يمكنك إضافة مستند لعميل غير مسجل باسمك');
    }
    if (!dto.docType?.trim() || !dto.url?.trim() || !dto.publicId?.trim()) {
      throw new BadRequestException('نوع المستند والملف مطلوبان');
    }

    const res = await this.db.query<{
      id: number;
      customer_id: number;
      doc_type: string;
      title: string | null;
      url: string;
      public_id: string;
      format: string | null;
      created_at: string;
    }>(
      `INSERT INTO customer_documents (customer_id, doc_type, title, url, public_id, format)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id, customer_id, doc_type, title, url, public_id, format, created_at`,
      [
        customerId,
        dto.docType.trim(),
        dto.title?.trim() || null,
        dto.url,
        dto.publicId,
        dto.format || null,
      ],
    );

    await this.db.query(
      'UPDATE customers SET updated_at = NOW() WHERE id = $1',
      [customerId],
    );

    const d = res.rows[0];
    return {
      id: d.id,
      customerId: d.customer_id,
      docType: d.doc_type,
      title: d.title,
      url: d.url,
      publicId: d.public_id,
      format: d.format,
      createdAt: d.created_at,
    };
  }

  async removeDocument(
    customerId: number,
    docId: number,
    user: TokenPayload,
  ): Promise<{ deleted: boolean; id: number }> {
    const existingRes = await this.db.query<{
      id: number;
      assigned_sales_id: number;
    }>('SELECT id, assigned_sales_id FROM customers WHERE id = $1', [
      customerId,
    ]);
    const existing = existingRes.rows[0];
    if (!existing) {
      throw new NotFoundException('العميل غير موجود');
    }
    if (!this.isManagerOrGm(user) && existing.assigned_sales_id !== user.sub) {
      throw new ForbiddenException('لا يمكنك حذف مستند لعميل غير مسجل باسمك');
    }

    const docRes = await this.db.query<{ id: number; public_id: string }>(
      'DELETE FROM customer_documents WHERE id = $1 AND customer_id = $2 RETURNING id, public_id',
      [docId, customerId],
    );
    if (docRes.rowCount === 0) {
      throw new NotFoundException('المستند غير موجود');
    }

    await this.cloudinaryService
      .deleteImage(docRes.rows[0].public_id)
      .catch(() => undefined);

    return { deleted: true, id: docId };
  }

  async remove(
    id: number,
    user: TokenPayload,
  ): Promise<{ deleted: boolean; id: number }> {
    const existingRes = await this.db.query<{
      id: number;
      assigned_sales_id: number;
    }>('SELECT id, assigned_sales_id FROM customers WHERE id = $1', [id]);
    const existing = existingRes.rows[0];
    if (!existing) {
      throw new NotFoundException('العميل غير موجود');
    }
    if (!this.isManagerOrGm(user) && existing.assigned_sales_id !== user.sub) {
      throw new ForbiddenException('لا يمكنك حذف عميل غير مسجل باسمك');
    }

    const docsRes = await this.db.query<{ public_id: string }>(
      'SELECT public_id FROM customer_documents WHERE customer_id = $1',
      [id],
    );

    await this.db.query('DELETE FROM customers WHERE id = $1', [id]);

    for (const d of docsRes.rows) {
      await this.cloudinaryService
        .deleteImage(d.public_id)
        .catch(() => undefined);
    }

    return { deleted: true, id };
  }

  async addNote(
    customerId: number,
    noteText: string,
    user: TokenPayload,
  ): Promise<CustomerNoteDto> {
    const trimmed = noteText?.trim();
    if (!trimmed) {
      throw new BadRequestException('نص الملاحظة مطلوب');
    }

    const existingRes = await this.db.query<{
      id: number;
      assigned_sales_id: number;
    }>('SELECT id, assigned_sales_id FROM customers WHERE id = $1', [
      customerId,
    ]);
    const existing = existingRes.rows[0];
    if (!existing) {
      throw new NotFoundException('العميل غير موجود');
    }
    if (!this.isManagerOrGm(user) && existing.assigned_sales_id !== user.sub) {
      throw new ForbiddenException('لا يمكنك إضافة ملاحظة لعميل غير مسجل باسمك');
    }

    const ins = await this.db.query<{ id: number; created_at: string }>(
      `INSERT INTO customer_notes (customer_id, author_id, note)
       VALUES ($1, $2, $3)
       RETURNING id, created_at`,
      [customerId, user.sub, trimmed],
    );

    await this.db.query(
      'UPDATE customers SET updated_at = NOW() WHERE id = $1',
      [customerId],
    );

    const authorRes = await this.db.query<{
      full_name: string;
      username: string;
    }>('SELECT full_name, username FROM employees WHERE id = $1', [user.sub]);

    return {
      id: ins.rows[0].id,
      customerId,
      authorId: user.sub,
      authorName: authorRes.rows[0]?.full_name || user.username,
      authorUsername: authorRes.rows[0]?.username || user.username,
      note: trimmed,
      createdAt: ins.rows[0].created_at,
    };
  }

  async transferCustomer(
    customerId: number,
    targetSalesId: number,
    managerUser: TokenPayload,
  ): Promise<CustomerDto> {
    const existingRes = await this.db.query<CustomerRow>(
      `${BASE_SELECT} WHERE c.id = $1`,
      [customerId],
    );
    const existing = existingRes.rows[0];
    if (!existing) {
      throw new NotFoundException('العميل غير موجود');
    }

    const targetRes = await this.db.query<{
      id: number;
      full_name: string;
      role_key: string;
    }>('SELECT id, full_name, role_key FROM employees WHERE id = $1', [
      targetSalesId,
    ]);
    const target = targetRes.rows[0];
    if (!target || !['sales', 'sales_manager', 'gm'].includes(target.role_key)) {
      throw new BadRequestException('الموظف المستهدف غير مؤهل لاستلام العملاء');
    }

    if (existing.assigned_sales_id === target.id) {
      throw new BadRequestException('العميل مسجل بالفعل لدى هذا الموظف');
    }

    await this.db.query(
      `UPDATE customers
       SET assigned_sales_id = $1, updated_at = NOW()
       WHERE id = $2`,
      [target.id, customerId],
    );

    await this.db.query(
      `INSERT INTO customer_notes (customer_id, author_id, note)
       VALUES ($1, $2, $3)`,
      [
        customerId,
        managerUser.sub,
        `تم نقل العميل من "${existing.assigned_sales_name}" إلى "${target.full_name}"`,
      ],
    );

    const updated = await this.db.query<CustomerRow>(
      `${BASE_SELECT} WHERE c.id = $1`,
      [customerId],
    );
    const updatedDto = toCustomerDto(updated.rows[0]);
    await this.notifications.safeDispatch({
      recipientIds: [target.id],
      excludeActorId: managerUser.sub,
      actorId: managerUser.sub,
      actorName: managerUser.username,
      type: 'customer_transferred_in',
      category: 'customers',
      priority: 'high',
      title: `تم تحويل عميل إليك: ${updatedDto.fullName}`,
      message: `تم نقل العميل "${updatedDto.fullName}" من "${existing.assigned_sales_name}" إلى عهدتك`,
      actionUrl: `/crm/customers/${customerId}`,
      entityType: 'customer',
      entityId: customerId,
    });
    await this.notifications.safeDispatch({
      recipientIds: [existing.assigned_sales_id],
      roleKeys: ['gm', 'sales_manager'],
      excludeActorId: managerUser.sub,
      actorId: managerUser.sub,
      actorName: managerUser.username,
      type: 'customer_transferred',
      category: 'customers',
      priority: 'normal',
      title: `نقل عميل: ${updatedDto.fullName}`,
      message: `تم نقل العميل "${updatedDto.fullName}" من "${existing.assigned_sales_name}" إلى "${target.full_name}"`,
      actionUrl: `/crm/customers/${customerId}`,
      entityType: 'customer',
      entityId: customerId,
    });
    return updatedDto;
  }

  async getAnalyticsSummary(dateStr?: string) {
    const targetDate =
      dateStr && /^\d{4}-\d{2}-\d{2}$/.test(dateStr) ? dateStr : null;

    const [salesPerf, dailyAdded, dailyUpdated, dailyNotes, dailyDocs, finRes, purRes] =
      await Promise.all([
        this.db.query<{
          sales_id: number;
          full_name: string;
          username: string;
          role: string;
          role_key: string;
          total_customers: string;
          new_count: string;
          followup_count: string;
          contracted_count: string;
          postponed_count: string;
          notes_count: string;
        }>(`
          SELECT
            e.id AS sales_id,
            e.full_name,
            e.username,
            e.role,
            e.role_key,
            COUNT(DISTINCT c.id) AS total_customers,
            COUNT(DISTINCT c.id) FILTER (WHERE c.status = 'جديد') AS new_count,
            COUNT(DISTINCT c.id) FILTER (WHERE c.status = 'قيد المتابعة') AS followup_count,
            COUNT(DISTINCT c.id) FILTER (WHERE c.status = 'تم التعاقد') AS contracted_count,
            COUNT(DISTINCT c.id) FILTER (WHERE c.status = 'مؤجل') AS postponed_count,
            COUNT(DISTINCT n.id) AS notes_count
          FROM employees e
          LEFT JOIN customers c ON c.assigned_sales_id = e.id
          LEFT JOIN customer_notes n ON n.author_id = e.id
          WHERE e.role_key IN ('sales', 'sales_manager', 'gm')
          GROUP BY e.id, e.full_name, e.username, e.role, e.role_key
          ORDER BY total_customers DESC, e.id ASC
        `),
        this.db.query<CustomerRow>(
          `${BASE_SELECT}
           WHERE c.created_at::date = COALESCE($1::date, CURRENT_DATE)
           ORDER BY c.created_at DESC`,
          [targetDate],
        ),
        this.db.query<CustomerRow>(
          `${BASE_SELECT}
           WHERE c.updated_at::date = COALESCE($1::date, CURRENT_DATE)
           ORDER BY c.updated_at DESC`,
          [targetDate],
        ),
        this.db.query<{
          id: number;
          customer_id: number;
          customer_name: string;
          author_name: string;
          author_username: string;
          note: string;
          created_at: string;
        }>(
          `SELECT
             n.id, n.customer_id,
             c.full_name AS customer_name,
             e.full_name AS author_name,
             e.username AS author_username,
             n.note, n.created_at
           FROM customer_notes n
           JOIN customers c ON c.id = n.customer_id
           JOIN employees e ON e.id = n.author_id
           WHERE n.created_at::date = COALESCE($1::date, CURRENT_DATE)
           ORDER BY n.created_at DESC`,
          [targetDate],
        ),
        this.db.query<{
          id: number;
          customer_id: number;
          customer_name: string;
          doc_type: string;
          title: string | null;
          url: string;
          created_at: string;
        }>(
          `SELECT
             d.id, d.customer_id,
             c.full_name AS customer_name,
             d.doc_type, d.title, d.url, d.created_at
           FROM customer_documents d
           JOIN customers c ON c.id = d.customer_id
           WHERE d.created_at::date = COALESCE($1::date, CURRENT_DATE)
           ORDER BY d.created_at DESC`,
          [targetDate],
        ),
        this.db.query<{
          gross_sales: string;
          total_returns: string;
          net_sales: string;
          total_cost: string;
          invoices_count: string;
          usd_gross_sales: string;
          usd_total_returns: string;
          usd_net_sales: string;
          usd_invoices_count: string;
        }>(`
          SELECT
            COALESCE(SUM(CASE WHEN COALESCE(si.currency, 'EGP') = 'EGP' THEN si.total_amount ELSE 0 END), 0)::text AS gross_sales,
            COALESCE(SUM(CASE WHEN COALESCE(si.currency, 'EGP') = 'EGP' THEN COALESCE(si.returned_amount, 0) ELSE 0 END), 0)::text AS total_returns,
            COALESCE(SUM(CASE WHEN COALESCE(si.currency, 'EGP') = 'EGP' THEN GREATEST(0, si.total_amount - COALESCE(si.returned_amount, 0)) ELSE 0 END), 0)::text AS net_sales,
            COALESCE((
              SELECT SUM(sii.quantity * COALESCE(NULLIF(sii.cost_price, 0), pv.cost_price, p.cost_price, 0))
              FROM sales_invoice_items sii
              JOIN sales_invoices inv ON inv.id = sii.invoice_id
              LEFT JOIN products p ON p.id = sii.product_id
              LEFT JOIN product_variants pv ON pv.id = sii.variant_id
              WHERE inv.status <> 'cancelled' AND COALESCE(inv.currency, 'EGP') = 'EGP'
            ), 0)::text AS total_cost,
            COUNT(*) FILTER (WHERE COALESCE(si.currency, 'EGP') = 'EGP')::text AS invoices_count,
            COALESCE(SUM(CASE WHEN si.currency = 'USD' THEN si.total_amount ELSE 0 END), 0)::text AS usd_gross_sales,
            COALESCE(SUM(CASE WHEN si.currency = 'USD' THEN COALESCE(si.returned_amount, 0) ELSE 0 END), 0)::text AS usd_total_returns,
            COALESCE(SUM(CASE WHEN si.currency = 'USD' THEN GREATEST(0, si.total_amount - COALESCE(si.returned_amount, 0)) ELSE 0 END), 0)::text AS usd_net_sales,
            COUNT(*) FILTER (WHERE si.currency = 'USD')::text AS usd_invoices_count
          FROM sales_invoices si
          WHERE si.status <> 'cancelled'
        `),
        this.db.query<{ total_purchases: string }>(
          `SELECT COALESCE(SUM(total_amount), 0)::text AS total_purchases FROM purchase_invoices`,
        ),
      ]);

    const fin = finRes.rows[0];
    const grossSales = Number(fin?.gross_sales || 0);
    const totalReturns = Number(fin?.total_returns || 0);
    const netSales = Number(fin?.net_sales || 0);
    const totalCost = Number(fin?.total_cost || 0);
    const netProfit = Number((netSales - totalCost).toFixed(2));
    const profitMarginPct =
      netSales > 0 ? Number(((netProfit / netSales) * 100).toFixed(1)) : 0;

    return {
      date: targetDate ?? new Date().toISOString().slice(0, 10),
      financialSummary: {
        grossSales,
        totalReturns,
        netSales,
        totalCost,
        netProfit,
        profitMarginPct,
        invoicesCount: Number(fin?.invoices_count || 0),
        totalPurchases: Number(purRes.rows[0]?.total_purchases || 0),
      },
      usdFinancialSummary: {
        grossSales: Number(fin?.usd_gross_sales || 0),
        totalReturns: Number(fin?.usd_total_returns || 0),
        netSales: Number(fin?.usd_net_sales || 0),
        invoicesCount: Number(fin?.usd_invoices_count || 0),
      },
      salesPerformance: salesPerf.rows.map((r) => ({
        salesId: r.sales_id,
        fullName: r.full_name,
        username: r.username,
        role: r.role,
        roleKey: r.role_key,
        totalCustomers: Number(r.total_customers),
        newCount: Number(r.new_count),
        followupCount: Number(r.followup_count),
        contractedCount: Number(r.contracted_count),
        postponedCount: Number(r.postponed_count),
        notesCount: Number(r.notes_count),
      })),
      dailyAdded: dailyAdded.rows.map(toCustomerDto),
      dailyUpdated: dailyUpdated.rows.map(toCustomerDto),
      dailyNotes: dailyNotes.rows.map((n) => ({
        id: n.id,
        customerId: n.customer_id,
        customerName: n.customer_name,
        authorName: n.author_name,
        authorUsername: n.author_username,
        note: n.note,
        createdAt: n.created_at,
      })),
      dailyDocuments: dailyDocs.rows.map((d) => ({
        id: d.id,
        customerId: d.customer_id,
        customerName: d.customer_name,
        docType: d.doc_type,
        title: d.title,
        url: d.url,
        createdAt: d.created_at,
      })),
    };
  }

  async deepSearch(params: {
    q?: string;
    status?: string;
    employeeId?: number;
    dateFrom?: string;
    dateTo?: string;
  }) {
    const q = params.q?.trim() || '';
    const like = q ? `%${q}%` : null;
    const status = params.status?.trim() || null;
    const employeeId = params.employeeId || null;
    const dateFrom =
      params.dateFrom && /^\d{4}-\d{2}-\d{2}$/.test(params.dateFrom)
        ? params.dateFrom
        : null;
    const dateTo =
      params.dateTo && /^\d{4}-\d{2}-\d{2}$/.test(params.dateTo)
        ? params.dateTo
        : null;

    const [customersRes, employeesRes] = await Promise.all([
      this.db.query<CustomerRow>(
        `SELECT DISTINCT
           c.id, c.customer_code, c.full_name, c.company_name, c.phone, c.email, c.address, c.status,
           c.assigned_sales_id,
           e.full_name AS assigned_sales_name,
           e.username AS assigned_sales_username,
           c.created_at, c.updated_at
         FROM customers c
         JOIN employees e ON e.id = c.assigned_sales_id
         LEFT JOIN customer_phones cp ON cp.customer_id = c.id
         LEFT JOIN customer_addresses ca ON ca.customer_id = c.id
         WHERE ($1::text IS NULL OR (
           COALESCE(c.customer_code, '') ILIKE $1
           OR c.full_name ILIKE $1
           OR COALESCE(c.company_name, '') ILIKE $1
           OR c.phone ILIKE $1
           OR COALESCE(cp.phone, '') ILIKE $1
           OR COALESCE(c.email, '') ILIKE $1
           OR COALESCE(c.address, '') ILIKE $1
           OR COALESCE(ca.address, '') ILIKE $1
           OR e.full_name ILIKE $1
           OR e.username ILIKE $1
           OR COALESCE(e.employee_code, '') ILIKE $1
         ))
         AND ($2::text IS NULL OR c.status = $2)
         AND ($3::int IS NULL OR c.assigned_sales_id = $3)
         AND ($4::date IS NULL OR c.created_at::date >= $4::date)
         AND ($5::date IS NULL OR c.created_at::date <= $5::date)
         ORDER BY c.updated_at DESC
         LIMIT 100`,
        [like, status, employeeId, dateFrom, dateTo],
      ),
      this.db.query<{
        id: number;
        employee_code: string | null;
        username: string;
        full_name: string;
        role: string;
        role_key: string;
        department: string;
        phone: string | null;
        email: string | null;
        customers_count: string;
      }>(
        `SELECT
           e.id, e.employee_code, e.username, e.full_name, e.role, e.role_key, e.department, e.phone, e.email,
           COUNT(c.id) AS customers_count
         FROM employees e
         LEFT JOIN customers c ON c.assigned_sales_id = e.id
         WHERE ($1::text IS NULL OR (
           COALESCE(e.employee_code, '') ILIKE $1
           OR e.full_name ILIKE $1
           OR e.username ILIKE $1
           OR e.role ILIKE $1
           OR e.department ILIKE $1
           OR COALESCE(e.phone, '') ILIKE $1
           OR COALESCE(e.email, '') ILIKE $1
         ))
         AND ($2::int IS NULL OR e.id = $2)
         GROUP BY e.id, e.employee_code, e.username, e.full_name, e.role, e.role_key, e.department, e.phone, e.email
         ORDER BY e.id ASC`,
        [like, employeeId],
      ),
    ]);

    return {
      customers: customersRes.rows.map(toCustomerDto),
      employees: employeesRes.rows.map((e) => ({
        id: e.id,
        employeeCode: e.employee_code,
        username: e.username,
        fullName: e.full_name,
        role: e.role,
        roleKey: e.role_key,
        department: e.department,
        phone: e.phone,
        email: e.email,
        customersCount: Number(e.customers_count),
      })),
    };
  }

  async searchNotes(params: {
    q?: string;
    customerId?: number;
    employeeId?: number;
    dateFrom?: string;
    dateTo?: string;
  }) {
    const q = params.q?.trim() || '';
    const like = q ? `%${q}%` : null;
    const customerId = params.customerId || null;
    const employeeId = params.employeeId || null;
    const dateFrom =
      params.dateFrom && /^\d{4}-\d{2}-\d{2}$/.test(params.dateFrom)
        ? params.dateFrom
        : null;
    const dateTo =
      params.dateTo && /^\d{4}-\d{2}-\d{2}$/.test(params.dateTo)
        ? params.dateTo
        : null;

    const res = await this.db.query<{
      id: number;
      customer_id: number;
      customer_code: string | null;
      customer_name: string;
      author_id: number;
      author_code: string | null;
      author_name: string;
      author_username: string;
      author_role: string;
      note: string;
      created_at: string;
    }>(
      `SELECT
         n.id, n.customer_id,
         c.customer_code,
         c.full_name AS customer_name,
         n.author_id,
         e.employee_code AS author_code,
         e.full_name AS author_name,
         e.username AS author_username,
         e.role AS author_role,
         n.note, n.created_at
       FROM customer_notes n
       JOIN customers c ON c.id = n.customer_id
       JOIN employees e ON e.id = n.author_id
       WHERE ($1::text IS NULL OR (
         n.note ILIKE $1
         OR c.full_name ILIKE $1
         OR COALESCE(c.customer_code, '') ILIKE $1
         OR e.full_name ILIKE $1
         OR e.username ILIKE $1
         OR COALESCE(e.employee_code, '') ILIKE $1
       ))
       AND ($2::int IS NULL OR n.customer_id = $2)
       AND ($3::int IS NULL OR n.author_id = $3)
       AND ($4::date IS NULL OR n.created_at::date >= $4::date)
       AND ($5::date IS NULL OR n.created_at::date <= $5::date)
       ORDER BY n.created_at DESC
       LIMIT 150`,
      [like, customerId, employeeId, dateFrom, dateTo],
    );

    return res.rows.map((r) => ({
      id: r.id,
      customerId: r.customer_id,
      customerCode: r.customer_code,
      customerName: r.customer_name,
      authorId: r.author_id,
      authorCode: r.author_code,
      authorName: r.author_name,
      authorUsername: r.author_username,
      authorRole: r.author_role,
      note: r.note,
      createdAt: r.created_at,
    }));
  }

  private checkEvaluationPermission(
    evaluator: TokenPayload,
    target: { id: number; roleKey: string },
  ): { allowed: boolean; reason?: string } {
    if (target.roleKey === 'gm') {
      return {
        allowed: false,
        reason: 'المدير العام هو الرتبة الوحيدة في النظام التي لا تخضع للتقييم',
      };
    }
    if (target.id === evaluator.sub) {
      return {
        allowed: false,
        reason: 'لا يمكن للموظف تقييم نفسه',
      };
    }
    if (evaluator.roleKey === 'gm') {
      return { allowed: true };
    }
    if (evaluator.roleKey === 'hr') {
      if (target.roleKey === 'hr') {
        return {
          allowed: false,
          reason: 'تقييم مدير الموارد البشرية يتم من خلال المدير العام فقط',
        };
      }
      return { allowed: true };
    }
    if (evaluator.roleKey === 'sales_manager') {
      if (target.roleKey !== 'sales') {
        return {
          allowed: false,
          reason: 'رئيس قسم المبيعات يمكنه تقييم موظفي المبيعات فقط',
        };
      }
      return { allowed: true };
    }
    return { allowed: false, reason: 'ليس لديك صلاحية التقييم' };
  }

  private calcPerformanceScore(
    avgRating: number | null,
    customerCount: number,
    maxCustomers: number,
  ): number {
    const ratingPart = avgRating !== null ? (avgRating / 5) * 60 : 0;
    const custPart =
      maxCustomers > 0
        ? Math.min(1, customerCount / maxCustomers) * 40
        : customerCount > 0
          ? 40
          : 0;
    return Math.round(ratingPart + custPart);
  }

  async getHrEvaluationsOverview(
    requester: TokenPayload,
    filters: { roleKey?: string; employeeId?: number; date?: string },
  ) {
    const roleFilter = filters.roleKey?.trim() || null;
    const empFilter = filters.employeeId || null;
    const dateFilter =
      filters.date && /^\d{4}-\d{2}-\d{2}$/.test(filters.date)
        ? filters.date
        : null;

    const [empRes, evalRes, trendRes] = await Promise.all([
      this.db.query<{
        id: number;
        employee_code: string | null;
        full_name: string;
        role: string;
        role_key: string;
        showroom_name: string | null;
        avatar_url: string | null;
        eval_count: string;
        avg_rating: string | null;
        customer_count: string;
        notes_count: string;
      }>(`
        SELECT
          e.id,
          e.employee_code,
          e.full_name,
          e.role,
          e.role_key,
          COALESCE(s.name, e.department) AS showroom_name,
          e.avatar_url,
          (SELECT COUNT(*) FROM employee_evaluations ev WHERE ev.employee_id = e.id) AS eval_count,
          (SELECT ROUND(AVG(ev.rating)::numeric, 2) FROM employee_evaluations ev WHERE ev.employee_id = e.id) AS avg_rating,
          (SELECT COUNT(DISTINCT c.id) FROM customers c WHERE c.assigned_sales_id = e.id OR c.created_by_id = e.id) AS customer_count,
          (SELECT COUNT(*) FROM customer_notes n WHERE n.author_id = e.id) AS notes_count
        FROM employees e
        LEFT JOIN showrooms s ON s.id = e.showroom_id
        WHERE e.role_key <> 'gm'
          AND ($1::text IS NULL OR e.role_key = $1)
        ORDER BY e.id ASC
      `, [roleFilter]),
      this.db.query<{
        id: number;
        employee_id: number;
        employee_code: string | null;
        employee_name: string;
        employee_role: string;
        employee_role_key: string;
        evaluator_name: string;
        eval_date: string;
        rating: number;
        daily_note: string;
        created_at: string;
      }>(
        `SELECT
           ev.id, ev.employee_id,
           emp.employee_code,
           emp.full_name AS employee_name,
           emp.role AS employee_role,
           emp.role_key AS employee_role_key,
           evr.full_name AS evaluator_name,
           ev.eval_date::text,
           ev.rating,
           ev.daily_note,
           ev.created_at
         FROM employee_evaluations ev
         JOIN employees emp ON emp.id = ev.employee_id
         JOIN employees evr ON evr.id = ev.evaluator_id
         WHERE emp.role_key <> 'gm'
           AND ($1::text IS NULL OR emp.role_key = $1)
           AND ($2::int IS NULL OR ev.employee_id = $2)
           AND ($3::date IS NULL OR ev.eval_date = $3::date)
         ORDER BY ev.eval_date DESC, ev.created_at DESC
         LIMIT 100`,
        [roleFilter, empFilter, dateFilter],
      ),
      this.db.query<{
        day: string;
        avg_rating: string | null;
        eval_count: string;
        customers_added: string;
      }>(`
        WITH days AS (
          SELECT generate_series(CURRENT_DATE - INTERVAL '13 days', CURRENT_DATE, INTERVAL '1 day')::date AS day
        )
        SELECT
          d.day::text,
          ROUND(AVG(ev.rating)::numeric, 2) AS avg_rating,
          COUNT(DISTINCT ev.id) AS eval_count,
          COUNT(DISTINCT c.id) AS customers_added
        FROM days d
        LEFT JOIN employee_evaluations ev ON ev.eval_date = d.day
        LEFT JOIN customers c ON c.created_at::date = d.day
        GROUP BY d.day
        ORDER BY d.day ASC
      `),
    ]);

    const maxCustomers = Math.max(
      1,
      ...empRes.rows.map((r) => Number(r.customer_count)),
    );

    const employees = empRes.rows
      .map((r) => {
        const avgRating = r.avg_rating ? Number(r.avg_rating) : null;
        const customerCount = Number(r.customer_count);
        const perm = this.checkEvaluationPermission(requester, {
          id: r.id,
          roleKey: r.role_key,
        });
        return {
          id: r.id,
          employeeCode: r.employee_code,
          fullName: r.full_name,
          role: r.role,
          roleKey: r.role_key,
          showroomName: r.showroom_name,
          avatarUrl: r.avatar_url,
          evalCount: Number(r.eval_count),
          avgRating,
          customerCount,
          notesCount: Number(r.notes_count),
          performanceScore: this.calcPerformanceScore(
            avgRating,
            customerCount,
            maxCustomers,
          ),
          canEvaluate: perm.allowed,
          restrictionReason: perm.reason || null,
        };
      })
      .sort((a, b) => b.performanceScore - a.performanceScore);

    const roleMap = new Map<
      string,
      { role: string; count: number; ratingSum: number; ratedCount: number; customers: number }
    >();
    for (const emp of employees) {
      const cur = roleMap.get(emp.roleKey) ?? {
        role: emp.role,
        count: 0,
        ratingSum: 0,
        ratedCount: 0,
        customers: 0,
      };
      cur.count += 1;
      cur.customers += emp.customerCount;
      if (emp.avgRating !== null) {
        cur.ratingSum += emp.avgRating;
        cur.ratedCount += 1;
      }
      roleMap.set(emp.roleKey, cur);
    }

    const roleAverages = Array.from(roleMap.entries()).map(([roleKey, v]) => ({
      roleKey,
      role: v.role,
      employeeCount: v.count,
      totalCustomers: v.customers,
      avgRating:
        v.ratedCount > 0
          ? Number((v.ratingSum / v.ratedCount).toFixed(2))
          : null,
    }));

    return {
      employees,
      roleAverages,
      recentEvaluations: evalRes.rows.map((r) => {
        const perm = this.checkEvaluationPermission(requester, {
          id: r.employee_id,
          roleKey: r.employee_role_key,
        });
        return {
          id: r.id,
          employeeId: r.employee_id,
          employeeCode: r.employee_code,
          employeeName: r.employee_name,
          employeeRole: r.employee_role,
          employeeRoleKey: r.employee_role_key,
          evaluatorName: r.evaluator_name,
          evalDate: r.eval_date,
          rating: r.rating,
          dailyNote: r.daily_note,
          createdAt: r.created_at,
          canModify: perm.allowed,
        };
      }),
      trendSeries: trendRes.rows.map((t) => ({
        date: t.day,
        avgRating: t.avg_rating ? Number(t.avg_rating) : null,
        evalCount: Number(t.eval_count),
        customersAdded: Number(t.customers_added),
      })),
    };
  }

  async getEvaluations(
    params: { employeeId?: number; date?: string },
    requester?: TokenPayload,
  ) {
    const employeeId = params.employeeId || null;
    const date =
      params.date && /^\d{4}-\d{2}-\d{2}$/.test(params.date)
        ? params.date
        : null;
    const salesOnly = requester?.roleKey === 'sales_manager';

    const [listRes, avgRes] = await Promise.all([
      this.db.query<{
        id: number;
        employee_id: number;
        employee_code: string | null;
        employee_name: string;
        employee_role: string;
        evaluator_name: string;
        eval_date: string;
        rating: number;
        daily_note: string;
        created_at: string;
      }>(
        `SELECT
           ev.id, ev.employee_id,
           emp.employee_code,
           emp.full_name AS employee_name,
           emp.role AS employee_role,
           evr.full_name AS evaluator_name,
           ev.eval_date::text,
           ev.rating,
           ev.daily_note,
           ev.created_at
         FROM employee_evaluations ev
         JOIN employees emp ON emp.id = ev.employee_id
         JOIN employees evr ON evr.id = ev.evaluator_id
         WHERE emp.role_key <> 'gm'
         AND ($1::int IS NULL OR ev.employee_id = $1)
         AND ($2::date IS NULL OR ev.eval_date = $2::date)
         AND ($3::boolean = false OR emp.role_key = 'sales')
         ORDER BY ev.eval_date DESC, ev.created_at DESC
         LIMIT 100`,
        [employeeId, date, salesOnly],
      ),
      this.db.query<{
        employee_id: number;
        employee_code: string | null;
        full_name: string;
        role: string;
        eval_count: string;
        avg_rating: string | null;
      }>(
        `
        SELECT
          e.id AS employee_id,
          e.employee_code,
          e.full_name,
          e.role,
          COUNT(ev.id) AS eval_count,
          ROUND(AVG(ev.rating)::numeric, 1) AS avg_rating
        FROM employees e
        LEFT JOIN employee_evaluations ev ON ev.employee_id = e.id
        WHERE e.role_key <> 'gm'
          AND ($1::boolean = false OR e.role_key = 'sales')
        GROUP BY e.id, e.employee_code, e.full_name, e.role
        ORDER BY avg_rating DESC NULLS LAST, e.id ASC
      `,
        [salesOnly],
      ),
    ]);

    return {
      evaluations: listRes.rows.map((r) => ({
        id: r.id,
        employeeId: r.employee_id,
        employeeCode: r.employee_code,
        employeeName: r.employee_name,
        employeeRole: r.employee_role,
        evaluatorName: r.evaluator_name,
        evalDate: r.eval_date,
        rating: r.rating,
        dailyNote: r.daily_note,
        createdAt: r.created_at,
      })),
      averages: avgRes.rows.map((a) => ({
        employeeId: a.employee_id,
        employeeCode: a.employee_code,
        fullName: a.full_name,
        role: a.role,
        evalCount: Number(a.eval_count),
        avgRating: a.avg_rating ? Number(a.avg_rating) : null,
      })),
    };
  }

  async createEvaluation(
    dto: {
      employeeId: number;
      rating: number;
      dailyNote: string;
      evalDate?: string;
    },
    evaluator: TokenPayload,
  ) {
    const rating = Number(dto.rating);
    if (!dto.employeeId || !dto.dailyNote?.trim() || rating < 1 || rating > 5) {
      throw new BadRequestException(
        'الموظف والتقييم (1 إلى 5) والملاحظة اليومية مطلوبة',
      );
    }

    const targetRes = await this.db.query<{ id: number; role_key: string }>(
      'SELECT id, role_key FROM employees WHERE id = $1',
      [Number(dto.employeeId)],
    );
    const target = targetRes.rows[0];
    if (!target) {
      throw new NotFoundException('الموظف غير موجود');
    }

    const perm = this.checkEvaluationPermission(evaluator, {
      id: target.id,
      roleKey: target.role_key,
    });
    if (!perm.allowed) {
      throw new ForbiddenException(perm.reason);
    }

    const evalDate =
      dto.evalDate && /^\d{4}-\d{2}-\d{2}$/.test(dto.evalDate)
        ? dto.evalDate
        : null;

    const res = await this.db.query<{ id: number }>(
      `INSERT INTO employee_evaluations (employee_id, evaluator_id, eval_date, rating, daily_note)
       VALUES ($1, $2, COALESCE($3::date, CURRENT_DATE), $4, $5)
       RETURNING id`,
      [Number(dto.employeeId), evaluator.sub, evalDate, rating, dto.dailyNote.trim()],
    );

    await this.notifications.safeDispatch({
      recipientIds: [Number(dto.employeeId)],
      roleKeys: ['hr', 'gm'],
      excludeActorId: evaluator.sub,
      actorId: evaluator.sub,
      actorName: evaluator.username,
      type: 'evaluation_created',
      category: 'hr',
      priority: rating <= 2 ? 'high' : 'normal',
      title: `تقييم أداء جديد (${rating}/5 ★)`,
      message: `تم تسجيل تقييم أداء جديد: "${dto.dailyNote.trim()}"`,
      actionUrl: `/hr/employees/${Number(dto.employeeId)}`,
      entityType: 'evaluation',
      entityId: res.rows[0].id,
    });

    return { id: res.rows[0].id, created: true };
  }

  async getEvaluationById(id: number, requester?: TokenPayload) {
    const res = await this.db.query<{
      id: number;
      employee_id: number;
      employee_code: string | null;
      employee_name: string;
      employee_role: string;
      employee_role_key: string;
      evaluator_name: string;
      eval_date: string;
      rating: number;
      daily_note: string;
      created_at: string;
    }>(
      `SELECT
         ev.id, ev.employee_id,
         emp.employee_code,
         emp.full_name AS employee_name,
         emp.role AS employee_role,
         emp.role_key AS employee_role_key,
         evr.full_name AS evaluator_name,
         ev.eval_date::text,
         ev.rating,
         ev.daily_note,
         ev.created_at
       FROM employee_evaluations ev
       JOIN employees emp ON emp.id = ev.employee_id
       JOIN employees evr ON evr.id = ev.evaluator_id
       WHERE ev.id = $1`,
      [id],
    );
    const r = res.rows[0];
    if (!r) {
      throw new NotFoundException('التقييم غير موجود');
    }
    if (requester?.roleKey === 'sales_manager' && r.employee_role_key !== 'sales') {
      throw new ForbiddenException('رئيس قسم المبيعات يمكنه معاينة تقييمات موظفي المبيعات فقط');
    }
    const perm = requester
      ? this.checkEvaluationPermission(requester, {
          id: r.employee_id,
          roleKey: r.employee_role_key,
        })
      : { allowed: true };
    return {
      id: r.id,
      employeeId: r.employee_id,
      employeeCode: r.employee_code,
      employeeName: r.employee_name,
      employeeRole: r.employee_role,
      employeeRoleKey: r.employee_role_key,
      evaluatorName: r.evaluator_name,
      evalDate: r.eval_date,
      rating: r.rating,
      dailyNote: r.daily_note,
      createdAt: r.created_at,
      canModify: perm.allowed,
    };
  }

  async updateEvaluation(
    id: number,
    dto: { rating?: number; dailyNote?: string; evalDate?: string },
    requester?: TokenPayload,
  ) {
    const existing = await this.getEvaluationById(id, requester);
    if (requester && !existing.canModify) {
      throw new ForbiddenException('ليس لديك صلاحية تعديل تقييم هذا الموظف');
    }
    const rating =
      dto.rating !== undefined ? Number(dto.rating) : existing.rating;
    if (rating < 1 || rating > 5) {
      throw new BadRequestException('التقييم يجب أن يكون بين 1 و 5');
    }
    const dailyNote = dto.dailyNote?.trim() || existing.dailyNote;
    const evalDate =
      dto.evalDate && /^\d{4}-\d{2}-\d{2}$/.test(dto.evalDate)
        ? dto.evalDate
        : existing.evalDate;

    await this.db.query(
      `UPDATE employee_evaluations
       SET rating = $1, daily_note = $2, eval_date = $3::date
       WHERE id = $4`,
      [rating, dailyNote, evalDate, id],
    );

    return this.getEvaluationById(id, requester);
  }

  async deleteEvaluation(id: number, requester?: TokenPayload) {
    const existing = await this.getEvaluationById(id, requester);
    if (requester && !existing.canModify) {
      throw new ForbiddenException('ليس لديك صلاحية حذف تقييم هذا الموظف');
    }
    const res = await this.db.query<{ id: number }>(
      'DELETE FROM employee_evaluations WHERE id = $1 RETURNING id',
      [id],
    );
    if (res.rowCount === 0) {
      throw new NotFoundException('التقييم غير موجود');
    }
    return { deleted: true, id };
  }

  async bulkImport(
    rows: {
      fullName: string;
      phone: string;
      companyName?: string;
      email?: string;
      address?: string;
      status?: string;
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
      const fullName = r.fullName?.trim();
      const phone = r.phone?.trim();
      if (!fullName || !phone) {
        errors.push({ row: i + 1, reason: 'الاسم ورقم الهاتف مطلوبان' });
        continue;
      }
      try {
        await this.create(
          {
            fullName,
            phone,
            companyName: r.companyName?.trim() || undefined,
            email: r.email?.trim() || undefined,
            address: r.address?.trim() || undefined,
            status: r.status?.trim() || 'جديد',
          },
          user,
        );
        importedCount++;
      } catch (err) {
        errors.push({
          row: i + 1,
          reason: err instanceof Error ? err.message : 'رقم هاتف مكرر أو غير صالح',
        });
      }
    }

    return {
      importedCount,
      skippedCount: errors.length,
      errors: errors.slice(0, 20),
    };
  }
}

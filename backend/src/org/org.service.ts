import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import { type TokenPayload } from '../auth/auth.service';
import { DatabaseService } from '../database/database.service';

export interface ShowroomDto {
  id: number;
  name: string;
  address: string;
  phone: string | null;
  secondaryPhone: string | null;
  locationUrl: string | null;
  notes: string | null;
  employeesCount: number;
  documentsCount: number;
}

export interface ShowroomDocumentDto {
  id: number;
  showroomId: number;
  docType: string;
  title: string;
  url: string;
  publicId: string | null;
  format: string | null;
  createdAt: string;
}

export interface CompanyDocumentDto {
  id: number;
  title: string;
  docType: string;
  url: string;
  publicId: string | null;
  format: string | null;
  createdAt: string;
}

export interface CompanyProfileDto {
  id: number;
  companyName: string;
  commercialRegister: string | null;
  taxCard: string | null;
  address: string | null;
  phone: string | null;
  email: string | null;
  website: string | null;
  notes: string | null;
  updatedAt: string;
  documents: CompanyDocumentDto[];
}

export interface JobRoleDto {
  id: number;
  roleKey: string;
  label: string;
  canManageEmployees: boolean;
  canManageSalesOnly: boolean;
  canManageCustomers: boolean;
  canViewAllCustomers: boolean;
  canTransferCustomers: boolean;
  canManageMedia: boolean;
  canViewSystemStatus: boolean;
  canManageEvaluations: boolean;
  canManageInterviews: boolean;
  canViewCatalog: boolean;
  canManageProducts: boolean;
  canManageCategories: boolean;
  canManageBundles: boolean;
  canViewInventory: boolean;
  canManageStock: boolean;
  canManageWarehouses: boolean;
  canManageCompany: boolean;
  canManageShowrooms: boolean;
  canManageRoles: boolean;
  canManageWhatsappSessions: boolean;
  canViewAllWhatsappChats: boolean;
  permissions?: Record<string, boolean>;
  guideSalaryMin: number | null;
  guideSalaryMax: number | null;
  employeesCount: number;
}

@Injectable()
export class OrgService {
  constructor(
    private readonly db: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  async findAllShowrooms(): Promise<ShowroomDto[]> {
    const res = await this.db.query<{
      id: number;
      name: string;
      address: string;
      phone: string | null;
      secondary_phone: string | null;
      location_url: string | null;
      notes: string | null;
      employees_count: string;
      documents_count: string;
    }>(`
      SELECT
        s.id, s.name, s.address, s.phone, s.secondary_phone, s.location_url, s.notes,
        (SELECT COUNT(*) FROM employees e WHERE e.showroom_id = s.id) AS employees_count,
        (SELECT COUNT(*) FROM showroom_documents d WHERE d.showroom_id = s.id) AS documents_count
      FROM showrooms s
      ORDER BY s.id ASC
    `);
    return res.rows.map((r) => ({
      id: r.id,
      name: r.name,
      address: r.address,
      phone: r.phone,
      secondaryPhone: r.secondary_phone,
      locationUrl: r.location_url,
      notes: r.notes,
      employeesCount: Number(r.employees_count),
      documentsCount: Number(r.documents_count),
    }));
  }

  async findOneShowroom(id: number) {
    const [srRes, docsRes, empRes] = await Promise.all([
      this.db.query<{
        id: number;
        name: string;
        address: string;
        phone: string | null;
        secondary_phone: string | null;
        location_url: string | null;
        notes: string | null;
      }>(
        `SELECT id, name, address, phone, secondary_phone, location_url, notes
         FROM showrooms WHERE id = $1`,
        [id],
      ),
      this.db.query<{
        id: number;
        showroom_id: number;
        doc_type: string;
        title: string;
        url: string;
        public_id: string | null;
        format: string | null;
        created_at: string;
      }>(
        `SELECT id, showroom_id, doc_type, title, url, public_id, format, created_at
         FROM showroom_documents
         WHERE showroom_id = $1
         ORDER BY created_at DESC`,
        [id],
      ),
      this.db.query<{
        id: number;
        employee_code: string | null;
        full_name: string;
        role: string;
      }>(
        `SELECT id, employee_code, full_name, role
         FROM employees
         WHERE showroom_id = $1
         ORDER BY id ASC`,
        [id],
      ),
    ]);

    const s = srRes.rows[0];
    if (!s) {
      throw new NotFoundException('المعرض غير موجود');
    }

    return {
      showroom: {
        id: s.id,
        name: s.name,
        address: s.address,
        phone: s.phone,
        secondaryPhone: s.secondary_phone,
        locationUrl: s.location_url,
        notes: s.notes,
        employeesCount: empRes.rows.length,
        documentsCount: docsRes.rows.length,
      },
      documents: docsRes.rows.map((d) => ({
        id: d.id,
        showroomId: d.showroom_id,
        docType: d.doc_type,
        title: d.title,
        url: d.url,
        publicId: d.public_id,
        format: d.format,
        createdAt: d.created_at,
      })),
      employees: empRes.rows.map((e) => ({
        id: e.id,
        employeeCode: e.employee_code,
        fullName: e.full_name,
        role: e.role,
      })),
    };
  }

  async createShowroom(dto: {
    name: string;
    address: string;
    phone?: string;
    secondaryPhone?: string;
    locationUrl?: string;
    notes?: string;
  }): Promise<ShowroomDto> {
    const name = dto.name?.trim();
    const address = dto.address?.trim();
    if (!name || !address) {
      throw new BadRequestException('اسم المعرض وعنوانه مطلوبان');
    }
    try {
      const res = await this.db.query<{ id: number }>(
        `INSERT INTO showrooms (name, address, phone, secondary_phone, location_url, notes)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING id`,
        [
          name,
          address,
          dto.phone?.trim() || null,
          dto.secondaryPhone?.trim() || null,
          dto.locationUrl?.trim() || null,
          dto.notes?.trim() || null,
        ],
      );
      const list = await this.findAllShowrooms();
      return list.find((s) => s.id === res.rows[0].id)!;
    } catch (err: unknown) {
      if ((err as { code?: string })?.code === '23505') {
        throw new ConflictException('اسم المعرض مسجل بالفعل');
      }
      throw err;
    }
  }

  async updateShowroom(
    id: number,
    dto: {
      name?: string;
      address?: string;
      phone?: string;
      secondaryPhone?: string;
      locationUrl?: string;
      notes?: string;
    },
  ): Promise<ShowroomDto> {
    const existing = await this.db.query<{
      id: number;
      name: string;
      address: string;
      phone: string | null;
      secondary_phone: string | null;
      location_url: string | null;
      notes: string | null;
    }>(
      'SELECT id, name, address, phone, secondary_phone, location_url, notes FROM showrooms WHERE id = $1',
      [id],
    );
    const cur = existing.rows[0];
    if (!cur) {
      throw new NotFoundException('المعرض غير موجود');
    }

    const nextName = dto.name?.trim() || cur.name;
    const nextAddress = dto.address?.trim() || cur.address;
    const nextPhone = dto.phone !== undefined ? dto.phone.trim() || null : cur.phone;
    const nextSecPhone =
      dto.secondaryPhone !== undefined
        ? dto.secondaryPhone.trim() || null
        : cur.secondary_phone;
    const nextLocation =
      dto.locationUrl !== undefined ? dto.locationUrl.trim() || null : cur.location_url;
    const nextNotes = dto.notes !== undefined ? dto.notes.trim() || null : cur.notes;

    try {
      await this.db.query(
        `UPDATE showrooms
         SET name = $1, address = $2, phone = $3, secondary_phone = $4, location_url = $5, notes = $6
         WHERE id = $7`,
        [nextName, nextAddress, nextPhone, nextSecPhone, nextLocation, nextNotes, id],
      );
      await this.db.query(
        'UPDATE employees SET department = $1 WHERE showroom_id = $2',
        [nextName, id],
      );
      const list = await this.findAllShowrooms();
      return list.find((s) => s.id === id)!;
    } catch (err: unknown) {
      if ((err as { code?: string })?.code === '23505') {
        throw new ConflictException('اسم المعرض مسجل بالفعل');
      }
      throw err;
    }
  }

  async deleteShowroom(id: number): Promise<{ deleted: boolean; id: number }> {
    const srRes = await this.db.query<{ id: number; name: string }>(
      'SELECT id, name FROM showrooms WHERE id = $1',
      [id],
    );
    const sr = srRes.rows[0];
    if (!sr) {
      throw new NotFoundException('المعرض غير موجود');
    }

    const empRes = await this.db.query<{ full_name: string }>(
      'SELECT full_name FROM employees WHERE showroom_id = $1 ORDER BY id ASC',
      [id],
    );
    if (empRes.rows.length > 0) {
      const sample = empRes.rows
        .slice(0, 3)
        .map((e) => e.full_name)
        .join('، ');
      throw new ConflictException(
        `لا يمكن حذف المعرض "${sr.name}" لوجود ${empRes.rows.length} موظف مسجلين به (${sample}). انقل الموظفين لمعرض آخر أولاً.`,
      );
    }

    await this.db.query('DELETE FROM showrooms WHERE id = $1', [id]);
    return { deleted: true, id };
  }

  async addShowroomDocument(
    showroomId: number,
    dto: {
      title: string;
      docType?: string;
      url: string;
      publicId?: string;
      format?: string;
    },
  ): Promise<ShowroomDocumentDto> {
    if (!dto.title?.trim() || !dto.url?.trim()) {
      throw new BadRequestException('اسم المستند وملفه مطلوبان');
    }
    const check = await this.db.query('SELECT id FROM showrooms WHERE id = $1', [
      showroomId,
    ]);
    if (check.rowCount === 0) {
      throw new NotFoundException('المعرض غير موجود');
    }
    const res = await this.db.query<{
      id: number;
      showroom_id: number;
      doc_type: string;
      title: string;
      url: string;
      public_id: string | null;
      format: string | null;
      created_at: string;
    }>(
      `INSERT INTO showroom_documents (showroom_id, doc_type, title, url, public_id, format)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id, showroom_id, doc_type, title, url, public_id, format, created_at`,
      [
        showroomId,
        dto.docType?.trim() || 'عقد معرض',
        dto.title.trim(),
        dto.url.trim(),
        dto.publicId?.trim() || null,
        dto.format?.trim() || null,
      ],
    );
    const d = res.rows[0];
    return {
      id: d.id,
      showroomId: d.showroom_id,
      docType: d.doc_type,
      title: d.title,
      url: d.url,
      publicId: d.public_id,
      format: d.format,
      createdAt: d.created_at,
    };
  }

  async deleteShowroomDocument(
    showroomId: number,
    docId: number,
  ): Promise<{ deleted: boolean; id: number }> {
    const res = await this.db.query<{ id: number }>(
      'DELETE FROM showroom_documents WHERE id = $1 AND showroom_id = $2 RETURNING id',
      [docId, showroomId],
    );
    if (res.rowCount === 0) {
      throw new NotFoundException('المستند غير موجود');
    }
    return { deleted: true, id: docId };
  }

  async getCompanyProfile(): Promise<CompanyProfileDto> {
    let profileRes = await this.db.query<{
      id: number;
      company_name: string;
      commercial_register: string | null;
      tax_card: string | null;
      address: string | null;
      phone: string | null;
      email: string | null;
      website: string | null;
      notes: string | null;
      updated_at: string;
    }>('SELECT * FROM company_profile ORDER BY id ASC LIMIT 1');

    if (profileRes.rows.length === 0) {
      profileRes = await this.db.query(
        `INSERT INTO company_profile (company_name)
         VALUES ('شركة الطيب للأثاث المكتبي')
         RETURNING *`,
      );
    }

    const docsRes = await this.db.query<{
      id: number;
      title: string;
      doc_type: string;
      url: string;
      public_id: string | null;
      format: string | null;
      created_at: string;
    }>('SELECT * FROM company_documents ORDER BY created_at DESC');

    const p = profileRes.rows[0];
    return {
      id: p.id,
      companyName: p.company_name,
      commercialRegister: p.commercial_register,
      taxCard: p.tax_card,
      address: p.address,
      phone: p.phone,
      email: p.email,
      website: p.website,
      notes: p.notes,
      updatedAt: p.updated_at,
      documents: docsRes.rows.map((d) => ({
        id: d.id,
        title: d.title,
        docType: d.doc_type,
        url: d.url,
        publicId: d.public_id,
        format: d.format,
        createdAt: d.created_at,
      })),
    };
  }

  async updateCompanyProfile(dto: {
    companyName?: string;
    commercialRegister?: string;
    taxCard?: string;
    address?: string;
    phone?: string;
    email?: string;
    website?: string;
    notes?: string;
  }): Promise<CompanyProfileDto> {
    const cur = await this.getCompanyProfile();
    await this.db.query(
      `UPDATE company_profile
       SET company_name = $1,
           commercial_register = $2,
           tax_card = $3,
           address = $4,
           phone = $5,
           email = $6,
           website = $7,
           notes = $8,
           updated_at = NOW()
       WHERE id = $9`,
      [
        dto.companyName?.trim() || cur.companyName,
        dto.commercialRegister !== undefined
          ? dto.commercialRegister.trim() || null
          : cur.commercialRegister,
        dto.taxCard !== undefined ? dto.taxCard.trim() || null : cur.taxCard,
        dto.address !== undefined ? dto.address.trim() || null : cur.address,
        dto.phone !== undefined ? dto.phone.trim() || null : cur.phone,
        dto.email !== undefined ? dto.email.trim() || null : cur.email,
        dto.website !== undefined ? dto.website.trim() || null : cur.website,
        dto.notes !== undefined ? dto.notes.trim() || null : cur.notes,
        cur.id,
      ],
    );
    return this.getCompanyProfile();
  }

  async addCompanyDocument(dto: {
    title: string;
    docType?: string;
    url: string;
    publicId?: string;
    format?: string;
  }): Promise<CompanyDocumentDto> {
    if (!dto.title?.trim() || !dto.url?.trim()) {
      throw new BadRequestException('اسم المستند وملفه مطلوبان');
    }
    const res = await this.db.query<{
      id: number;
      title: string;
      doc_type: string;
      url: string;
      public_id: string | null;
      format: string | null;
      created_at: string;
    }>(
      `INSERT INTO company_documents (title, doc_type, url, public_id, format)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING *`,
      [
        dto.title.trim(),
        dto.docType?.trim() || 'مستند رسمي',
        dto.url.trim(),
        dto.publicId?.trim() || null,
        dto.format?.trim() || null,
      ],
    );
    const d = res.rows[0];
    return {
      id: d.id,
      title: d.title,
      docType: d.doc_type,
      url: d.url,
      publicId: d.public_id,
      format: d.format,
      createdAt: d.created_at,
    };
  }

  async deleteCompanyDocument(
    docId: number,
  ): Promise<{ deleted: boolean; id: number }> {
    const res = await this.db.query<{ id: number }>(
      'DELETE FROM company_documents WHERE id = $1 RETURNING id',
      [docId],
    );
    if (res.rowCount === 0) {
      throw new NotFoundException('المستند غير موجود');
    }
    return { deleted: true, id: docId };
  }

  async findAllRoles(): Promise<JobRoleDto[]> {
    const res = await this.db.query<{
      id: number;
      role_key: string;
      label: string;
      can_manage_employees: boolean;
      can_manage_sales_only: boolean;
      can_manage_customers: boolean;
      can_view_all_customers: boolean;
      can_transfer_customers: boolean;
      can_manage_media: boolean;
      can_view_system_status: boolean;
      can_manage_evaluations: boolean;
      can_manage_interviews: boolean;
      can_view_catalog: boolean;
      can_manage_products: boolean;
      can_manage_categories: boolean;
      can_manage_bundles: boolean;
      can_view_inventory: boolean;
      can_manage_stock: boolean;
      can_manage_warehouses: boolean;
      can_manage_company: boolean;
      can_manage_showrooms: boolean;
      can_manage_roles: boolean;
      can_manage_whatsapp_sessions: boolean;
      can_view_all_whatsapp_chats: boolean;
      permissions: Record<string, boolean> | null;
      guide_salary_min: string | null;
      guide_salary_max: string | null;
      employees_count: string;
    }>(`
      SELECT
        r.id, r.role_key, r.label,
        r.can_manage_employees, r.can_manage_sales_only,
        r.can_manage_customers, r.can_view_all_customers,
        r.can_transfer_customers, r.can_manage_media,
        r.can_view_system_status,
        r.can_manage_evaluations, r.can_manage_interviews,
        r.can_view_catalog, r.can_manage_products,
        r.can_manage_categories, r.can_manage_bundles,
        r.can_view_inventory, r.can_manage_stock,
        r.can_manage_warehouses, r.can_manage_company,
        r.can_manage_showrooms, r.can_manage_roles,
        r.can_manage_whatsapp_sessions, r.can_view_all_whatsapp_chats,
        r.permissions, r.guide_salary_min, r.guide_salary_max,
        COUNT(e.id) AS employees_count
      FROM job_roles r
      LEFT JOIN employees e ON e.role_key = r.role_key
      GROUP BY r.id
      ORDER BY r.id ASC
    `);
    return res.rows.map((r) => ({
      id: r.id,
      roleKey: r.role_key,
      label: r.label,
      canManageEmployees: r.can_manage_employees,
      canManageSalesOnly: r.can_manage_sales_only,
      canManageCustomers: r.can_manage_customers,
      canViewAllCustomers: r.can_view_all_customers,
      canTransferCustomers: r.can_transfer_customers,
      canManageMedia: r.can_manage_media,
      canViewSystemStatus: r.can_view_system_status,
      canManageEvaluations: r.can_manage_evaluations,
      canManageInterviews: r.can_manage_interviews,
      canViewCatalog: r.can_view_catalog,
      canManageProducts: r.can_manage_products,
      canManageCategories: r.can_manage_categories,
      canManageBundles: r.can_manage_bundles,
      canViewInventory: r.can_view_inventory,
      canManageStock: r.can_manage_stock,
      canManageWarehouses: r.can_manage_warehouses,
      canManageCompany: r.can_manage_company,
      canManageShowrooms: r.can_manage_showrooms,
      canManageRoles: r.can_manage_roles,
      canManageWhatsappSessions: Boolean(r.can_manage_whatsapp_sessions),
      canViewAllWhatsappChats: Boolean(r.can_view_all_whatsapp_chats),
      permissions: r.permissions && typeof r.permissions === 'object' ? r.permissions : {},
      guideSalaryMin: r.guide_salary_min === null ? null : Number(r.guide_salary_min),
      guideSalaryMax: r.guide_salary_max === null ? null : Number(r.guide_salary_max),
      employeesCount: Number(r.employees_count),
    }));
  }

  async findOneRole(id: number) {
    const roles = await this.findAllRoles();
    const role = roles.find((r) => r.id === id);
    if (!role) {
      throw new NotFoundException('الرتبة الوظيفية غير موجودة');
    }
    const empRes = await this.db.query<{
      id: number;
      employee_code: string | null;
      full_name: string;
      department: string;
      phone: string | null;
      avatar_url: string | null;
    }>(
      `SELECT id, employee_code, full_name, department, phone, avatar_url
       FROM employees
       WHERE role_key = $1
       ORDER BY id ASC`,
      [role.roleKey],
    );
    return {
      role,
      employees: empRes.rows.map((e) => ({
        id: e.id,
        employeeCode: e.employee_code,
        fullName: e.full_name,
        department: e.department,
        phone: e.phone,
        avatarUrl: e.avatar_url,
      })),
    };
  }

  async createRole(
    dto: {
      roleKey?: string;
      label: string;
      permissions?: Record<string, boolean>;
    } & Partial<Omit<JobRoleDto, 'id' | 'roleKey' | 'employeesCount'>>,
    actor?: TokenPayload,
  ): Promise<JobRoleDto> {
    const label = dto.label?.trim();
    if (!label) {
      throw new BadRequestException('اسم الرتبة الوظيفية مطلوب');
    }
    const rawKey = (dto.roleKey?.trim() || label)
      .toLowerCase()
      .replace(/[^a-z0-9_]+/g, '_')
      .replace(/^_+|_+$/g, '');
    const roleKey = rawKey || `custom_${Date.now()}`;

    const dup = await this.db.query('SELECT id FROM job_roles WHERE role_key = $1', [roleKey]);
    if ((dup.rowCount || 0) > 0) {
      throw new ConflictException(`كود الرتبة "${roleKey}" مستخدم بالفعل`);
    }

    const ins = await this.db.query<{ id: number }>(
      `INSERT INTO job_roles (
         role_key, label,
         can_manage_employees, can_manage_sales_only,
         can_manage_customers, can_view_all_customers,
         can_transfer_customers, can_manage_media,
         can_view_system_status,
         can_manage_evaluations, can_manage_interviews,
         can_view_catalog, can_manage_products,
         can_manage_categories, can_manage_bundles,
         can_view_inventory, can_manage_stock,
         can_manage_warehouses, can_manage_company,
         can_manage_showrooms, can_manage_roles,
         can_manage_whatsapp_sessions, can_view_all_whatsapp_chats,
         permissions, guide_salary_min, guide_salary_max
       )
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24::jsonb,$25,$26)
       RETURNING id`,
      [
        roleKey,
        label,
        Boolean(dto.canManageEmployees),
        Boolean(dto.canManageSalesOnly),
        Boolean(dto.canManageCustomers),
        Boolean(dto.canViewAllCustomers),
        Boolean(dto.canTransferCustomers),
        Boolean(dto.canManageMedia),
        Boolean(dto.canViewSystemStatus),
        Boolean(dto.canManageEvaluations),
        Boolean(dto.canManageInterviews),
        dto.canViewCatalog ?? true,
        Boolean(dto.canManageProducts),
        Boolean(dto.canManageCategories),
        Boolean(dto.canManageBundles),
        Boolean(dto.canViewInventory),
        Boolean(dto.canManageStock),
        Boolean(dto.canManageWarehouses),
        Boolean(dto.canManageCompany),
        Boolean(dto.canManageShowrooms),
        Boolean(dto.canManageRoles),
        Boolean(dto.canManageWhatsappSessions),
        Boolean(dto.canViewAllWhatsappChats),
        JSON.stringify(dto.permissions || {}),
        dto.guideSalaryMin === undefined || dto.guideSalaryMin === null
          ? null
          : Number(dto.guideSalaryMin),
        dto.guideSalaryMax === undefined || dto.guideSalaryMax === null
          ? null
          : Number(dto.guideSalaryMax),
      ],
    );

    const roles = await this.findAllRoles();
    const created = roles.find((r) => r.id === ins.rows[0].id)!;
    await this.audit.log({
      actor,
      category: 'permissions',
      action: 'role_create',
      entityType: 'job_role',
      entityId: created.id,
      entityLabel: `${created.label} (${created.roleKey})`,
      summary: `إنشاء رتبة وظيفية جديدة "${created.label}" (${created.roleKey})`,
    });
    return created;
  }

  async updateRole(
    id: number,
    dto: Partial<Omit<JobRoleDto, 'id' | 'roleKey' | 'employeesCount'>>,
    actor?: TokenPayload,
  ): Promise<JobRoleDto> {
    const existingRes = await this.db.query<Record<string, any>>(
      'SELECT * FROM job_roles WHERE id = $1',
      [id],
    );
    const ex = existingRes.rows[0];
    if (!ex) {
      throw new NotFoundException('الرتبة الوظيفية غير موجودة');
    }

    const nextLabel = dto.label?.trim() || ex.label;
    await this.db.query(
      `UPDATE job_roles
       SET label = $1,
           can_manage_employees = $2,
           can_manage_sales_only = $3,
           can_manage_customers = $4,
           can_view_all_customers = $5,
           can_transfer_customers = $6,
           can_manage_media = $7,
           can_view_system_status = $8,
           can_manage_evaluations = $9,
           can_manage_interviews = $10,
           can_view_catalog = $11,
           can_manage_products = $12,
           can_manage_categories = $13,
           can_manage_bundles = $14,
           can_view_inventory = $15,
           can_manage_stock = $16,
           can_manage_warehouses = $17,
           can_manage_company = $18,
           can_manage_showrooms = $19,
           can_manage_roles = $20,
           can_manage_whatsapp_sessions = $21,
           can_view_all_whatsapp_chats = $22,
           permissions = $23::jsonb,
           guide_salary_min = $24,
           guide_salary_max = $25
       WHERE id = $26`,
      [
        nextLabel,
        dto.canManageEmployees ?? ex.can_manage_employees,
        dto.canManageSalesOnly ?? ex.can_manage_sales_only,
        dto.canManageCustomers ?? ex.can_manage_customers,
        dto.canViewAllCustomers ?? ex.can_view_all_customers,
        dto.canTransferCustomers ?? ex.can_transfer_customers,
        dto.canManageMedia ?? ex.can_manage_media,
        dto.canViewSystemStatus ?? ex.can_view_system_status,
        dto.canManageEvaluations ?? ex.can_manage_evaluations,
        dto.canManageInterviews ?? ex.can_manage_interviews,
        dto.canViewCatalog ?? ex.can_view_catalog,
        dto.canManageProducts ?? ex.can_manage_products,
        dto.canManageCategories ?? ex.can_manage_categories,
        dto.canManageBundles ?? ex.can_manage_bundles,
        dto.canViewInventory ?? ex.can_view_inventory,
        dto.canManageStock ?? ex.can_manage_stock,
        dto.canManageWarehouses ?? ex.can_manage_warehouses,
        dto.canManageCompany ?? ex.can_manage_company,
        dto.canManageShowrooms ?? ex.can_manage_showrooms,
        dto.canManageRoles ?? ex.can_manage_roles,
        dto.canManageWhatsappSessions ?? ex.can_manage_whatsapp_sessions,
        dto.canViewAllWhatsappChats ?? ex.can_view_all_whatsapp_chats,
        JSON.stringify(dto.permissions !== undefined ? dto.permissions : ex.permissions || {}),
        dto.guideSalaryMin !== undefined
          ? dto.guideSalaryMin === null
            ? null
            : Number(dto.guideSalaryMin)
          : ex.guide_salary_min,
        dto.guideSalaryMax !== undefined
          ? dto.guideSalaryMax === null
            ? null
            : Number(dto.guideSalaryMax)
          : ex.guide_salary_max,
        id,
      ],
    );

    await this.db.query('UPDATE employees SET role = $1 WHERE role_key = $2', [
      nextLabel,
      ex.role_key,
    ]);

    const roles = await this.findAllRoles();
    const updatedRole = roles.find((r) => r.id === id)!;
    await this.audit.log({
      actor,
      category: 'permissions',
      action: 'role_update',
      entityType: 'job_role',
      entityId: id,
      entityLabel: `${updatedRole.label} (${updatedRole.roleKey})`,
      summary: `تعديل صلاحيات الرتبة الوظيفية "${updatedRole.label}"`,
      beforeData: {
        label: ex.label,
        canManageEmployees: ex.can_manage_employees,
        canManageCustomers: ex.can_manage_customers,
        canViewAllCustomers: ex.can_view_all_customers,
        canTransferCustomers: ex.can_transfer_customers,
        canManageProducts: ex.can_manage_products,
        canManageStock: ex.can_manage_stock,
        canManageRoles: ex.can_manage_roles,
      },
      afterData: {
        label: updatedRole.label,
        canManageEmployees: updatedRole.canManageEmployees,
        canManageCustomers: updatedRole.canManageCustomers,
        canViewAllCustomers: updatedRole.canViewAllCustomers,
        canTransferCustomers: updatedRole.canTransferCustomers,
        canManageProducts: updatedRole.canManageProducts,
        canManageStock: updatedRole.canManageStock,
        canManageRoles: updatedRole.canManageRoles,
      },
    });
    return updatedRole;
  }

  async deleteRole(id: number): Promise<{ deleted: boolean; id: number }> {
    const roles = await this.findAllRoles();
    const role = roles.find((r) => r.id === id);
    if (!role) {
      throw new NotFoundException('الرتبة الوظيفية غير موجودة');
    }

    const coreRoles = [
      'gm',
      'hr',
      'sales_manager',
      'sales',
      'production',
      'marketing_manager',
      'marketing',
    ];
    if (coreRoles.includes(role.roleKey)) {
      throw new ConflictException(
        `لا يمكن حذف الرتبة الأساسية "${role.label}" (${role.roleKey}) لأنها مرتبطة بصلاحيات النظام الأساسية`,
      );
    }
    if (role.employeesCount > 0) {
      throw new ConflictException(
        `لا يمكن حذف الرتبة "${role.label}" لأنها مرتبطة بعدد ${role.employeesCount} موظف`,
      );
    }

    await this.db.query('DELETE FROM job_roles WHERE id = $1', [id]);
    return { deleted: true, id };
  }

  async getHrSummary() {
    const [showrooms, breakdown] = await Promise.all([
      this.findAllShowrooms(),
      this.db.query<{
        showroom_id: number;
        role_key: string;
        role_label: string;
        count: string;
      }>(`
        SELECT
          e.showroom_id,
          e.role_key,
          COALESCE(r.label, e.role) AS role_label,
          COUNT(e.id) AS count
        FROM employees e
        LEFT JOIN job_roles r ON r.role_key = e.role_key
        WHERE e.showroom_id IS NOT NULL
        GROUP BY e.showroom_id, e.role_key, COALESCE(r.label, e.role)
        ORDER BY e.showroom_id ASC, count DESC
      `),
    ]);

    return showrooms.map((s) => ({
      ...s,
      roles: breakdown.rows
        .filter((b) => b.showroom_id === s.id)
        .map((b) => ({
          roleKey: b.role_key,
          label: b.role_label,
          count: Number(b.count),
        })),
    }));
  }
}

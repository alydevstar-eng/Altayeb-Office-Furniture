import { randomBytes } from 'crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import {
  type AuthEmployee,
  type RoleKey,
  type TokenPayload,
} from '../auth/auth.service';
import { CloudinaryService, type UploadedFilePayload } from '../cloudinary/cloudinary.service';
import { DatabaseService, hashPassword } from '../database/database.service';
import { NotificationsService } from '../notifications/notifications.service';

export interface CreateEmployeeDto {
  username: string;
  password: string;
  fullName: string;
  roleKey: RoleKey;
  showroomId?: number;
  department?: string;
  phone?: string;
  email?: string;
  avatarUrl?: string;
  avatarPublicId?: string;
  cvUrl?: string;
  cvPublicId?: string;
  contractUrl?: string;
  contractPublicId?: string;
  jobLevel?: string;
  baseSalary?: number;
  salaryAllowances?: number;
  salaryNotes?: string;
  hireDate?: string | null;
  interviewCandidateId?: number;
}

export interface UpdateEmployeeDto {
  username?: string;
  password?: string;
  fullName?: string;
  roleKey?: RoleKey;
  showroomId?: number;
  department?: string;
  phone?: string;
  email?: string;
  avatarUrl?: string;
  avatarPublicId?: string;
  cvUrl?: string;
  cvPublicId?: string;
  contractUrl?: string;
  contractPublicId?: string;
  jobLevel?: string;
  baseSalary?: number;
  salaryAllowances?: number;
  salaryNotes?: string;
  hireDate?: string | null;
  interviewCandidateId?: number;
}

interface EmployeeRow {
  id: number;
  employee_code: string | null;
  username: string;
  full_name: string;
  role: string;
  role_key: RoleKey;
  department: string;
  showroom_id: number | null;
  showroom_name?: string | null;
  phone: string | null;
  email: string | null;
  avatar_url: string | null;
  avatar_public_id?: string | null;
  cv_url: string | null;
  cv_public_id?: string | null;
  contract_url: string | null;
  contract_public_id?: string | null;
  job_level?: string | null;
  base_salary?: string | null;
  salary_allowances?: string | null;
  salary_notes?: string | null;
  hire_date?: string | null;
  invoices_count?: string;
  invoices_total?: string;
}

function toAuthEmployee(
  row: EmployeeRow,
  includeSalary = true,
): AuthEmployee & {
  invoicesCount: number;
  invoicesTotal: number;
  baseSalary?: number;
  salaryAllowances?: number;
  salaryNotes?: string | null;
  hireDate?: string | null;
} {
  const base: AuthEmployee & {
    invoicesCount: number;
    invoicesTotal: number;
    baseSalary?: number;
    salaryAllowances?: number;
    salaryNotes?: string | null;
    hireDate?: string | null;
  } = {
    id: row.id,
    employeeCode: row.employee_code,
    username: row.username,
    fullName: row.full_name,
    role: row.role,
    roleKey: row.role_key,
    department: row.showroom_name || row.department,
    showroomId: row.showroom_id,
    showroomName: row.showroom_name || row.department,
    phone: row.phone,
    email: row.email,
    avatarUrl: row.avatar_url,
    cvUrl: row.cv_url,
    contractUrl: row.contract_url,
    jobLevel: row.job_level || null,
    invoicesCount: Number(row.invoices_count || 0),
    invoicesTotal: Number(row.invoices_total || 0),
  };
  if (includeSalary) {
    base.baseSalary = Number(row.base_salary || 0);
    base.salaryAllowances = Number(row.salary_allowances || 0);
    base.salaryNotes = row.salary_notes || null;
    base.hireDate = row.hire_date || null;
  }
  return base;
}

const BASE_SELECT = `
  SELECT e.id, e.employee_code, e.username, e.full_name, COALESCE(r.label, e.role) AS role,
         e.role_key, e.department, e.showroom_id, s.name AS showroom_name,
         e.phone, e.email, e.avatar_url, e.avatar_public_id,
         e.cv_url, e.cv_public_id, e.contract_url, e.contract_public_id, e.job_level,
         e.base_salary::text, e.salary_allowances::text, e.salary_notes,
         TO_CHAR(e.hire_date, 'YYYY-MM-DD') AS hire_date,
         (SELECT COUNT(*) FROM sales_invoices si WHERE si.employee_id = e.id AND si.status <> 'cancelled') AS invoices_count,
         (SELECT COALESCE(SUM(CASE WHEN si.currency = 'USD' THEN COALESCE(si.total_amount_egp, si.total_amount * COALESCE(si.rate_snapshot, 1)) ELSE si.total_amount END), 0) FROM sales_invoices si WHERE si.employee_id = e.id AND si.status <> 'cancelled') AS invoices_total
  FROM employees e
  LEFT JOIN showrooms s ON s.id = e.showroom_id
  LEFT JOIN job_roles r ON r.role_key = e.role_key
`;

function normalizeMoney(value: number | undefined | null): number | undefined {
  if (value === undefined || value === null) return undefined;
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0) return 0;
  return Number(num.toFixed(2));
}

function normalizeDate(value: string | null | undefined): string | null | undefined {
  if (value === undefined) return undefined;
  if (!value) return null;
  return /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null;
}

@Injectable()
export class EmployeesService {
  constructor(
    private readonly db: DatabaseService,
    private readonly cloudinaryService: CloudinaryService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
  ) {}

  private async resolveRoleLabel(roleKey: RoleKey): Promise<string> {
    const res = await this.db.query<{ label: string }>(
      'SELECT label FROM job_roles WHERE role_key = $1 LIMIT 1',
      [roleKey],
    );
    if (res.rows[0]?.label) return res.rows[0].label;
    const fallback: Record<RoleKey, string> = {
      gm: 'المدير العام',
      hr: 'مدير الموارد البشرية',
      sales_manager: 'مدير المبيعات',
      sales: 'موظف مبيعات',
      production: 'الإنتاج',
      marketing_manager: 'مدير التسويق',
      marketing: 'التسويق',
    };
    return fallback[roleKey];
  }

  private async resolveShowroom(
    showroomId?: number,
    fallbackName?: string,
  ): Promise<{ id: number | null; name: string }> {
    if (showroomId) {
      const res = await this.db.query<{ id: number; name: string }>(
        'SELECT id, name FROM showrooms WHERE id = $1 LIMIT 1',
        [Number(showroomId)],
      );
      if (!res.rows[0]) {
        throw new BadRequestException('المعرض المختار غير موجود');
      }
      return res.rows[0];
    }
    const first = await this.db.query<{ id: number; name: string }>(
      'SELECT id, name FROM showrooms ORDER BY id ASC LIMIT 1',
    );
    if (first.rows[0]) {
      return first.rows[0];
    }
    return { id: null, name: fallbackName?.trim() || 'معرض المقطم' };
  }

  async findAll(requester: TokenPayload): Promise<AuthEmployee[]> {
    const includeSalary = ['gm', 'hr'].includes(requester.roleKey);
    if (requester.roleKey === 'sales_manager') {
      const result = await this.db.query<EmployeeRow>(
        `${BASE_SELECT} WHERE e.role_key = 'sales' ORDER BY e.id ASC`,
      );
      return result.rows.map((row) => toAuthEmployee(row, includeSalary));
    }

    const result = await this.db.query<EmployeeRow>(
      `${BASE_SELECT} ORDER BY e.id ASC`,
    );
    return result.rows.map((row) => toAuthEmployee(row, includeSalary));
  }

  async findOne(id: number, requester: TokenPayload): Promise<AuthEmployee> {
    const result = await this.db.query<EmployeeRow>(
      `${BASE_SELECT} WHERE e.id = $1`,
      [id],
    );
    const row = result.rows[0];
    if (!row) {
      throw new NotFoundException('الموظف غير موجود');
    }
    if (requester.roleKey === 'sales_manager' && row.role_key !== 'sales') {
      throw new ForbiddenException('مدير المبيعات يمكنه معاينة موظفي المبيعات فقط');
    }
    return toAuthEmployee(row, ['gm', 'hr'].includes(requester.roleKey));
  }

  async findEmployeeEvaluations(id: number, requester: TokenPayload) {
    await this.findOne(id, requester);
    const res = await this.db.query<{
      id: number;
      eval_date: string;
      rating: number;
      daily_note: string;
      evaluator_name: string;
      created_at: string;
    }>(
      `SELECT ev.id, ev.eval_date::text, ev.rating, ev.daily_note,
              evr.full_name AS evaluator_name, ev.created_at
       FROM employee_evaluations ev
       JOIN employees evr ON evr.id = ev.evaluator_id
       WHERE ev.employee_id = $1
       ORDER BY ev.eval_date DESC, ev.created_at DESC
       LIMIT 50`,
      [id],
    );
    return res.rows.map((r) => ({
      id: r.id,
      evalDate: r.eval_date,
      rating: r.rating,
      dailyNote: r.daily_note,
      evaluatorName: r.evaluator_name,
      createdAt: r.created_at,
    }));
  }

  async findEmployeePerformance(id: number, requester: TokenPayload) {
    const emp = await this.findOne(id, requester);
    if (emp.roleKey === 'gm') {
      return {
        isGmExempt: true,
        summary: {
          totalCustomers: 0,
          totalNotes: 0,
          evalCount: 0,
          avgRating: null,
          performanceScore: null,
        },
        timeline: [],
      };
    }

    const [statsRes, evalDaysRes, custDaysRes] = await Promise.all([
      this.db.query<{
        total_customers: string;
        total_notes: string;
        eval_count: string;
        avg_rating: string | null;
      }>(
        `SELECT
           (SELECT COUNT(DISTINCT c.id) FROM customers c WHERE c.assigned_sales_id = $1 OR c.created_by_id = $1) AS total_customers,
           (SELECT COUNT(*) FROM customer_notes n WHERE n.author_id = $1) AS total_notes,
           (SELECT COUNT(*) FROM employee_evaluations ev WHERE ev.employee_id = $1) AS eval_count,
           (SELECT ROUND(AVG(ev.rating)::numeric, 2) FROM employee_evaluations ev WHERE ev.employee_id = $1) AS avg_rating`,
        [id],
      ),
      this.db.query<{ day: string; avg_rating: string }>(
        `SELECT eval_date::text AS day, ROUND(AVG(rating)::numeric, 2) AS avg_rating
         FROM employee_evaluations
         WHERE employee_id = $1
         GROUP BY eval_date
         ORDER BY eval_date ASC`,
        [id],
      ),
      this.db.query<{ day: string; added: string }>(
        `SELECT created_at::date::text AS day, COUNT(DISTINCT id) AS added
         FROM customers
         WHERE assigned_sales_id = $1 OR created_by_id = $1
         GROUP BY created_at::date
         ORDER BY created_at::date ASC`,
        [id],
      ),
    ]);

    const s = statsRes.rows[0];
    const totalCustomers = Number(s?.total_customers ?? 0);
    const totalNotes = Number(s?.total_notes ?? 0);
    const evalCount = Number(s?.eval_count ?? 0);
    const avgRating = s?.avg_rating ? Number(s.avg_rating) : null;

    const daySet = new Set<string>();
    const ratingByDay = new Map<string, number>();
    const custByDay = new Map<string, number>();

    for (const r of evalDaysRes.rows) {
      daySet.add(r.day);
      ratingByDay.set(r.day, Number(r.avg_rating));
    }
    for (const c of custDaysRes.rows) {
      daySet.add(c.day);
      custByDay.set(c.day, Number(c.added));
    }

    const sortedDays = Array.from(daySet).sort();
    let runningCustomers = 0;
    let lastRating = avgRating ?? 0;
    const maxCust = Math.max(1, totalCustomers);

    const timeline = sortedDays.map((day) => {
      const added = custByDay.get(day) ?? 0;
      runningCustomers += added;
      const dayRating = ratingByDay.get(day) ?? null;
      if (dayRating !== null) {
        lastRating = dayRating;
      }
      const ratingPart = lastRating > 0 ? (lastRating / 5) * 60 : 0;
      const custPart = Math.min(1, runningCustomers / maxCust) * 40;
      return {
        date: day,
        avgRating: dayRating,
        customersAdded: added,
        cumulativeCustomers: runningCustomers,
        performanceIndex: Math.round(ratingPart + custPart),
      };
    });

    const ratingPart = avgRating !== null ? (avgRating / 5) * 60 : 0;
    const custPart = totalCustomers > 0 ? Math.min(1, totalCustomers / 10) * 40 : 0;

    return {
      isGmExempt: false,
      summary: {
        totalCustomers,
        totalNotes,
        evalCount,
        avgRating,
        performanceScore: Math.round(ratingPart + custPart),
      },
      timeline,
    };
  }

  async create(
    dto: CreateEmployeeDto,
    requester: TokenPayload,
  ): Promise<AuthEmployee> {
    const username = dto.username?.trim().toLowerCase();
    const fullName = dto.fullName?.trim();
    const roleKey = dto.roleKey;

    if (!username || !dto.password || !fullName) {
      throw new BadRequestException(
        'الاسم واسم المستخدم وكلمة المرور مطلوبة',
      );
    }
    if (
      ![
        'gm',
        'hr',
        'sales_manager',
        'sales',
        'production',
        'marketing_manager',
        'marketing',
      ].includes(roleKey)
    ) {
      throw new BadRequestException('الرتبة الوظيفية غير صالحة');
    }
    if (requester.roleKey === 'sales_manager' && roleKey !== 'sales') {
      throw new ForbiddenException('مدير المبيعات يمكنه إضافة موظفي مبيعات (Sales) فقط');
    }

    const [role, showroom] = await Promise.all([
      this.resolveRoleLabel(roleKey),
      this.resolveShowroom(dto.showroomId, dto.department),
    ]);

    const canManageSalary = ['gm', 'hr'].includes(requester.roleKey);
    const baseSalary = canManageSalary
      ? normalizeMoney(dto.baseSalary) ?? 0
      : 0;
    const salaryAllowances = canManageSalary
      ? normalizeMoney(dto.salaryAllowances) ?? 0
      : 0;
    const hireDate = canManageSalary ? normalizeDate(dto.hireDate) ?? null : null;
    const salaryNotes = canManageSalary ? dto.salaryNotes?.trim() || null : null;

    try {
      const ins = await this.db.query<{ id: number }>(
        `INSERT INTO employees (
           username, full_name, role, role_key, department, showroom_id, phone, email,
           avatar_url, avatar_public_id, cv_url, cv_public_id, contract_url, contract_public_id,
           job_level, password_hash, base_salary, salary_allowances, salary_notes, hire_date
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20::date)
         RETURNING id`,
        [
          username,
          fullName,
          role,
          roleKey,
          showroom.name,
          showroom.id,
          dto.phone?.trim() || null,
          dto.email?.trim() || null,
          dto.avatarUrl || null,
          dto.avatarPublicId || null,
          dto.cvUrl || null,
          dto.cvPublicId || null,
          dto.contractUrl || null,
          dto.contractPublicId || null,
          dto.jobLevel?.trim() || null,
          hashPassword(dto.password),
          baseSalary,
          salaryAllowances,
          salaryNotes,
          hireDate,
        ],
      );
      const newId = ins.rows[0].id;
      const prefix =
        roleKey === 'gm'
          ? 'GM'
          : roleKey === 'hr'
            ? 'HR'
            : roleKey === 'sales_manager'
              ? 'SM'
              : roleKey === 'production'
                ? 'PR'
                : roleKey === 'marketing_manager'
                  ? 'MM'
                  : roleKey === 'marketing'
                    ? 'MK'
                    : 'S';
      const empCode = `${prefix}-${String(newId).padStart(4, '0')}`;
      await this.db.query(
        'UPDATE employees SET employee_code = $1 WHERE id = $2',
        [empCode, newId],
      );

      if (dto.interviewCandidateId) {
        await this.db.query(
          `UPDATE hr_candidates
           SET hired_employee_id = $1, status = 'تم التعيين', updated_at = NOW()
           WHERE id = $2`,
          [newId, Number(dto.interviewCandidateId)],
        );
      }

      const res = await this.db.query<EmployeeRow>(
        `${BASE_SELECT} WHERE e.id = $1`,
        [newId],
      );
      const createdEmp = toAuthEmployee(res.rows[0], canManageSalary);
      await this.notifications.safeDispatch({
        roleKeys: ['hr', 'gm'],
        excludeActorId: requester.sub,
        actorId: requester.sub,
        actorName: requester.username,
        type: 'employee_created',
        category: 'hr',
        priority: 'normal',
        title: `انضمام موظف جديد: ${createdEmp.fullName}`,
        message: `تم إضافة الموظف ${createdEmp.fullName} (${createdEmp.role}) إلى ${createdEmp.department}`,
        actionUrl: `/hr/employees/${newId}`,
        entityType: 'employee',
        entityId: newId,
      });
      return createdEmp;
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code;
      if (code === '23505') {
        throw new ConflictException('اسم المستخدم مستخدم بالفعل');
      }
      throw err;
    }
  }

  async update(
    id: number,
    dto: UpdateEmployeeDto,
    requester: TokenPayload,
  ): Promise<AuthEmployee> {
    const existingRes = await this.db.query<EmployeeRow>(
      `${BASE_SELECT} WHERE e.id = $1`,
      [id],
    );
    const existing = existingRes.rows[0];
    if (!existing) {
      throw new NotFoundException('الموظف غير موجود');
    }
    if (requester.roleKey === 'sales_manager' && existing.role_key !== 'sales') {
      throw new ForbiddenException('مدير المبيعات يمكنه تعديل موظفي المبيعات فقط');
    }

    const nextUsername = dto.username?.trim().toLowerCase() || existing.username;
    const nextFullName = dto.fullName?.trim() || existing.full_name;
    const nextRoleKey = dto.roleKey ?? existing.role_key;
    if (
      ![
        'gm',
        'hr',
        'sales_manager',
        'sales',
        'production',
        'marketing_manager',
        'marketing',
      ].includes(nextRoleKey)
    ) {
      throw new BadRequestException('الرتبة الوظيفية غير صالحة');
    }
    if (requester.roleKey === 'sales_manager' && nextRoleKey !== 'sales') {
      throw new ForbiddenException(
        'مدير المبيعات لا يمكنه تغيير الرتبة الوظيفية لغير السيلز',
      );
    }

    const [nextRole, showroom] = await Promise.all([
      this.resolveRoleLabel(nextRoleKey),
      dto.showroomId
        ? this.resolveShowroom(dto.showroomId)
        : Promise.resolve({
            id: existing.showroom_id,
            name: existing.showroom_name || existing.department,
          }),
    ]);

    const nextPhone =
      dto.phone !== undefined ? dto.phone.trim() || null : existing.phone;
    const nextEmail =
      dto.email !== undefined ? dto.email.trim() || null : existing.email;

    const nextAvatarUrl =
      dto.avatarUrl !== undefined ? dto.avatarUrl || null : existing.avatar_url;
    const nextAvatarPid =
      dto.avatarPublicId !== undefined
        ? dto.avatarPublicId || null
        : existing.avatar_public_id ?? null;

    const nextCvUrl =
      dto.cvUrl !== undefined ? dto.cvUrl || null : existing.cv_url;
    const nextCvPid =
      dto.cvPublicId !== undefined
        ? dto.cvPublicId || null
        : existing.cv_public_id ?? null;

    const nextContractUrl =
      dto.contractUrl !== undefined
        ? dto.contractUrl || null
        : existing.contract_url;
    const nextContractPid =
      dto.contractPublicId !== undefined
        ? dto.contractPublicId || null
        : existing.contract_public_id ?? null;

    const canManageSalary = ['gm', 'hr'].includes(requester.roleKey);
    const nextBaseSalary = canManageSalary
      ? normalizeMoney(dto.baseSalary) ?? Number(existing.base_salary || 0)
      : Number(existing.base_salary || 0);
    const nextAllowances = canManageSalary
      ? normalizeMoney(dto.salaryAllowances) ??
        Number(existing.salary_allowances || 0)
      : Number(existing.salary_allowances || 0);
    const nextSalaryNotes = canManageSalary
      ? dto.salaryNotes !== undefined
        ? dto.salaryNotes.trim() || null
        : existing.salary_notes ?? null
      : existing.salary_notes ?? null;
    const nextHireDate = canManageSalary
      ? normalizeDate(dto.hireDate) !== undefined
        ? normalizeDate(dto.hireDate)
        : existing.hire_date ?? null
      : existing.hire_date ?? null;

    try {
      const hasPassword = Boolean(dto.password && dto.password.trim().length > 0);
      const baseParams = [
        nextUsername,
        nextFullName,
        nextRole,
        nextRoleKey,
        showroom.name,
        showroom.id,
        nextPhone,
        nextEmail,
        nextAvatarUrl,
        nextAvatarPid,
        nextCvUrl,
        nextCvPid,
        nextContractUrl,
        nextContractPid,
        nextBaseSalary,
        nextAllowances,
        nextSalaryNotes,
        nextHireDate,
      ];

      if (hasPassword) {
        await this.db.query(
          `UPDATE employees
           SET username = $1, full_name = $2, role = $3, role_key = $4,
               department = $5, showroom_id = $6, phone = $7, email = $8,
               avatar_url = $9, avatar_public_id = $10,
               cv_url = $11, cv_public_id = $12,
               contract_url = $13, contract_public_id = $14,
               base_salary = $15, salary_allowances = $16, salary_notes = $17,
               hire_date = $18::date,
               password_hash = $19
           WHERE id = $20`,
          [...baseParams, hashPassword(dto.password!), id],
        );
      } else {
        await this.db.query(
          `UPDATE employees
           SET username = $1, full_name = $2, role = $3, role_key = $4,
               department = $5, showroom_id = $6, phone = $7, email = $8,
               avatar_url = $9, avatar_public_id = $10,
               cv_url = $11, cv_public_id = $12,
               contract_url = $13, contract_public_id = $14,
               base_salary = $15, salary_allowances = $16, salary_notes = $17,
               hire_date = $18::date
           WHERE id = $19`,
          [...baseParams, id],
        );
      }

      const updated = await this.db.query<EmployeeRow>(
        `${BASE_SELECT} WHERE e.id = $1`,
        [id],
      );
      return toAuthEmployee(updated.rows[0], canManageSalary);
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code;
      if (code === '23505') {
        throw new ConflictException('اسم المستخدم مستخدم بالفعل');
      }
      throw err;
    }
  }

  async remove(
    id: number,
    requester: TokenPayload,
  ): Promise<{ deleted: boolean; id: number }> {
    if (id === requester.sub) {
      throw new BadRequestException('لا يمكنك حذف حسابك الحالي');
    }
    const empRes = await this.db.query<{
      id: number;
      full_name: string;
      role_key: string;
    }>('SELECT id, full_name, role_key FROM employees WHERE id = $1', [id]);
    const emp = empRes.rows[0];
    if (!emp) {
      throw new NotFoundException('الموظف غير موجود');
    }
    if (requester.roleKey === 'sales_manager' && emp.role_key !== 'sales') {
      throw new ForbiddenException('مدير المبيعات يمكنه حذف موظفي المبيعات فقط');
    }

    const custRes = await this.db.query<{ full_name: string }>(
      'SELECT full_name FROM customers WHERE assigned_sales_id = $1 ORDER BY id ASC',
      [id],
    );
    if (custRes.rows.length > 0) {
      const sample = custRes.rows
        .slice(0, 3)
        .map((c) => c.full_name)
        .join('، ');
      throw new ConflictException(
        `لا يمكن حذف الموظف "${emp.full_name}" لوجود ${custRes.rows.length} عميل مسندين إليه (${sample}). انقل العملاء لموظف آخر من صفحة نقل العملاء أولاً.`,
      );
    }

    const result = await this.db.query<{
      id: number;
      avatar_public_id: string | null;
      cv_public_id: string | null;
      contract_public_id: string | null;
    }>(
      `DELETE FROM employees WHERE id = $1
       RETURNING id, avatar_public_id, cv_public_id, contract_public_id`,
      [id],
    );
    if (result.rowCount === 0) {
      throw new NotFoundException('الموظف غير موجود');
    }

    const row = result.rows[0];
    for (const pid of [
      row.avatar_public_id,
      row.cv_public_id,
      row.contract_public_id,
    ]) {
      if (pid) {
        await this.cloudinaryService.deleteImage(pid).catch(() => undefined);
      }
    }

    await this.audit.log({
      actor: requester,
      category: 'permissions',
      action: 'delete',
      entityType: 'employee',
      entityId: id,
      entityLabel: emp.full_name,
      summary: `حذف حساب الموظف "${emp.full_name}" (${emp.role_key})`,
      beforeData: { id: emp.id, fullName: emp.full_name, roleKey: emp.role_key },
      afterData: null,
    });

    return { deleted: true, id };
  }

  async findAllCandidates(filters: {
    q?: string;
    status?: string;
    targetRoleKey?: string;
    jobLevel?: string;
    formId?: number;
    source?: string;
  }) {
    const q = filters.q?.trim() || null;
    const status = filters.status?.trim() || null;
    const role = filters.targetRoleKey?.trim() || null;
    const formId = filters.formId || null;
    const source = filters.source?.trim() || null;

    const res = await this.db.query<{
      id: number;
      full_name: string;
      phone: string;
      email: string | null;
      target_role_key: string | null;
      job_level: string | null;
      interview_date: string | null;
      status: string;
      rating: number | null;
      cv_url: string | null;
      cv_public_id: string | null;
      notes: string | null;
      form_id: number | null;
      form_title: string | null;
      form_answers: Record<string, unknown> | null;
      interview_form_id: number | null;
      interview_form_answers: Record<string, unknown> | null;
      hired_employee_id: number | null;
      created_at: string;
      updated_at: string;
    }>(
      `SELECT c.id, c.full_name, c.phone, c.email, c.target_role_key, c.job_level, c.interview_date::text,
              c.status, c.rating, c.cv_url, c.cv_public_id, c.notes,
              c.form_id, f.title AS form_title, c.form_answers,
              c.interview_form_id, c.interview_form_answers, c.hired_employee_id,
              c.created_at, c.updated_at
       FROM hr_candidates c
       LEFT JOIN hr_interview_forms f ON f.id = c.form_id
       WHERE ($1::text IS NULL OR c.full_name ILIKE '%' || $1 || '%' OR c.phone ILIKE '%' || $1 || '%' OR COALESCE(c.notes, '') ILIKE '%' || $1 || '%')
         AND ($2::text IS NULL OR c.status = $2)
         AND ($3::text IS NULL OR c.target_role_key = $3)
         AND ($4::int IS NULL OR c.form_id = $4)
         AND ($5::text IS NULL OR ($5 = 'form' AND c.form_id IS NOT NULL) OR ($5 = 'manual' AND c.form_id IS NULL))
         AND ($6::text IS NULL OR c.job_level = $6)
       ORDER BY c.id DESC`,
      [q, status, role, formId, source, filters.jobLevel?.trim() || null],
    );

    return res.rows.map((r) => ({
      id: r.id,
      fullName: r.full_name,
      phone: r.phone,
      email: r.email,
      targetRoleKey: r.target_role_key,
      jobLevel: r.job_level,
      interviewDate: r.interview_date,
      status: r.status,
      rating: r.rating,
      cvUrl: r.cv_url,
      cvPublicId: r.cv_public_id,
      notes: r.notes,
      formId: r.form_id,
      formTitle: r.form_title,
      formAnswers: r.form_answers,
      interviewFormId: r.interview_form_id,
      interviewFormAnswers: r.interview_form_answers,
      hiredEmployeeId: r.hired_employee_id,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    }));
  }

  async findOneCandidate(id: number) {
    const res = await this.db.query<{
      id: number;
      full_name: string;
      phone: string;
      email: string | null;
      target_role_key: string | null;
      job_level: string | null;
      interview_date: string | null;
      status: string;
      rating: number | null;
      cv_url: string | null;
      cv_public_id: string | null;
      notes: string | null;
      form_id: number | null;
      form_title: string | null;
      form_fields: unknown[] | null;
      form_answers: Record<string, unknown> | null;
      interview_form_id: number | null;
      interview_form_title: string | null;
      interview_form_answers: Record<string, unknown> | null;
      hired_employee_id: number | null;
      hired_employee_name: string | null;
      created_at: string;
      updated_at: string;
    }>(
      `SELECT c.id, c.full_name, c.phone, c.email, c.target_role_key, c.job_level, c.interview_date::text,
              c.status, c.rating, c.cv_url, c.cv_public_id, c.notes,
              c.form_id, f.title AS form_title, f.fields_json AS form_fields, c.form_answers,
              c.interview_form_id, inf.title AS interview_form_title, c.interview_form_answers,
              c.hired_employee_id, e.full_name AS hired_employee_name,
              c.created_at, c.updated_at
       FROM hr_candidates c
       LEFT JOIN hr_interview_forms f ON f.id = c.form_id
       LEFT JOIN hr_interview_forms inf ON inf.id = c.interview_form_id
       LEFT JOIN employees e ON e.id = c.hired_employee_id
       WHERE c.id = $1`,
      [id],
    );
    const r = res.rows[0];
    if (!r) {
      throw new NotFoundException('سجل المتقدم غير موجود');
    }
    return {
      id: r.id,
      fullName: r.full_name,
      phone: r.phone,
      email: r.email,
      targetRoleKey: r.target_role_key,
      jobLevel: r.job_level,
      interviewDate: r.interview_date,
      status: r.status,
      rating: r.rating,
      cvUrl: r.cv_url,
      cvPublicId: r.cv_public_id,
      notes: r.notes,
      formId: r.form_id,
      formTitle: r.form_title,
      formFields: Array.isArray(r.form_fields) ? r.form_fields : [],
      formAnswers: r.form_answers,
      interviewFormId: r.interview_form_id,
      interviewFormTitle: r.interview_form_title,
      interviewFormAnswers: r.interview_form_answers,
      hiredEmployeeId: r.hired_employee_id,
      hiredEmployeeName: r.hired_employee_name,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    };
  }

  async createCandidate(
    dto: {
      fullName: string;
      phone: string;
      email?: string;
      targetRoleKey?: string;
      interviewDate?: string;
      status?: string;
      rating?: number | null;
      cvUrl?: string;
      cvPublicId?: string;
      notes?: string;
    },
    requester: TokenPayload,
  ) {
    const fullName = dto.fullName?.trim();
    const phone = dto.phone?.trim();
    if (!fullName || !phone) {
      throw new BadRequestException('اسم المتقدم ورقم الهاتف مطلوبان');
    }

    const interviewDate =
      dto.interviewDate && /^\d{4}-\d{2}-\d{2}$/.test(dto.interviewDate)
        ? dto.interviewDate
        : null;
    const rating =
      dto.rating !== undefined && dto.rating !== null ? Number(dto.rating) : null;
    if (rating !== null && (rating < 1 || rating > 5)) {
      throw new BadRequestException('التقييم يجب أن يكون بين 1 و 5');
    }

    const res = await this.db.query<{ id: number }>(
      `INSERT INTO hr_candidates (
         full_name, phone, email, target_role_key, interview_date, status,
         rating, cv_url, cv_public_id, notes, created_by_id
       )
       VALUES ($1, $2, $3, $4, $5::date, $6, $7, $8, $9, $10, $11)
       RETURNING id`,
      [
        fullName,
        phone,
        dto.email?.trim() || null,
        dto.targetRoleKey?.trim() || null,
        interviewDate,
        dto.status?.trim() || 'جديد',
        rating,
        dto.cvUrl?.trim() || null,
        dto.cvPublicId?.trim() || null,
        dto.notes?.trim() || null,
        requester.sub,
      ],
    );

    return this.findOneCandidate(res.rows[0].id);
  }

  async updateCandidate(
    id: number,
    dto: {
      fullName?: string;
      phone?: string;
      email?: string;
      targetRoleKey?: string;
      jobLevel?: string;
      interviewDate?: string;
      status?: string;
      rating?: number | null;
      cvUrl?: string;
      cvPublicId?: string;
      notes?: string;
      interviewFormId?: number | null;
      interviewFormAnswers?: Record<string, unknown> | null;
    },
  ) {
    const cur = await this.findOneCandidate(id);
    const nextDate =
      dto.interviewDate !== undefined
        ? /^\d{4}-\d{2}-\d{2}$/.test(dto.interviewDate)
          ? dto.interviewDate
          : null
        : cur.interviewDate;
    const nextRating =
      dto.rating !== undefined
        ? dto.rating !== null
          ? Number(dto.rating)
          : null
        : cur.rating;
    if (nextRating !== null && (nextRating < 1 || nextRating > 5)) {
      throw new BadRequestException('التقييم يجب أن يكون بين 1 و 5');
    }

    await this.db.query(
      `UPDATE hr_candidates
       SET full_name = $1,
           phone = $2,
           email = $3,
           target_role_key = $4,
           job_level = $5,
           interview_date = $6::date,
           status = $7,
           rating = $8,
           cv_url = $9,
           cv_public_id = $10,
           notes = $11,
           interview_form_id = $12,
           interview_form_answers = $13::jsonb,
           updated_at = NOW()
       WHERE id = $14`,
      [
        dto.fullName?.trim() || cur.fullName,
        dto.phone?.trim() || cur.phone,
        dto.email !== undefined ? dto.email.trim() || null : cur.email,
        dto.targetRoleKey !== undefined
          ? dto.targetRoleKey.trim() || null
          : cur.targetRoleKey,
        dto.jobLevel !== undefined ? dto.jobLevel.trim() || null : cur.jobLevel,
        nextDate,
        dto.status?.trim() || cur.status,
        nextRating,
        dto.cvUrl !== undefined ? dto.cvUrl.trim() || null : cur.cvUrl,
        dto.cvPublicId !== undefined
          ? dto.cvPublicId.trim() || null
          : cur.cvPublicId,
        dto.notes !== undefined ? dto.notes.trim() || null : cur.notes,
        dto.interviewFormId !== undefined ? dto.interviewFormId : cur.interviewFormId,
        dto.interviewFormAnswers !== undefined
          ? JSON.stringify(dto.interviewFormAnswers)
          : cur.interviewFormAnswers
            ? JSON.stringify(cur.interviewFormAnswers)
            : null,
        id,
      ],
    );

    return this.findOneCandidate(id);
  }

  async deleteCandidate(id: number) {
    const cur = await this.findOneCandidate(id);
    await this.db.query('DELETE FROM hr_candidates WHERE id = $1', [id]);
    if (cur.cvPublicId) {
      await this.cloudinaryService.deleteImage(cur.cvPublicId).catch(() => undefined);
    }

    return { deleted: true, id };
  }

  async findEmployeeInterview(employeeId: number, requester: TokenPayload) {
    if (
      requester.sub !== employeeId &&
      !['gm', 'hr', 'sales_manager'].includes(requester.roleKey)
    ) {
      throw new ForbiddenException('ليس لديك صلاحية عرض سجل المقابلة');
    }

    const res = await this.db.query<{
      id: number;
      full_name: string;
      phone: string;
      email: string | null;
      target_role_key: string | null;
      job_level: string | null;
      interview_date: string | null;
      status: string;
      rating: number | null;
      cv_url: string | null;
      notes: string | null;
      form_id: number | null;
      form_title: string | null;
      form_fields: unknown[] | null;
      form_answers: Record<string, unknown> | null;
      interview_form_id: number | null;
      interview_form_title: string | null;
      interview_form_answers: Record<string, unknown> | null;
      created_at: string;
    }>(
      `SELECT c.id, c.full_name, c.phone, c.email, c.target_role_key, c.job_level, c.interview_date::text,
              c.status, c.rating, c.cv_url, c.notes, c.form_id, f.title AS form_title,
              f.fields_json AS form_fields, c.form_answers,
              c.interview_form_id, inf.title AS interview_form_title, c.interview_form_answers,
              c.created_at
       FROM hr_candidates c
       LEFT JOIN hr_interview_forms f ON f.id = c.form_id
       LEFT JOIN hr_interview_forms inf ON inf.id = c.interview_form_id
       WHERE c.hired_employee_id = $1
       ORDER BY c.id DESC
       LIMIT 1`,
      [employeeId],
    );
    const r = res.rows[0];
    if (!r) return null;
    return {
      id: r.id,
      fullName: r.full_name,
      phone: r.phone,
      email: r.email,
      targetRoleKey: r.target_role_key,
      jobLevel: r.job_level,
      interviewDate: r.interview_date,
      status: r.status,
      rating: r.rating,
      cvUrl: r.cv_url,
      notes: r.notes,
      formId: r.form_id,
      formTitle: r.form_title,
      formFields: Array.isArray(r.form_fields) ? r.form_fields : [],
      formAnswers: r.form_answers,
      interviewFormId: r.interview_form_id,
      interviewFormTitle: r.interview_form_title,
      interviewFormAnswers: r.interview_form_answers,
      sourceType: r.form_id ? 'form' : 'manual',
      hasInterview: Boolean(
        r.interview_date ||
          r.rating ||
          ['تمت المقابلة', 'مقبول / فرصة تعيين', 'تم التعيين'].includes(r.status),
      ),
      createdAt: r.created_at,
    };
  }

  async listInterviewForms(filters?: {
    formType?: string;
    targetRoleKey?: string;
    jobLevel?: string;
  }) {
    const formType = filters?.formType?.trim() || null;
    const targetRoleKey = filters?.targetRoleKey?.trim() || null;
    const jobLevel = filters?.jobLevel?.trim() || null;

    const res = await this.db.query<{
      id: number;
      public_token: string;
      title: string;
      description: string | null;
      target_role_key: string | null;
      job_level: string | null;
      form_type: string;
      is_active: boolean;
      theme_color: string | null;
      submit_label: string | null;
      allow_cv_upload: boolean;
      fields_json: unknown[];
      submissions_count: string;
      interviewed_count: string;
      hired_count: string;
      created_at: string;
      updated_at: string;
    }>(
      `SELECT f.id, f.public_token, f.title, f.description, f.target_role_key, f.job_level, f.form_type,
              f.is_active, f.theme_color, f.submit_label, f.allow_cv_upload, f.fields_json,
              COUNT(c.id)::text AS submissions_count,
              COUNT(c.id) FILTER (WHERE c.status IN ('مجدول للمقابلة', 'تمت المقابلة', 'مقبول / فرصة تعيين', 'تم التعيين'))::text AS interviewed_count,
              COUNT(c.id) FILTER (WHERE c.hired_employee_id IS NOT NULL OR c.status = 'تم التعيين')::text AS hired_count,
              f.created_at, f.updated_at
       FROM hr_interview_forms f
       LEFT JOIN hr_candidates c ON c.form_id = f.id OR c.interview_form_id = f.id
       WHERE ($1::text IS NULL OR f.form_type = $1)
         AND ($2::text IS NULL OR f.target_role_key = $2)
         AND ($3::text IS NULL OR f.job_level = $3)
       GROUP BY f.id
       ORDER BY f.id DESC`,
      [formType, targetRoleKey, jobLevel],
    );
    return res.rows.map((r) => ({
      id: r.id,
      publicToken: r.public_token,
      title: r.title,
      description: r.description,
      targetRoleKey: r.target_role_key,
      jobLevel: r.job_level,
      formType: (r.form_type === 'interview' ? 'interview' : 'application') as 'application' | 'interview',
      isActive: r.is_active,
      themeColor: r.theme_color || 'indigo',
      submitLabel: r.submit_label || 'إرسال طلب التوظيف',
      allowCvUpload: Boolean(r.allow_cv_upload),
      fields: Array.isArray(r.fields_json) ? r.fields_json : [],
      submissionsCount: Number(r.submissions_count || 0),
      interviewedCount: Number(r.interviewed_count || 0),
      hiredCount: Number(r.hired_count || 0),
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    }));
  }

  async getInterviewForm(id: number) {
    const res = await this.db.query<{
      id: number;
      public_token: string;
      title: string;
      description: string | null;
      target_role_key: string | null;
      job_level: string | null;
      form_type: string;
      is_active: boolean;
      theme_color: string | null;
      submit_label: string | null;
      allow_cv_upload: boolean;
      fields_json: unknown[];
      created_at: string;
      updated_at: string;
    }>(
      `SELECT id, public_token, title, description, target_role_key, job_level, form_type, is_active,
              theme_color, submit_label, allow_cv_upload, fields_json, created_at, updated_at
       FROM hr_interview_forms WHERE id = $1`,
      [id],
    );
    const r = res.rows[0];
    if (!r) throw new NotFoundException('نموذج التقديم غير موجود');
    return {
      id: r.id,
      publicToken: r.public_token,
      title: r.title,
      description: r.description,
      targetRoleKey: r.target_role_key,
      jobLevel: r.job_level,
      formType: (r.form_type === 'interview' ? 'interview' : 'application') as 'application' | 'interview',
      isActive: r.is_active,
      themeColor: r.theme_color || 'indigo',
      submitLabel: r.submit_label || 'إرسال طلب التوظيف',
      allowCvUpload: Boolean(r.allow_cv_upload),
      fields: Array.isArray(r.fields_json) ? r.fields_json : [],
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    };
  }

  async getInterviewFormAnalytics(id: number) {
    const form = await this.getInterviewForm(id);
    const submissions = await this.findAllCandidates({ formId: id });
    const statusBreakdown: Record<string, number> = {};
    for (const s of submissions) {
      statusBreakdown[s.status] = (statusBreakdown[s.status] || 0) + 1;
    }

    const fieldStats: Record<string, Record<string, number>> = {};
    for (const f of form.fields as Array<{ id?: string; label?: string; type?: string }>) {
      if (!f?.label) continue;
      if (f.type === 'radio' || f.type === 'select' || f.type === 'checkbox') {
        const counts: Record<string, number> = {};
        for (const sub of submissions) {
          const val: unknown = sub.formAnswers?.[f.label];
          if (Array.isArray(val)) {
            for (const item of val as unknown[]) {
              const k = String(item);
              counts[k] = (counts[k] || 0) + 1;
            }
          } else if (val !== undefined && val !== null && String(val).trim() !== '') {
            const k = String(val);
            counts[k] = (counts[k] || 0) + 1;
          }
        }
        fieldStats[f.label] = counts;
      }
    }

    return {
      form,
      totalSubmissions: submissions.length,
      statusBreakdown,
      fieldStats,
      submissions,
    };
  }

  async createInterviewForm(
    dto: {
      title: string;
      description?: string;
      targetRoleKey?: string;
      jobLevel?: string;
      formType?: 'application' | 'interview';
      isActive?: boolean;
      themeColor?: string;
      submitLabel?: string;
      allowCvUpload?: boolean;
      fields: unknown[];
    },
    requester: TokenPayload,
  ) {
    const title = dto.title?.trim();
    if (!title) throw new BadRequestException('عنوان النموذج مطلوب');
    const token = randomBytes(8).toString('hex');
    const fields = Array.isArray(dto.fields) ? dto.fields : [];

    const ins = await this.db.query<{ id: number }>(
      `INSERT INTO hr_interview_forms
       (public_token, title, description, target_role_key, job_level, form_type, is_active, theme_color, submit_label, allow_cv_upload, fields_json, created_by_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb, $12)
       RETURNING id`,
      [
        token,
        title,
        dto.description?.trim() || null,
        dto.targetRoleKey?.trim() || null,
        dto.jobLevel?.trim() || null,
        dto.formType === 'interview' ? 'interview' : 'application',
        dto.isActive ?? true,
        dto.themeColor?.trim() || 'indigo',
        dto.submitLabel?.trim() || 'إرسال طلب التوظيف',
        dto.allowCvUpload ?? false,
        JSON.stringify(fields),
        requester.sub,
      ],
    );
    return this.getInterviewForm(ins.rows[0].id);
  }

  async updateInterviewForm(
    id: number,
    dto: {
      title?: string;
      description?: string;
      targetRoleKey?: string;
      jobLevel?: string;
      formType?: 'application' | 'interview';
      isActive?: boolean;
      themeColor?: string;
      submitLabel?: string;
      allowCvUpload?: boolean;
      fields?: unknown[];
    },
  ) {
    const cur = await this.getInterviewForm(id);
    await this.db.query(
      `UPDATE hr_interview_forms
       SET title = $1,
           description = $2,
           target_role_key = $3,
           job_level = $4,
           form_type = $5,
           is_active = $6,
           theme_color = $7,
           submit_label = $8,
           allow_cv_upload = $9,
           fields_json = $10::jsonb,
           updated_at = NOW()
       WHERE id = $11`,
      [
        dto.title?.trim() || cur.title,
        dto.description !== undefined ? dto.description.trim() || null : cur.description,
        dto.targetRoleKey !== undefined ? dto.targetRoleKey.trim() || null : cur.targetRoleKey,
        dto.jobLevel !== undefined ? dto.jobLevel.trim() || null : cur.jobLevel,
        dto.formType ? (dto.formType === 'interview' ? 'interview' : 'application') : cur.formType,
        dto.isActive ?? cur.isActive,
        dto.themeColor?.trim() || cur.themeColor,
        dto.submitLabel?.trim() || cur.submitLabel,
        dto.allowCvUpload ?? cur.allowCvUpload,
        JSON.stringify(dto.fields !== undefined ? dto.fields : cur.fields),
        id,
      ],
    );
    return this.getInterviewForm(id);
  }

  async deleteInterviewForm(id: number) {
    await this.getInterviewForm(id);
    await this.db.query('DELETE FROM hr_interview_forms WHERE id = $1', [id]);
    return { deleted: true, id };
  }

  async getPublicInterviewForm(token: string) {
    const res = await this.db.query<{
      id: number;
      public_token: string;
      title: string;
      description: string | null;
      target_role_key: string | null;
      is_active: boolean;
      theme_color: string | null;
      submit_label: string | null;
      allow_cv_upload: boolean;
      fields_json: unknown[];
    }>(
      `SELECT id, public_token, title, description, target_role_key, is_active,
              theme_color, submit_label, allow_cv_upload, fields_json
       FROM hr_interview_forms WHERE public_token = $1`,
      [token],
    );
    const r = res.rows[0];
    if (!r || !r.is_active) {
      throw new NotFoundException('نموذج التقديم غير متاح أو تم إغلاقه');
    }
    return {
      id: r.id,
      publicToken: r.public_token,
      title: r.title,
      description: r.description,
      targetRoleKey: r.target_role_key,
      themeColor: r.theme_color || 'indigo',
      submitLabel: r.submit_label || 'إرسال طلب التوظيف',
      allowCvUpload: Boolean(r.allow_cv_upload),
      fields: Array.isArray(r.fields_json) ? r.fields_json : [],
    };
  }

  async uploadPublicFormFile(token: string, file: UploadedFilePayload) {
    await this.getPublicInterviewForm(token);
    if (!file) throw new BadRequestException('الملف مطلوب');
    return this.cloudinaryService.uploadImage(file, 'altayeb-candidates');
  }

  async submitPublicInterviewForm(
    token: string,
    dto: {
      fullName: string;
      phone: string;
      email?: string;
      cvUrl?: string;
      cvPublicId?: string;
      answers?: Record<string, unknown>;
      notes?: string;
    },
  ) {
    const form = await this.getPublicInterviewForm(token);
    const fullName = dto.fullName?.trim();
    const phone = dto.phone?.trim();
    if (!fullName || !phone) {
      throw new BadRequestException('الاسم الكامل ورقم الهاتف مطلوبان');
    }

    let cvUrl = dto.cvUrl?.trim() || null;
    let cvPublicId = dto.cvPublicId?.trim() || null;
    if (!cvUrl && dto.answers) {
      for (const val of Object.values(dto.answers)) {
        if (val && typeof val === 'object' && 'url' in val) {
          const obj = val as { url?: string; publicId?: string };
          if (obj.url) {
            cvUrl = obj.url;
            cvPublicId = obj.publicId || null;
            break;
          }
        }
      }
    }

    const ins = await this.db.query<{ id: number }>(
      `INSERT INTO hr_candidates (
         full_name, phone, email, target_role_key, status, cv_url, cv_public_id, notes, form_id, form_answers
       )
       VALUES ($1, $2, $3, $4, 'جديد', $5, $6, $7, $8, $9::jsonb)
       RETURNING id`,
      [
        fullName,
        phone,
        dto.email?.trim() || null,
        form.targetRoleKey || null,
        cvUrl,
        cvPublicId,
        dto.notes?.trim() || `تقديم إلكتروني عبر نموذج: ${form.title}`,
        form.id,
        JSON.stringify(dto.answers || {}),
      ],
    );

    const newCandidateId = ins.rows[0].id;
    await this.notifications.safeDispatch({
      roleKeys: ['hr', 'gm'],
      type: 'candidate_applied',
      category: 'hr',
      priority: 'normal',
      title: `طلب توظيف جديد: ${fullName}`,
      message: `تقدّم ${fullName} (${phone}) عبر نموذج "${form.title}"`,
      actionUrl: `/hr/interviews/${newCandidateId}`,
      entityType: 'candidate',
      entityId: newCandidateId,
    });

    return { ok: true, id: newCandidateId, message: 'تم استلام طلب التوظيف بنجاح' };
  }
}

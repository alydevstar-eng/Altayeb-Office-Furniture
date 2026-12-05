import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AttendanceService } from '../attendance/attendance.service';
import { AuditService } from '../audit/audit.service';
import { type TokenPayload } from '../auth/auth.service';
import { DatabaseService } from '../database/database.service';
import { TreasuryService } from '../treasury/treasury.service';

export type SalaryAdjustmentKind = 'bonus' | 'deduction' | 'penalty';
export type SalaryAdjustmentStatus = 'pending' | 'applied' | 'cancelled';
export type PayrollStatus = 'draft' | 'paid' | 'cancelled';

const PERIOD_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

const KIND_LABELS: Record<SalaryAdjustmentKind, string> = {
  bonus: 'مكافأة',
  deduction: 'خصم',
  penalty: 'جزاء',
};

function round2(value: number): number {
  return Number((Number.isFinite(value) ? value : 0).toFixed(2));
}

function toNum(value: string | number | null | undefined): number {
  if (value === null || value === undefined || value === '') return 0;
  const num = Number(value);
  return Number.isFinite(num) ? num : 0;
}

function normalizePeriod(period?: string | null): string {
  const trimmed = period?.trim();
  if (trimmed && PERIOD_RE.test(trimmed)) return trimmed;
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

function monthFromDate(date?: string | null): string {
  if (date && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return date.slice(0, 7);
  }
  return normalizePeriod();
}

function kindLabel(kind: string): string {
  if (kind === 'bonus') return KIND_LABELS.bonus;
  if (kind === 'penalty') return KIND_LABELS.penalty;
  return KIND_LABELS.deduction;
}

interface AdjustmentRow {
  id: number;
  adjustment_number: string;
  employee_id: number;
  employee_name: string;
  employee_code: string | null;
  department: string | null;
  kind: SalaryAdjustmentKind;
  category: string | null;
  title: string;
  amount: string;
  adjustment_date: string;
  apply_month: string;
  status: SalaryAdjustmentStatus;
  reason: string | null;
  notes: string | null;
  payroll_id: number | null;
  created_by_name: string | null;
  created_at: string;
  updated_at: string;
}

interface PayrollRow {
  id: number;
  payroll_number: string;
  employee_id: number;
  employee_name: string;
  employee_code: string | null;
  department: string | null;
  period: string;
  base_salary: string;
  allowances: string;
  bonuses: string;
  deductions: string;
  advance_deduction: string;
  manual_bonus: string;
  manual_deduction: string;
  attendance_deduction: string;
  work_days: number;
  daily_rate: string;
  present_days: number;
  absent_days: number;
  paid_leave_days: number;
  unpaid_leave_days: number;
  gross_salary: string;
  net_salary: string;
  status: PayrollStatus;
  treasury_account_id: number | null;
  treasury_name: string | null;
  notes: string | null;
  paid_at: string | null;
  created_at: string;
  updated_at: string;
}

interface PayrollLineRow {
  id: number;
  payroll_id: number;
  line_type: string;
  reference_type: string | null;
  reference_id: number | null;
  title: string;
  amount: string;
  is_manual: boolean;
}

@Injectable()
export class PayrollService {
  constructor(
    private readonly db: DatabaseService,
    private readonly treasury: TreasuryService,
    private readonly attendance: AttendanceService,
    private readonly audit: AuditService,
  ) {}

  /* ------------------------------------------------------------------ */
  /* Helpers                                                             */
  /* ------------------------------------------------------------------ */

  private async assertEmployee(employeeId: number): Promise<{
    id: number;
    full_name: string;
    employee_code: string | null;
  }> {
    const res = await this.db.query<{
      id: number;
      full_name: string;
      employee_code: string | null;
    }>(
      'SELECT id, full_name, employee_code FROM employees WHERE id = $1',
      [employeeId],
    );
    if (!res.rows[0]) throw new NotFoundException('الموظف غير موجود');
    return res.rows[0];
  }

  private mapAdjustment(row: AdjustmentRow) {
    return {
      id: row.id,
      adjustmentNumber: row.adjustment_number,
      employeeId: row.employee_id,
      employeeName: row.employee_name,
      employeeCode: row.employee_code,
      department: row.department,
      kind: row.kind,
      kindLabel: kindLabel(row.kind),
      category: row.category,
      title: row.title,
      amount: round2(toNum(row.amount)),
      adjustmentDate: row.adjustment_date,
      applyMonth: row.apply_month,
      status: row.status,
      reason: row.reason,
      notes: row.notes,
      payrollId: row.payroll_id,
      createdByName: row.created_by_name,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  private mapPayroll(row: PayrollRow) {
    const bonuses = round2(toNum(row.bonuses) + toNum(row.manual_bonus));
    const deductions = round2(
      toNum(row.deductions) + toNum(row.manual_deduction),
    );
    return {
      id: row.id,
      payrollNumber: row.payroll_number,
      employeeId: row.employee_id,
      employeeName: row.employee_name,
      employeeCode: row.employee_code,
      department: row.department,
      period: row.period,
      baseSalary: round2(toNum(row.base_salary)),
      allowances: round2(toNum(row.allowances)),
      bonuses,
      adjustmentBonuses: round2(toNum(row.bonuses)),
      deductions,
      adjustmentDeductions: round2(toNum(row.deductions)),
      advanceDeduction: round2(toNum(row.advance_deduction)),
      manualBonus: round2(toNum(row.manual_bonus)),
      manualDeduction: round2(toNum(row.manual_deduction)),
      attendanceDeduction: round2(toNum(row.attendance_deduction)),
      workDays: Number(row.work_days || 0),
      dailyRate: round2(toNum(row.daily_rate)),
      presentDays: Number(row.present_days || 0),
      absentDays: Number(row.absent_days || 0),
      paidLeaveDays: Number(row.paid_leave_days || 0),
      unpaidLeaveDays: Number(row.unpaid_leave_days || 0),
      grossSalary: round2(toNum(row.gross_salary)),
      netSalary: round2(toNum(row.net_salary)),
      totalDeductions: round2(
        toNum(row.deductions) +
          toNum(row.manual_deduction) +
          toNum(row.advance_deduction) +
          toNum(row.attendance_deduction),
      ),
      status: row.status,
      treasuryAccountId: row.treasury_account_id,
      treasuryName: row.treasury_name,
      notes: row.notes,
      paidAt: row.paid_at,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  private mapLine(row: PayrollLineRow) {
    return {
      id: row.id,
      lineType: row.line_type,
      referenceType: row.reference_type,
      referenceId: row.reference_id,
      title: row.title,
      amount: round2(toNum(row.amount)),
      isManual: row.is_manual,
    };
  }

  /* ------------------------------------------------------------------ */
  /* Periods                                                             */
  /* ------------------------------------------------------------------ */

  async listPeriods(): Promise<{ periods: string[]; current: string }> {
    const res = await this.db.query<{ period: string }>(
      `SELECT period FROM employee_payrolls
       UNION
       SELECT apply_month AS period FROM employee_salary_adjustments
       ORDER BY period DESC`,
    );
    const current = normalizePeriod();
    const periods = res.rows
      .map((r) => r.period)
      .filter((p) => PERIOD_RE.test(p));
    if (!periods.includes(current)) periods.unshift(current);
    return { periods, current };
  }

  /* ------------------------------------------------------------------ */
  /* Adjustments (bonuses / deductions / penalties)                      */
  /* ------------------------------------------------------------------ */

  async listAdjustments(filters?: {
    period?: string;
    employeeId?: number;
    kind?: string;
    status?: string;
    q?: string;
  }) {
    const period = filters?.period?.trim() || null;
    const employeeId = filters?.employeeId || null;
    const kind = filters?.kind?.trim() || null;
    const status = filters?.status?.trim() || null;
    const q = filters?.q?.trim() || null;

    const res = await this.db.query<AdjustmentRow>(
      `SELECT a.id, a.adjustment_number, a.employee_id, e.full_name AS employee_name,
              e.employee_code, e.department, a.kind, a.category, a.title, a.amount::text,
              TO_CHAR(a.adjustment_date, 'YYYY-MM-DD') AS adjustment_date,
              a.apply_month, a.status, a.reason, a.notes, a.payroll_id,
              cr.full_name AS created_by_name, a.created_at, a.updated_at
       FROM employee_salary_adjustments a
       JOIN employees e ON e.id = a.employee_id
       LEFT JOIN employees cr ON cr.id = a.created_by_id
       WHERE ($1::text IS NULL OR a.apply_month = $1)
         AND ($2::int IS NULL OR a.employee_id = $2)
         AND ($3::text IS NULL OR a.kind = $3)
         AND ($4::text IS NULL OR a.status = $4)
         AND ($5::text IS NULL OR a.adjustment_number ILIKE '%' || $5 || '%'
              OR e.full_name ILIKE '%' || $5 || '%'
              OR a.title ILIKE '%' || $5 || '%'
              OR COALESCE(a.reason, '') ILIKE '%' || $5 || '%')
       ORDER BY a.adjustment_date DESC, a.id DESC`,
      [period, employeeId, kind, status, q],
    );

    const items = res.rows.map((row) => this.mapAdjustment(row));
    const summary = {
      count: items.length,
      totalBonus: round2(
        items
          .filter((i) => i.kind === 'bonus')
          .reduce((s, i) => s + i.amount, 0),
      ),
      totalDeductions: round2(
        items
          .filter((i) => i.kind !== 'bonus')
          .reduce((s, i) => s + i.amount, 0),
      ),
      pendingCount: items.filter((i) => i.status === 'pending').length,
      appliedCount: items.filter((i) => i.status === 'applied').length,
      cancelledCount: items.filter((i) => i.status === 'cancelled').length,
    };

    return { summary, items };
  }

  async createAdjustment(
    dto: {
      employeeId: number;
      kind?: string;
      category?: string;
      title: string;
      amount: number;
      adjustmentDate?: string;
      applyMonth?: string;
      reason?: string;
      notes?: string;
    },
    user: TokenPayload,
  ) {
    const employeeId = Number(dto.employeeId);
    if (!employeeId) throw new BadRequestException('اختر الموظف');
    const title = dto.title?.trim();
    if (!title) throw new BadRequestException('عنوان الجزاء أو الخصم مطلوب');
    const amount = round2(Number(dto.amount));
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new BadRequestException('المبلغ يجب أن يكون أكبر من صفر');
    }
    const kind: SalaryAdjustmentKind =
      dto.kind === 'bonus' || dto.kind === 'penalty' ? dto.kind : 'deduction';
    const adjustmentDate = /^\d{4}-\d{2}-\d{2}$/.test(dto.adjustmentDate || '')
      ? dto.adjustmentDate!
      : new Date().toISOString().slice(0, 10);
    const applyMonth = dto.applyMonth?.trim()
      ? normalizePeriod(dto.applyMonth)
      : monthFromDate(adjustmentDate);

    await this.assertEmployee(employeeId);

    const prefix =
      kind === 'bonus' ? 'BON' : kind === 'penalty' ? 'PEN' : 'DED';
    const seq = await this.db.query<{ n: string }>(
      `SELECT COALESCE(MAX(
                CASE WHEN adjustment_number ~ '^[A-Z]+-[0-9]{6}-[0-9]+$'
                     THEN split_part(adjustment_number, '-', 3)::int END
              ), 0)::text AS n
       FROM employee_salary_adjustments
       WHERE adjustment_number LIKE $1`,
      [`${prefix}-${applyMonth.replace('-', '')}-%`],
    );
    const adjustmentNumber = `${prefix}-${applyMonth.replace('-', '')}-${String(
      Number(seq.rows[0]?.n || 0) + 1,
    ).padStart(3, '0')}`;

    const ins = await this.db.query<{ id: number }>(
      `INSERT INTO employee_salary_adjustments
       (adjustment_number, employee_id, kind, category, title, amount,
        adjustment_date, apply_month, status, reason, notes, created_by_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7::date, $8, 'pending', $9, $10, $11)
       RETURNING id`,
      [
        adjustmentNumber,
        employeeId,
        kind,
        dto.category?.trim() || null,
        title,
        amount,
        adjustmentDate,
        applyMonth,
        dto.reason?.trim() || null,
        dto.notes?.trim() || null,
        user.sub,
      ],
    );

    const id = ins.rows[0].id;
    await this.audit.log({
      actor: user,
      category: 'permissions',
      action: 'create',
      entityType: 'salary_adjustment',
      entityId: id,
      entityLabel: adjustmentNumber,
      summary: `تسجيل ${kindLabel(kind)} للموظف #${employeeId} بمبلغ ${amount} (${applyMonth})`,
      afterData: { employeeId, kind, amount, applyMonth, title },
    });

    return this.getAdjustment(id);
  }

  async getAdjustment(id: number) {
    const res = await this.db.query<AdjustmentRow>(
      `SELECT a.id, a.adjustment_number, a.employee_id, e.full_name AS employee_name,
              e.employee_code, e.department, a.kind, a.category, a.title, a.amount::text,
              TO_CHAR(a.adjustment_date, 'YYYY-MM-DD') AS adjustment_date,
              a.apply_month, a.status, a.reason, a.notes, a.payroll_id,
              cr.full_name AS created_by_name, a.created_at, a.updated_at
       FROM employee_salary_adjustments a
       JOIN employees e ON e.id = a.employee_id
       LEFT JOIN employees cr ON cr.id = a.created_by_id
       WHERE a.id = $1`,
      [id],
    );
    const row = res.rows[0];
    if (!row) throw new NotFoundException('الجزاء / الخصم غير موجود');
    return this.mapAdjustment(row);
  }

  async updateAdjustment(
    id: number,
    dto: {
      kind?: string;
      category?: string;
      title?: string;
      amount?: number;
      adjustmentDate?: string;
      applyMonth?: string;
      status?: string;
      reason?: string;
      notes?: string;
    },
    user: TokenPayload,
  ) {
    const current = await this.getAdjustment(id);
    if (current.status === 'applied') {
      throw new BadRequestException(
        'لا يمكن تعديل جزاء / خصم تم تطبيقه على مسير راتب مدفوع',
      );
    }

    const kind: SalaryAdjustmentKind =
      dto.kind === 'bonus' || dto.kind === 'penalty' || dto.kind === 'deduction'
        ? dto.kind
        : current.kind;
    const amount =
      dto.amount !== undefined ? round2(Number(dto.amount)) : current.amount;
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new BadRequestException('المبلغ يجب أن يكون أكبر من صفر');
    }
    const status: SalaryAdjustmentStatus =
      dto.status === 'cancelled' || dto.status === 'pending'
        ? dto.status
        : current.status;
    const adjustmentDate = /^\d{4}-\d{2}-\d{2}$/.test(dto.adjustmentDate || '')
      ? dto.adjustmentDate!
      : current.adjustmentDate;
    const applyMonth = dto.applyMonth?.trim()
      ? normalizePeriod(dto.applyMonth)
      : current.applyMonth;

    await this.db.query(
      `UPDATE employee_salary_adjustments
       SET kind = $1, category = $2, title = $3, amount = $4,
           adjustment_date = $5::date, apply_month = $6, status = $7,
           reason = $8, notes = $9, updated_at = NOW()
       WHERE id = $10`,
      [
        kind,
        dto.category !== undefined
          ? dto.category.trim() || null
          : current.category,
        dto.title?.trim() || current.title,
        amount,
        adjustmentDate,
        applyMonth,
        status,
        dto.reason !== undefined
          ? dto.reason.trim() || null
          : current.reason,
        dto.notes !== undefined ? dto.notes.trim() || null : current.notes,
        id,
      ],
    );

    return this.getAdjustment(id);
  }

  async removeAdjustment(id: number, user: TokenPayload) {
    const current = await this.getAdjustment(id);
    if (current.payrollId || current.status === 'applied') {
      throw new BadRequestException(
        'لا يمكن حذف جزاء / خصم مرتبط بمسير راتب. احذف مسير الراتب أولاً',
      );
    }
    await this.db.query(
      'DELETE FROM employee_salary_adjustments WHERE id = $1',
      [id],
    );
    await this.audit.log({
      actor: user,
      category: 'permissions',
      action: 'delete',
      entityType: 'salary_adjustment',
      entityId: id,
      entityLabel: current.adjustmentNumber,
      summary: `حذف ${current.kindLabel} (${current.adjustmentNumber}) للموظف ${current.employeeName}`,
      beforeData: {
        employeeId: current.employeeId,
        amount: current.amount,
        applyMonth: current.applyMonth,
      },
    });
    return { deleted: true, id };
  }

  /* ------------------------------------------------------------------ */
  /* Payrolls                                                            */
  /* ------------------------------------------------------------------ */

  async listPayrolls(filters?: {
    period?: string;
    status?: string;
    employeeId?: number;
    q?: string;
  }) {
    const period = filters?.period?.trim() || null;
    const status = filters?.status?.trim() || null;
    const employeeId = filters?.employeeId || null;
    const q = filters?.q?.trim() || null;

    const res = await this.db.query<PayrollRow>(
      `SELECT p.id, p.payroll_number, p.employee_id, e.full_name AS employee_name,
              e.employee_code, e.department, p.period, p.base_salary::text,
              p.allowances::text, p.bonuses::text, p.deductions::text,
              p.advance_deduction::text, p.manual_bonus::text, p.manual_deduction::text,
              p.attendance_deduction::text, p.work_days, p.daily_rate::text,
              p.present_days, p.absent_days, p.paid_leave_days, p.unpaid_leave_days,
              p.gross_salary::text, p.net_salary::text, p.status,
              p.treasury_account_id, ta.name AS treasury_name, p.notes,
              TO_CHAR(p.paid_at, 'YYYY-MM-DD"T"HH24:MI:SS') AS paid_at,
              p.created_at, p.updated_at
       FROM employee_payrolls p
       JOIN employees e ON e.id = p.employee_id
       LEFT JOIN treasury_accounts ta ON ta.id = p.treasury_account_id
       WHERE ($1::text IS NULL OR p.period = $1)
         AND ($2::text IS NULL OR p.status = $2)
         AND ($3::int IS NULL OR p.employee_id = $3)
         AND ($4::text IS NULL OR p.payroll_number ILIKE '%' || $4 || '%'
              OR e.full_name ILIKE '%' || $4 || '%')
       ORDER BY p.period DESC, p.id DESC`,
      [period, status, employeeId, q],
    );

    const items = res.rows.map((row) => this.mapPayroll(row));
    const summary = {
      count: items.length,
      grossTotal: round2(items.reduce((s, i) => s + i.grossSalary, 0)),
      netTotal: round2(items.reduce((s, i) => s + i.netSalary, 0)),
      paidTotal: round2(
        items
          .filter((i) => i.status === 'paid')
          .reduce((s, i) => s + i.netSalary, 0),
      ),
      draftCount: items.filter((i) => i.status === 'draft').length,
      paidCount: items.filter((i) => i.status === 'paid').length,
    };

    return { summary, items };
  }

  private async getPayrollRow(id: number): Promise<PayrollRow> {
    const res = await this.db.query<PayrollRow>(
      `SELECT p.id, p.payroll_number, p.employee_id, e.full_name AS employee_name,
              e.employee_code, e.department, p.period, p.base_salary::text,
              p.allowances::text, p.bonuses::text, p.deductions::text,
              p.advance_deduction::text, p.manual_bonus::text, p.manual_deduction::text,
              p.attendance_deduction::text, p.work_days, p.daily_rate::text,
              p.present_days, p.absent_days, p.paid_leave_days, p.unpaid_leave_days,
              p.gross_salary::text, p.net_salary::text, p.status,
              p.treasury_account_id, ta.name AS treasury_name, p.notes,
              TO_CHAR(p.paid_at, 'YYYY-MM-DD"T"HH24:MI:SS') AS paid_at,
              p.created_at, p.updated_at
       FROM employee_payrolls p
       JOIN employees e ON e.id = p.employee_id
       LEFT JOIN treasury_accounts ta ON ta.id = p.treasury_account_id
       WHERE p.id = $1`,
      [id],
    );
    const row = res.rows[0];
    if (!row) throw new NotFoundException('مسير الراتب غير موجود');
    return row;
  }

  async getPayrollDetail(id: number) {
    const row = await this.getPayrollRow(id);
    const lines = await this.db.query<PayrollLineRow>(
      `SELECT id, payroll_id, line_type, reference_type, reference_id, title,
              amount::text, is_manual
       FROM employee_payroll_lines
       WHERE payroll_id = $1
       ORDER BY id ASC`,
      [id],
    );
    return {
      ...this.mapPayroll(row),
      lines: lines.rows.map((l) => this.mapLine(l)),
    };
  }

  async generatePayrolls(
    dto: { period?: string; employeeIds?: number[]; overwrite?: boolean },
    user: TokenPayload,
  ) {
    const period = normalizePeriod(dto.period);
    const requestedIds = Array.isArray(dto.employeeIds)
      ? dto.employeeIds.map((id) => Number(id)).filter((id) => id > 0)
      : [];
    const employeeIds = requestedIds.length > 0 ? requestedIds : null;
    const overwrite = dto.overwrite !== false;

    const [employeesRes, existingRes, adjustmentsRes, advancesRes, attendance] =
      await Promise.all([
        this.db.query<{
          id: number;
          full_name: string;
          employee_code: string | null;
          base_salary: string;
          salary_allowances: string;
        }>(
          `SELECT e.id, e.full_name, e.employee_code,
                  e.base_salary::text, e.salary_allowances::text
           FROM employees e
           WHERE ($1::int[] IS NULL AND (e.base_salary > 0 OR e.salary_allowances > 0))
              OR ($1::int[] IS NOT NULL AND e.id = ANY($1::int[]))
           ORDER BY e.id ASC`,
          [employeeIds],
        ),
        this.db.query<{
          id: number;
          employee_id: number;
          status: PayrollStatus;
          advance_deduction: string;
          manual_bonus: string;
          manual_deduction: string;
          notes: string | null;
        }>(
          `SELECT id, employee_id, status, advance_deduction::text,
                  manual_bonus::text, manual_deduction::text, notes
           FROM employee_payrolls WHERE period = $1`,
          [period],
        ),
        this.db.query<{
          id: number;
          employee_id: number;
          kind: SalaryAdjustmentKind;
          title: string;
          amount: string;
        }>(
          `SELECT id, employee_id, kind, title, amount::text
           FROM employee_salary_adjustments
           WHERE apply_month = $1
             AND status = 'pending'
             AND (payroll_id IS NULL
                  OR payroll_id IN (SELECT id FROM employee_payrolls WHERE period = $1 AND status = 'draft'))
           ORDER BY id ASC`,
          [period],
        ),
        this.db.query<{ id: number; employee_id: number; remaining_amount: string }>(
          `SELECT id, employee_id, remaining_amount::text
           FROM employee_advances
           WHERE remaining_amount > 0
           ORDER BY due_date NULLS LAST, id ASC`,
        ),
        this.attendance.getMonthlySummary(period, employeeIds ?? undefined),
      ]);

    const attendanceByEmployee = new Map(
      attendance.items.map((item) => [item.employeeId, item]),
    );

    const existingByEmployee = new Map(
      existingRes.rows.map((r) => [r.employee_id, r]),
    );
    const adjustmentsByEmployee = new Map<
      number,
      Array<{ id: number; kind: SalaryAdjustmentKind; title: string; amount: number }>
    >();
    for (const row of adjustmentsRes.rows) {
      const list = adjustmentsByEmployee.get(row.employee_id) ?? [];
      list.push({
        id: row.id,
        kind: row.kind,
        title: row.title,
        amount: round2(toNum(row.amount)),
      });
      adjustmentsByEmployee.set(row.employee_id, list);
    }
    const advancesByEmployee = new Map<number, number>();
    for (const row of advancesRes.rows) {
      advancesByEmployee.set(
        row.employee_id,
        round2(
          (advancesByEmployee.get(row.employee_id) ?? 0) +
            toNum(row.remaining_amount),
        ),
      );
    }

    const payrollCountRes = await this.db.query<{ n: string }>(
      `SELECT COALESCE(MAX(
                CASE WHEN payroll_number ~ '^PAY-[0-9]{6}-[0-9]+$'
                     THEN split_part(payroll_number, '-', 3)::int END
              ), 0)::text AS n
       FROM employee_payrolls WHERE period = $1`,
      [period],
    );
    let seq = Number(payrollCountRes.rows[0]?.n || 0);

    let created = 0;
    let updated = 0;
    let skippedPaid = 0;
    let skippedExisting = 0;
    let noSalary = 0;

    for (const emp of employeesRes.rows) {
      const base = round2(toNum(emp.base_salary));
      const allowances = round2(toNum(emp.salary_allowances));
      if (base <= 0 && allowances <= 0) {
        noSalary += 1;
        continue;
      }

      const existing = existingByEmployee.get(emp.id);
      if (existing?.status === 'paid') {
        skippedPaid += 1;
        continue;
      }
      if (existing && !overwrite) {
        skippedExisting += 1;
        continue;
      }

      const empAdjustments = adjustmentsByEmployee.get(emp.id) ?? [];
      const bonuses = round2(
        empAdjustments
          .filter((a) => a.kind === 'bonus')
          .reduce((s, a) => s + a.amount, 0),
      );
      const deductions = round2(
        empAdjustments
          .filter((a) => a.kind !== 'bonus')
          .reduce((s, a) => s + a.amount, 0),
      );
      const manualBonus = existing
        ? round2(toNum(existing.manual_bonus))
        : 0;
      const manualDeduction = existing
        ? round2(toNum(existing.manual_deduction))
        : 0;
      const attendanceItem = attendanceByEmployee.get(emp.id);
      const attendanceDeduction = round2(attendanceItem?.deduction ?? 0);
      const availableForAdvances = Math.max(
        0,
        round2(
          base +
            allowances +
            bonuses +
            manualBonus -
            deductions -
            manualDeduction -
            attendanceDeduction,
        ),
      );
      const outstandingAdvances = advancesByEmployee.get(emp.id) ?? 0;
      const advanceDeduction = existing
        ? Math.min(round2(toNum(existing.advance_deduction)), outstandingAdvances)
        : Math.min(outstandingAdvances, availableForAdvances);
      const gross = round2(base + allowances + bonuses + manualBonus);
      const net = round2(
        gross -
          deductions -
          manualDeduction -
          attendanceDeduction -
          advanceDeduction,
      );
      if (net < 0) {
        throw new BadRequestException(
          `صافي راتب الموظف ${emp.full_name} أصبح سالبًا، راجع الخصومات`,
        );
      }

      let payrollId: number;
      if (existing) {
        await this.db.query(
          `UPDATE employee_payrolls
           SET base_salary = $1, allowances = $2, bonuses = $3, deductions = $4,
               advance_deduction = $5, manual_bonus = $6, manual_deduction = $7,
               attendance_deduction = $8, work_days = $9, daily_rate = $10,
               present_days = $11, absent_days = $12, paid_leave_days = $13,
               unpaid_leave_days = $14,
               gross_salary = $15, net_salary = $16,
               notes = COALESCE($17, notes), updated_at = NOW()
           WHERE id = $18`,
          [
            base,
            allowances,
            bonuses,
            deductions,
            advanceDeduction,
            manualBonus,
            manualDeduction,
            attendanceDeduction,
            attendanceItem?.workDays ?? 0,
            attendanceItem?.dailyRate ?? 0,
            attendanceItem?.presentDays ?? 0,
            attendanceItem?.absentDays ?? 0,
            attendanceItem?.paidLeaveDays ?? 0,
            attendanceItem?.unpaidLeaveDays ?? 0,
            gross,
            net,
            existing.notes,
            existing.id,
          ],
        );
        payrollId = existing.id;
        updated += 1;
      } else {
        seq += 1;
        const payrollNumber = `PAY-${period.replace('-', '')}-${String(
          seq,
        ).padStart(4, '0')}`;
        const ins = await this.db.query<{ id: number }>(
          `INSERT INTO employee_payrolls
           (payroll_number, employee_id, period, base_salary, allowances, bonuses,
            deductions, advance_deduction, manual_bonus, manual_deduction,
            attendance_deduction, work_days, daily_rate, present_days, absent_days,
            paid_leave_days, unpaid_leave_days,
            gross_salary, net_salary, status, created_by_id)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15,
                   $16, $17, $18, $19, 'draft', $20)
           RETURNING id`,
          [
            payrollNumber,
            emp.id,
            period,
            base,
            allowances,
            bonuses,
            deductions,
            advanceDeduction,
            manualBonus,
            manualDeduction,
            attendanceDeduction,
            attendanceItem?.workDays ?? 0,
            attendanceItem?.dailyRate ?? 0,
            attendanceItem?.presentDays ?? 0,
            attendanceItem?.absentDays ?? 0,
            attendanceItem?.paidLeaveDays ?? 0,
            attendanceItem?.unpaidLeaveDays ?? 0,
            gross,
            net,
            user.sub,
          ],
        );
        payrollId = ins.rows[0].id;
        created += 1;
      }

      await this.db.query(
        'DELETE FROM employee_payroll_lines WHERE payroll_id = $1',
        [payrollId],
      );

      for (const adj of empAdjustments) {
        await this.db.query(
          `INSERT INTO employee_payroll_lines
           (payroll_id, line_type, reference_type, reference_id, title, amount, is_manual)
           VALUES ($1, $2, 'adjustment', $3, $4, $5, FALSE)`,
          [payrollId, adj.kind, adj.id, adj.title, adj.amount],
        );
      }
      if (attendanceDeduction > 0) {
        const breakdown: string[] = [];
        if (attendanceItem && attendanceItem.absentDays > 0) {
          breakdown.push(`غياب ${attendanceItem.absentDays} يوم`);
        }
        if (attendanceItem && attendanceItem.unpaidLeaveDays > 0) {
          breakdown.push(`إجازة بدون أجر ${attendanceItem.unpaidLeaveDays} يوم`);
        }
        await this.db.query(
          `INSERT INTO employee_payroll_lines
           (payroll_id, line_type, reference_type, reference_id, title, amount, is_manual)
           VALUES ($1, 'absence', 'attendance', NULL, $2, $3, FALSE)`,
          [
            payrollId,
            breakdown.length > 0
              ? `خصم غياب وإجازات بدون أجر (${breakdown.join(' — ')})`
              : 'خصم غياب وإجازات بدون أجر',
            attendanceDeduction,
          ],
        );
      }
      if (advanceDeduction > 0) {
        await this.db.query(
          `INSERT INTO employee_payroll_lines
           (payroll_id, line_type, reference_type, reference_id, title, amount, is_manual)
           VALUES ($1, 'advance', 'advance_total', NULL, 'خصم سلفيات الموظف', $2, FALSE)`,
          [payrollId, advanceDeduction],
        );
      }
      if (manualBonus > 0) {
        await this.db.query(
          `INSERT INTO employee_payroll_lines
           (payroll_id, line_type, reference_type, reference_id, title, amount, is_manual)
           VALUES ($1, 'bonus', 'manual', NULL, 'مكافأة إضافية', $2, TRUE)`,
          [payrollId, manualBonus],
        );
      }
      if (manualDeduction > 0) {
        await this.db.query(
          `INSERT INTO employee_payroll_lines
           (payroll_id, line_type, reference_type, reference_id, title, amount, is_manual)
           VALUES ($1, 'deduction', 'manual', NULL, 'خصم إضافي', $2, TRUE)`,
          [payrollId, manualDeduction],
        );
      }

      if (empAdjustments.length > 0) {
        await this.db.query(
          `UPDATE employee_salary_adjustments
           SET payroll_id = $1, updated_at = NOW()
           WHERE id = ANY($2::int[])`,
          [payrollId, empAdjustments.map((a) => a.id)],
        );
      }
    }

    return {
      period,
      created,
      updated,
      skippedPaid,
      skippedExisting,
      noSalary,
      employeesCount: employeesRes.rows.length,
    };
  }

  async updatePayroll(
    id: number,
    dto: {
      advanceDeduction?: number;
      manualBonus?: number;
      manualDeduction?: number;
      notes?: string;
    },
    user: TokenPayload,
  ) {
    const row = await this.getPayrollRow(id);
    if (row.status !== 'draft') {
      throw new BadRequestException('لا يمكن تعديل مسير راتب غير مسودة');
    }

    const base = round2(toNum(row.base_salary));
    const allowances = round2(toNum(row.allowances));
    const bonuses = round2(toNum(row.bonuses));
    const deductions = round2(toNum(row.deductions));
    const advanceDeduction =
      dto.advanceDeduction !== undefined
        ? round2(Math.max(0, Number(dto.advanceDeduction)))
        : round2(toNum(row.advance_deduction));
    const manualBonus =
      dto.manualBonus !== undefined
        ? round2(Math.max(0, Number(dto.manualBonus)))
        : round2(toNum(row.manual_bonus));
    const manualDeduction =
      dto.manualDeduction !== undefined
        ? round2(Math.max(0, Number(dto.manualDeduction)))
        : round2(toNum(row.manual_deduction));
    const attendanceDeduction = round2(toNum(row.attendance_deduction));

    const outstandingRes = await this.db.query<{ total: string }>(
      `SELECT COALESCE(SUM(remaining_amount), 0)::text AS total
       FROM employee_advances WHERE employee_id = $1 AND remaining_amount > 0`,
      [row.employee_id],
    );
    const outstanding = round2(toNum(outstandingRes.rows[0]?.total));
    if (advanceDeduction > outstanding) {
      throw new BadRequestException(
        `مبلغ خصم السلف (${advanceDeduction}) أكبر من إجمالي المتبقي على الموظف (${outstanding})`,
      );
    }

    const gross = round2(base + allowances + bonuses + manualBonus);
    const net = round2(
      gross -
        deductions -
        manualDeduction -
        attendanceDeduction -
        advanceDeduction,
    );
    if (net < 0) {
      throw new BadRequestException('صافي الراتب لا يمكن أن يكون أقل من صفر');
    }

    await this.db.query(
      `UPDATE employee_payrolls
       SET advance_deduction = $1, manual_bonus = $2, manual_deduction = $3,
           gross_salary = $4, net_salary = $5, notes = COALESCE($6, notes),
           updated_at = NOW()
       WHERE id = $7`,
      [
        advanceDeduction,
        manualBonus,
        manualDeduction,
        gross,
        net,
        dto.notes !== undefined ? dto.notes.trim() || null : null,
        id,
      ],
    );

    await this.db.query(
      `DELETE FROM employee_payroll_lines WHERE payroll_id = $1 AND is_manual = TRUE`,
      [id],
    );
    if (manualBonus > 0) {
      await this.db.query(
        `INSERT INTO employee_payroll_lines
         (payroll_id, line_type, reference_type, reference_id, title, amount, is_manual)
         VALUES ($1, 'bonus', 'manual', NULL, 'مكافأة إضافية', $2, TRUE)`,
        [id, manualBonus],
      );
    }
    if (manualDeduction > 0) {
      await this.db.query(
        `INSERT INTO employee_payroll_lines
         (payroll_id, line_type, reference_type, reference_id, title, amount, is_manual)
         VALUES ($1, 'deduction', 'manual', NULL, 'خصم إضافي', $2, TRUE)`,
        [id, manualDeduction],
      );
    }

    await this.audit.log({
      actor: user,
      category: 'treasury',
      action: 'update',
      entityType: 'employee_payroll',
      entityId: id,
      entityLabel: row.payroll_number,
      summary: `تعديل مسودة مسير راتب (${row.payroll_number}) — الصافي ${net}`,
      afterData: { advanceDeduction, manualBonus, manualDeduction, net },
    });

    return this.getPayrollDetail(id);
  }

  async payPayroll(
    id: number,
    dto: { treasuryAccountId?: number; payDate?: string },
    user: TokenPayload,
  ) {
    const row = await this.getPayrollRow(id);
    if (row.status === 'paid') {
      throw new BadRequestException('مسير الراتب مدفوع بالفعل');
    }
    if (row.status === 'cancelled') {
      throw new BadRequestException('مسير الراتب ملغي');
    }

    const net = round2(toNum(row.net_salary));
    const advanceDeduction = round2(toNum(row.advance_deduction));
    const payDate = /^\d{4}-\d{2}-\d{2}$/.test(dto.payDate || '')
      ? dto.payDate!
      : new Date().toISOString().slice(0, 10);

    if (net > 0 && !dto.treasuryAccountId) {
      throw new BadRequestException('اختر الخزنة التي سيتم صرف الراتب منها');
    }

    const advanceRows = await this.db.query<{
      id: number;
      advance_number: string;
      remaining_amount: string;
    }>(
      `SELECT id, advance_number, remaining_amount::text
       FROM employee_advances
       WHERE employee_id = $1 AND remaining_amount > 0
       ORDER BY due_date NULLS LAST, id ASC`,
      [row.employee_id],
    );
    const totalRemaining = round2(
      advanceRows.rows.reduce((s, a) => s + toNum(a.remaining_amount), 0),
    );
    if (advanceDeduction > totalRemaining) {
      throw new BadRequestException(
        `مبلغ خصم السلف (${advanceDeduction}) أكبر من المتبقي الحالي (${totalRemaining}). أعد توليد المسير`,
      );
    }

    if (net > 0 && dto.treasuryAccountId) {
      await this.treasury.recordTransaction(
        {
          accountId: Number(dto.treasuryAccountId),
          txType: 'out',
          category: 'salary_payment',
          amount: net,
          txDate: payDate,
          employeeId: row.employee_id,
          referenceType: 'employee_payroll',
          referenceId: id,
          description: `صرف مرتب ${row.period} — ${row.employee_name} (${row.payroll_number})`,
        },
        user,
      );
    }

    let leftToDeduct = advanceDeduction;
    for (const adv of advanceRows.rows) {
      if (leftToDeduct <= 0) break;
      const remaining = round2(toNum(adv.remaining_amount));
      if (remaining <= 0) continue;
      const amount = Math.min(remaining, leftToDeduct);
      const advRow = await this.db.query<{
        paid_amount: string;
        amount: string;
      }>(
        'SELECT paid_amount::text, amount::text FROM employee_advances WHERE id = $1',
        [adv.id],
      );
      const currentPaid = round2(toNum(advRow.rows[0]?.paid_amount));
      const totalAmount = round2(toNum(advRow.rows[0]?.amount));
      const nextRemaining = round2(remaining - amount);
      const nextStatus = nextRemaining <= 0 ? 'paid' : 'partially_paid';

      await this.db.query(
        `INSERT INTO employee_advance_repayments
         (advance_id, treasury_account_id, amount, repayment_date, method, notes, created_by_id, payroll_id)
         VALUES ($1, NULL, $2, $3::date, 'payroll', $4, $5, $6)`,
        [
          adv.id,
          amount,
          payDate,
          `خصم من مرتب ${row.period} (${row.payroll_number})`,
          user.sub,
          id,
        ],
      );
      await this.db.query(
        `UPDATE employee_advances
         SET paid_amount = $1, remaining_amount = $2, status = $3, updated_at = NOW()
         WHERE id = $4`,
        [
          round2(Math.min(totalAmount, currentPaid + amount)),
          nextRemaining,
          nextStatus,
          adv.id,
        ],
      );
      leftToDeduct = round2(leftToDeduct - amount);
    }

    await this.db.query(
      `UPDATE employee_salary_adjustments
       SET status = 'applied', updated_at = NOW()
       WHERE payroll_id = $1 AND status = 'pending'`,
      [id],
    );

    await this.db.query(
      `UPDATE employee_payrolls
       SET status = 'paid', paid_at = NOW(), treasury_account_id = $1,
           approved_by_id = $2, updated_at = NOW()
       WHERE id = $3`,
      [dto.treasuryAccountId || null, user.sub, id],
    );

    await this.audit.log({
      actor: user,
      category: 'treasury',
      action: 'pay',
      entityType: 'employee_payroll',
      entityId: id,
      entityLabel: row.payroll_number,
      summary: `صرف مرتب ${row.period} للموظف ${row.employee_name} بصافي ${net} (خصم سلف ${advanceDeduction})`,
      afterData: {
        net,
        advanceDeduction,
        treasuryAccountId: dto.treasuryAccountId || null,
        payDate,
      },
    });

    return this.getPayrollDetail(id);
  }

  async deletePayroll(id: number, user: TokenPayload) {
    const row = await this.getPayrollRow(id);
    if (row.status !== 'draft') {
      throw new BadRequestException('لا يمكن حذف مسير راتب مدفوع أو ملغي');
    }
    await this.db.query(
      'UPDATE employee_salary_adjustments SET payroll_id = NULL, updated_at = NOW() WHERE payroll_id = $1',
      [id],
    );
    await this.db.query('DELETE FROM employee_payrolls WHERE id = $1', [id]);
    await this.audit.log({
      actor: user,
      category: 'treasury',
      action: 'delete',
      entityType: 'employee_payroll',
      entityId: id,
      entityLabel: row.payroll_number,
      summary: `حذف مسودة مسير راتب (${row.payroll_number}) للموظف ${row.employee_name}`,
      beforeData: { period: row.period, net: round2(toNum(row.net_salary)) },
    });
    return { deleted: true, id };
  }

  /* ------------------------------------------------------------------ */
  /* Financial center & statements                                       */
  /* ------------------------------------------------------------------ */

  async getOverview(periodInput?: string) {
    const period = normalizePeriod(periodInput);

    const [empRes, adjRes, advRes, payRes, periods, attendance] =
      await Promise.all([
      this.db.query<{
        id: number;
        employee_code: string | null;
        full_name: string;
        role: string;
        role_key: string;
        department: string;
        showroom_name: string | null;
        avatar_url: string | null;
        base_salary: string;
        salary_allowances: string;
        hire_date: string | null;
      }>(
        `SELECT e.id, e.employee_code, e.full_name,
                COALESCE(r.label, e.role) AS role, e.role_key, e.department,
                s.name AS showroom_name, e.avatar_url,
                e.base_salary::text, e.salary_allowances::text,
                TO_CHAR(e.hire_date, 'YYYY-MM-DD') AS hire_date
         FROM employees e
         LEFT JOIN showrooms s ON s.id = e.showroom_id
         LEFT JOIN job_roles r ON r.role_key = e.role_key
         ORDER BY e.id ASC`,
      ),
      this.db.query<{
        employee_id: number;
        kind: SalaryAdjustmentKind;
        total: string;
        c: string;
      }>(
        `SELECT employee_id, kind, COALESCE(SUM(amount), 0)::text AS total,
                COUNT(*)::text AS c
         FROM employee_salary_adjustments
         WHERE apply_month = $1 AND status <> 'cancelled'
         GROUP BY employee_id, kind`,
        [period],
      ),
      this.db.query<{
        employee_id: number;
        total: string;
        c: string;
      }>(
        `SELECT employee_id, COALESCE(SUM(remaining_amount), 0)::text AS total,
                COUNT(*)::text AS c
         FROM employee_advances
         WHERE remaining_amount > 0
         GROUP BY employee_id`,
      ),
      this.db.query<PayrollRow>(
        `SELECT p.id, p.payroll_number, p.employee_id, e.full_name AS employee_name,
                e.employee_code, e.department, p.period, p.base_salary::text,
                p.allowances::text, p.bonuses::text, p.deductions::text,
                p.advance_deduction::text, p.manual_bonus::text, p.manual_deduction::text,
              p.attendance_deduction::text, p.work_days, p.daily_rate::text,
              p.present_days, p.absent_days, p.paid_leave_days, p.unpaid_leave_days,
                p.gross_salary::text, p.net_salary::text, p.status,
                p.treasury_account_id, ta.name AS treasury_name, p.notes,
                TO_CHAR(p.paid_at, 'YYYY-MM-DD"T"HH24:MI:SS') AS paid_at,
                p.created_at, p.updated_at
         FROM employee_payrolls p
         JOIN employees e ON e.id = p.employee_id
         LEFT JOIN treasury_accounts ta ON ta.id = p.treasury_account_id
         WHERE p.period = $1`,
        [period],
      ),
      this.listPeriods(),
      this.attendance.getMonthlySummary(period),
    ]);

    const attendanceByEmployee = new Map(
      attendance.items.map((item) => [item.employeeId, item]),
    );

    const adjMap = new Map<
      number,
      { bonus: number; deduction: number; count: number }
    >();
    for (const row of adjRes.rows) {
      const entry = adjMap.get(row.employee_id) ?? {
        bonus: 0,
        deduction: 0,
        count: 0,
      };
      const amount = round2(toNum(row.total));
      if (row.kind === 'bonus') entry.bonus = round2(entry.bonus + amount);
      else entry.deduction = round2(entry.deduction + amount);
      entry.count += Number(row.c || 0);
      adjMap.set(row.employee_id, entry);
    }

    const advMap = new Map<number, { total: number; count: number }>();
    for (const row of advRes.rows) {
      advMap.set(row.employee_id, {
        total: round2(toNum(row.total)),
        count: Number(row.c || 0),
      });
    }

    const payrollByEmployee = new Map(
      payRes.rows.map((row) => [row.employee_id, this.mapPayroll(row)]),
    );

    const items = empRes.rows.map((emp) => {
      const baseSalary = round2(toNum(emp.base_salary));
      const allowances = round2(toNum(emp.salary_allowances));
      const adj = adjMap.get(emp.id) ?? { bonus: 0, deduction: 0, count: 0 };
      const adv = advMap.get(emp.id) ?? { total: 0, count: 0 };
      const payroll = payrollByEmployee.get(emp.id) ?? null;
      const attendanceItem = attendanceByEmployee.get(emp.id);
      const attendanceDeduction = payroll
        ? payroll.attendanceDeduction
        : round2(attendanceItem?.deduction ?? 0);
      const availableForAdvances = Math.max(
        0,
        round2(
          baseSalary +
            allowances +
            adj.bonus -
            adj.deduction -
            attendanceDeduction,
        ),
      );
      const suggestedAdvance = Math.min(adv.total, availableForAdvances);
      const suggestedNet = round2(
        baseSalary +
          allowances +
          adj.bonus -
          adj.deduction -
          attendanceDeduction -
          suggestedAdvance,
      );

      return {
        employeeId: emp.id,
        employeeCode: emp.employee_code,
        fullName: emp.full_name,
        role: emp.role,
        roleKey: emp.role_key,
        department: emp.showroom_name || emp.department,
        avatarUrl: emp.avatar_url,
        hireDate: emp.hire_date,
        baseSalary,
        allowances,
        bonuses: payroll ? payroll.bonuses : adj.bonus,
        deductions: payroll ? payroll.adjustmentDeductions : adj.deduction,
        adjustmentCount: adj.count,
        advancesOutstanding: adv.total,
        advancesCount: adv.count,
        advanceDeduction: payroll ? payroll.advanceDeduction : suggestedAdvance,
        attendanceDeduction,
        workDays: payroll ? payroll.workDays : attendanceItem?.workDays ?? 0,
        dailyRate: payroll ? payroll.dailyRate : attendanceItem?.dailyRate ?? 0,
        presentDays: payroll ? payroll.presentDays : attendanceItem?.presentDays ?? 0,
        absentDays: payroll ? payroll.absentDays : attendanceItem?.absentDays ?? 0,
        paidLeaveDays: payroll
          ? payroll.paidLeaveDays
          : attendanceItem?.paidLeaveDays ?? 0,
        unpaidLeaveDays: payroll
          ? payroll.unpaidLeaveDays
          : attendanceItem?.unpaidLeaveDays ?? 0,
        netSalary: payroll ? payroll.netSalary : suggestedNet,
        totalDeductions: payroll
          ? payroll.totalDeductions
          : round2(adj.deduction + attendanceDeduction + suggestedAdvance),
        payrollId: payroll?.id ?? null,
        payrollNumber: payroll?.payrollNumber ?? null,
        payrollStatus: payroll?.status ?? null,
        treasuryName: payroll?.treasuryName ?? null,
        paidAt: payroll?.paidAt ?? null,
      };
    });

    const withSalary = items.filter(
      (i) => i.baseSalary > 0 || i.allowances > 0,
    );
    const summary = {
      employeesCount: withSalary.length,
      totalBase: round2(withSalary.reduce((s, i) => s + i.baseSalary, 0)),
      totalAllowances: round2(
        withSalary.reduce((s, i) => s + i.allowances, 0),
      ),
      totalBonuses: round2(withSalary.reduce((s, i) => s + i.bonuses, 0)),
      totalDeductions: round2(
        withSalary.reduce((s, i) => s + i.totalDeductions, 0),
      ),
      totalAttendanceDeduction: round2(
        withSalary.reduce((s, i) => s + i.attendanceDeduction, 0),
      ),
      totalAdvancesOutstanding: round2(
        withSalary.reduce((s, i) => s + i.advancesOutstanding, 0),
      ),
      totalNet: round2(withSalary.reduce((s, i) => s + i.netSalary, 0)),
      totalPaid: round2(
        withSalary
          .filter((i) => i.payrollStatus === 'paid')
          .reduce((s, i) => s + i.netSalary, 0),
      ),
      paidCount: withSalary.filter((i) => i.payrollStatus === 'paid').length,
      draftCount: withSalary.filter((i) => i.payrollStatus === 'draft').length,
      pendingCount: withSalary.filter((i) => !i.payrollStatus).length,
    };

    return { period, summary, items, periods: periods.periods };
  }

  async getEmployeeStatement(
    employeeId: number,
    periodInput: string | undefined,
    requester: TokenPayload,
  ) {
    if (
      requester.sub !== employeeId &&
      !['gm', 'hr'].includes(requester.roleKey)
    ) {
      throw new ForbiddenException('ليس لديك صلاحية عرض كشف هذا الموظف');
    }

    const period = normalizePeriod(periodInput);

    const empRes = await this.db.query<{
      id: number;
      employee_code: string | null;
      full_name: string;
      role: string;
      role_key: string;
      department: string;
      showroom_name: string | null;
      phone: string | null;
      email: string | null;
      avatar_url: string | null;
      base_salary: string;
      salary_allowances: string;
      salary_notes: string | null;
      hire_date: string | null;
    }>(
      `SELECT e.id, e.employee_code, e.full_name,
              COALESCE(r.label, e.role) AS role, e.role_key, e.department,
              s.name AS showroom_name, e.phone, e.email, e.avatar_url,
              e.base_salary::text, e.salary_allowances::text, e.salary_notes,
              TO_CHAR(e.hire_date, 'YYYY-MM-DD') AS hire_date
       FROM employees e
       LEFT JOIN showrooms s ON s.id = e.showroom_id
       LEFT JOIN job_roles r ON r.role_key = e.role_key
       WHERE e.id = $1`,
      [employeeId],
    );
    const emp = empRes.rows[0];
    if (!emp) throw new NotFoundException('الموظف غير موجود');

    const [adjRes, advRes, payRes, attendanceRes] = await Promise.all([
      this.db.query<AdjustmentRow>(
        `SELECT a.id, a.adjustment_number, a.employee_id, e.full_name AS employee_name,
                e.employee_code, e.department, a.kind, a.category, a.title, a.amount::text,
                TO_CHAR(a.adjustment_date, 'YYYY-MM-DD') AS adjustment_date,
                a.apply_month, a.status, a.reason, a.notes, a.payroll_id,
                cr.full_name AS created_by_name, a.created_at, a.updated_at
         FROM employee_salary_adjustments a
         JOIN employees e ON e.id = a.employee_id
         LEFT JOIN employees cr ON cr.id = a.created_by_id
         WHERE a.employee_id = $1
         ORDER BY a.apply_month DESC, a.adjustment_date DESC, a.id DESC
         LIMIT 200`,
        [employeeId],
      ),
      this.db.query<{
        id: number;
        advance_number: string;
        amount: string;
        paid_amount: string;
        remaining_amount: string;
        status: string;
        advance_date: string;
        due_date: string | null;
        reason: string | null;
        treasury_name: string | null;
      }>(
        `SELECT a.id, a.advance_number, a.amount::text, a.paid_amount::text,
                a.remaining_amount::text, a.status,
                TO_CHAR(a.advance_date, 'YYYY-MM-DD') AS advance_date,
                TO_CHAR(a.due_date, 'YYYY-MM-DD') AS due_date, a.reason,
                ta.name AS treasury_name
         FROM employee_advances a
         LEFT JOIN treasury_accounts ta ON ta.id = a.treasury_account_id
         WHERE a.employee_id = $1
         ORDER BY a.id DESC`,
        [employeeId],
      ),
      this.db.query<PayrollRow>(
        `SELECT p.id, p.payroll_number, p.employee_id, e.full_name AS employee_name,
                e.employee_code, e.department, p.period, p.base_salary::text,
                p.allowances::text, p.bonuses::text, p.deductions::text,
                p.advance_deduction::text, p.manual_bonus::text, p.manual_deduction::text,
              p.attendance_deduction::text, p.work_days, p.daily_rate::text,
              p.present_days, p.absent_days, p.paid_leave_days, p.unpaid_leave_days,
                p.gross_salary::text, p.net_salary::text, p.status,
                p.treasury_account_id, ta.name AS treasury_name, p.notes,
                TO_CHAR(p.paid_at, 'YYYY-MM-DD"T"HH24:MI:SS') AS paid_at,
                p.created_at, p.updated_at
         FROM employee_payrolls p
         JOIN employees e ON e.id = p.employee_id
         LEFT JOIN treasury_accounts ta ON ta.id = p.treasury_account_id
         WHERE p.employee_id = $1
         ORDER BY p.period DESC, p.id DESC
         LIMIT 60`,
        [employeeId],
      ),
      this.attendance.getMonthlySummary(period, [employeeId]),
    ]);

    const adjustments = adjRes.rows.map((r) => this.mapAdjustment(r));
    const advances = advRes.rows.map((r) => ({
      id: r.id,
      advanceNumber: r.advance_number,
      amount: round2(toNum(r.amount)),
      paidAmount: round2(toNum(r.paid_amount)),
      remainingAmount: round2(toNum(r.remaining_amount)),
      status: r.status,
      advanceDate: r.advance_date,
      dueDate: r.due_date,
      reason: r.reason,
      treasuryName: r.treasury_name,
    }));
    const payrolls = payRes.rows.map((r) => this.mapPayroll(r));

    const periodAdjustments = adjustments.filter(
      (a) => a.applyMonth === period && a.status !== 'cancelled',
    );
    const bonuses = round2(
      periodAdjustments
        .filter((a) => a.kind === 'bonus')
        .reduce((s, a) => s + a.amount, 0),
    );
    const deductions = round2(
      periodAdjustments
        .filter((a) => a.kind !== 'bonus')
        .reduce((s, a) => s + a.amount, 0),
    );
    const advancesOutstanding = round2(
      advances.reduce((s, a) => s + a.remainingAmount, 0),
    );
    const currentPayroll = payrolls.find((p) => p.period === period) ?? null;
    const latestPaid = payrolls.find((p) => p.status === 'paid') ?? null;
    const attendanceItem = attendanceRes.items[0] ?? null;
    const attendanceDeduction = currentPayroll
      ? currentPayroll.attendanceDeduction
      : round2(attendanceItem?.deduction ?? 0);

    const summary = {
      baseSalary: round2(toNum(emp.base_salary)),
      allowances: round2(toNum(emp.salary_allowances)),
      bonuses,
      deductions,
      advancesOutstanding,
      attendanceDeduction,
      workDays: currentPayroll ? currentPayroll.workDays : attendanceItem?.workDays ?? 0,
      dailyRate: currentPayroll
        ? currentPayroll.dailyRate
        : attendanceItem?.dailyRate ?? 0,
      presentDays: currentPayroll
        ? currentPayroll.presentDays
        : attendanceItem?.presentDays ?? 0,
      absentDays: currentPayroll
        ? currentPayroll.absentDays
        : attendanceItem?.absentDays ?? 0,
      paidLeaveDays: currentPayroll
        ? currentPayroll.paidLeaveDays
        : attendanceItem?.paidLeaveDays ?? 0,
      unpaidLeaveDays: currentPayroll
        ? currentPayroll.unpaidLeaveDays
        : attendanceItem?.unpaidLeaveDays ?? 0,
      totalPaidLifetime: round2(
        payrolls
          .filter((p) => p.status === 'paid')
          .reduce((s, p) => s + p.netSalary, 0),
      ),
      payrollsCount: payrolls.length,
      currentNet: currentPayroll
        ? currentPayroll.netSalary
        : round2(
            round2(toNum(emp.base_salary)) +
              round2(toNum(emp.salary_allowances)) +
              bonuses -
              deductions -
              attendanceDeduction,
          ),
    };

    return {
      employee: {
        id: emp.id,
        employeeCode: emp.employee_code,
        fullName: emp.full_name,
        role: emp.role,
        roleKey: emp.role_key,
        department: emp.showroom_name || emp.department,
        phone: emp.phone,
        email: emp.email,
        avatarUrl: emp.avatar_url,
        hireDate: emp.hire_date,
        salaryNotes: emp.salary_notes,
      },
      period,
      summary,
      adjustments,
      periodAdjustments,
      advances,
      payrolls,
      currentPayroll,
      latestPaid,
      attendance: attendanceItem,
    };
  }

  async getMyStatement(requester: TokenPayload, periodInput?: string) {
    return this.getEmployeeStatement(requester.sub, periodInput, requester);
  }
}

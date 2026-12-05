import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import { type TokenPayload } from '../auth/auth.service';
import { DatabaseService } from '../database/database.service';

export type AttendanceStatus =
  | 'present'
  | 'absent'
  | 'late'
  | 'leave'
  | 'holiday'
  | 'weekend'
  | 'remote';

export type LeaveType = 'paid' | 'unpaid' | 'sick';
export type LeaveStatus = 'pending' | 'approved' | 'rejected' | 'cancelled';

const ATTENDANCE_STATUSES: AttendanceStatus[] = [
  'present',
  'absent',
  'late',
  'leave',
  'holiday',
  'weekend',
  'remote',
];

const LEAVE_TYPES: LeaveType[] = ['paid', 'unpaid', 'sick'];

const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export interface HrSettings {
  monthlyWorkDays: number;
  weeklyHolidays: number[];
  absenceMultiplier: number;
  updatedAt?: string | null;
}

export interface EmployeeAttendanceSummary {
  employeeId: number;
  fullName: string;
  employeeCode: string | null;
  department: string | null;
  role: string;
  roleKey: string;
  baseSalary: number;
  monthlyWorkDays: number;
  workDays: number;
  presentDays: number;
  absentDays: number;
  paidLeaveDays: number;
  unpaidLeaveDays: number;
  lateDays: number;
  dailyRate: number;
  absenceMultiplier: number;
  deduction: number;
}

interface SettingsRow {
  monthly_work_days: number;
  weekly_holidays: number[] | null;
  absence_multiplier: string;
  updated_at: string | null;
}

interface EmployeeRow {
  id: number;
  full_name: string;
  employee_code: string | null;
  department: string | null;
  role: string;
  role_key: string;
  base_salary: string;
}

interface AttendanceRow {
  id: number;
  employee_id: number;
  employee_name?: string;
  attendance_date: string;
  status: AttendanceStatus;
  check_in: string | null;
  check_out: string | null;
  late_minutes: number;
  leave_request_id: number | null;
  notes: string | null;
}

interface LeaveRow {
  id: number;
  request_number: string;
  employee_id: number;
  employee_name: string;
  employee_code: string | null;
  department: string | null;
  leave_type: LeaveType;
  start_date: string;
  end_date: string;
  days_count: number;
  reason: string | null;
  status: LeaveStatus;
  decision_by_id: number | null;
  decision_by_name: string | null;
  decision_at: string | null;
  decision_notes: string | null;
  created_at: string;
  updated_at: string;
}

function round2(value: number): number {
  return Number((Number.isFinite(value) ? value : 0).toFixed(2));
}

function toNum(value: string | number | null | undefined): number {
  if (value === null || value === undefined || value === '') return 0;
  const num = Number(value);
  return Number.isFinite(num) ? num : 0;
}

function normalizeMonth(input?: string | null): string {
  const trimmed = input?.trim();
  if (trimmed && MONTH_RE.test(trimmed)) return trimmed;
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

function todayStr(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate(),
  ).padStart(2, '0')}`;
}

function isDate(value: string | null | undefined): value is string {
  return Boolean(value && DATE_RE.test(value));
}

function monthRange(month: string): { start: string; end: string; days: string[] } {
  const [year, mon] = month.split('-').map(Number);
  const lastDay = new Date(Date.UTC(year, mon, 0)).getUTCDate();
  const days: string[] = [];
  for (let day = 1; day <= lastDay; day += 1) {
    days.push(
      `${year}-${String(mon).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
    );
  }
  return { start: days[0], end: days[days.length - 1], days };
}

function eachDate(start: string, end: string): string[] {
  const dates: string[] = [];
  const cursor = new Date(`${start}T00:00:00Z`);
  const last = new Date(`${end}T00:00:00Z`);
  while (cursor.getTime() <= last.getTime()) {
    dates.push(cursor.toISOString().slice(0, 10));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return dates;
}

function weekdayOf(date: string): number {
  return new Date(`${date}T00:00:00Z`).getUTCDay();
}

function leaveTypeLabel(type: string): string {
  if (type === 'unpaid') return 'إجازة بدون أجر';
  if (type === 'sick') return 'إجازة مرضية';
  return 'إجازة مدفوعة الأجر';
}

function attendanceLabel(status: string): string {
  const labels: Record<string, string> = {
    present: 'حاضر',
    absent: 'غائب',
    late: 'متأخر',
    leave: 'إجازة',
    holiday: 'عطلة رسمية',
    weekend: 'إجازة أسبوعية',
    remote: 'عمل عن بُعد',
  };
  return labels[status] || status;
}

@Injectable()
export class AttendanceService {
  constructor(
    private readonly db: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  /* ------------------------------------------------------------------ */
  /* Settings                                                            */
  /* ------------------------------------------------------------------ */

  async getSettings(): Promise<HrSettings> {
    const res = await this.db.query<SettingsRow>(
      `SELECT monthly_work_days, weekly_holidays, absence_multiplier::text,
              TO_CHAR(updated_at, 'YYYY-MM-DD"T"HH24:MI:SS') AS updated_at
       FROM hr_settings WHERE id = 1`,
    );
    const row = res.rows[0];
    if (!row) {
      await this.db.query(
        'INSERT INTO hr_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING',
      );
      return {
        monthlyWorkDays: 26,
        weeklyHolidays: [5],
        absenceMultiplier: 1,
        updatedAt: null,
      };
    }
    return {
      monthlyWorkDays: Number(row.monthly_work_days || 26),
      weeklyHolidays: Array.isArray(row.weekly_holidays)
        ? row.weekly_holidays.map((d) => Number(d)).filter((d) => d >= 0 && d <= 6)
        : [5],
      absenceMultiplier: round2(toNum(row.absence_multiplier) || 1),
      updatedAt: row.updated_at,
    };
  }

  async updateSettings(
    dto: {
      monthlyWorkDays?: number;
      weeklyHolidays?: number[];
      absenceMultiplier?: number;
    },
    user: TokenPayload,
  ): Promise<HrSettings> {
    const current = await this.getSettings();
    const monthlyWorkDays =
      dto.monthlyWorkDays !== undefined
        ? Math.trunc(Number(dto.monthlyWorkDays))
        : current.monthlyWorkDays;
    if (!Number.isFinite(monthlyWorkDays) || monthlyWorkDays < 1 || monthlyWorkDays > 31) {
      throw new BadRequestException('عدد أيام العمل الشهرية يجب أن يكون بين 1 و 31');
    }

    let weeklyHolidays = current.weeklyHolidays;
    if (Array.isArray(dto.weeklyHolidays)) {
      const unique = Array.from(
        new Set(
          dto.weeklyHolidays
            .map((d) => Math.trunc(Number(d)))
            .filter((d) => Number.isFinite(d) && d >= 0 && d <= 6),
        ),
      ).sort((a, b) => a - b);
      weeklyHolidays = unique;
    }

    const absenceMultiplier =
      dto.absenceMultiplier !== undefined
        ? round2(Math.max(0, Number(dto.absenceMultiplier)))
        : current.absenceMultiplier;
    if (!Number.isFinite(absenceMultiplier) || absenceMultiplier > 10) {
      throw new BadRequestException('معامل خصم الغياب يجب أن يكون بين 0 و 10');
    }

    await this.db.query(
      `INSERT INTO hr_settings (id, monthly_work_days, weekly_holidays, absence_multiplier, updated_at)
       VALUES (1, $1, $2::int[], $3, NOW())
       ON CONFLICT (id) DO UPDATE SET
         monthly_work_days = EXCLUDED.monthly_work_days,
         weekly_holidays = EXCLUDED.weekly_holidays,
         absence_multiplier = EXCLUDED.absence_multiplier,
         updated_at = NOW()`,
      [monthlyWorkDays, weeklyHolidays, absenceMultiplier],
    );

    await this.audit.log({
      actor: user,
      category: 'permissions',
      action: 'update',
      entityType: 'hr_settings',
      entityId: 1,
      entityLabel: 'إعدادات الحضور والإجازات',
      summary: `تحديث إعدادات الحضور: ${monthlyWorkDays} يوم عمل، إجازات أسبوعية ${weeklyHolidays.join('، ') || 'لا يوجد'}`,
      afterData: { monthlyWorkDays, weeklyHolidays, absenceMultiplier },
    });

    return this.getSettings();
  }

  /* ------------------------------------------------------------------ */
  /* Helpers                                                             */
  /* ------------------------------------------------------------------ */

  private workingDays(settings: HrSettings, month: string): string[] {
    const range = monthRange(month);
    return range.days.filter(
      (day) => !settings.weeklyHolidays.includes(weekdayOf(day)),
    );
  }

  private async loadEmployees(employeeIds?: number[]): Promise<EmployeeRow[]> {
    const ids = employeeIds && employeeIds.length > 0 ? employeeIds : null;
    const res = await this.db.query<EmployeeRow>(
      `SELECT e.id, e.full_name, e.employee_code, e.department,
              e.role_key, COALESCE(r.label, e.role) AS role,
              e.base_salary::text
       FROM employees e
       LEFT JOIN job_roles r ON r.role_key = e.role_key
       WHERE ($1::int[] IS NULL OR e.id = ANY($1::int[]))
       ORDER BY e.id ASC`,
      [ids],
    );
    return res.rows;
  }

  private async loadAttendanceRows(
    month: string,
    employeeIds?: number[],
  ): Promise<AttendanceRow[]> {
    const range = monthRange(month);
    const ids = employeeIds && employeeIds.length > 0 ? employeeIds : null;
    const res = await this.db.query<AttendanceRow>(
      `SELECT a.id, a.employee_id, e.full_name AS employee_name,
              TO_CHAR(a.attendance_date, 'YYYY-MM-DD') AS attendance_date,
              a.status, TO_CHAR(a.check_in, 'HH24:MI') AS check_in,
              TO_CHAR(a.check_out, 'HH24:MI') AS check_out,
              a.late_minutes, a.leave_request_id, a.notes
       FROM employee_attendance a
       JOIN employees e ON e.id = a.employee_id
       WHERE a.attendance_date BETWEEN $1::date AND $2::date
         AND ($3::int[] IS NULL OR a.employee_id = ANY($3::int[]))
       ORDER BY a.attendance_date DESC, e.full_name ASC`,
      [range.start, range.end, ids],
    );
    return res.rows;
  }

  private async loadApprovedLeaves(
    month: string,
    employeeIds?: number[],
  ): Promise<
    {
      id: number;
      employee_id: number;
      leave_type: LeaveType;
      start_date: string;
      end_date: string;
    }[]
  > {
    const range = monthRange(month);
    const ids = employeeIds && employeeIds.length > 0 ? employeeIds : null;
    const res = await this.db.query<{
      id: number;
      employee_id: number;
      leave_type: LeaveType;
      start_date: string;
      end_date: string;
    }>(
      `SELECT id, employee_id, leave_type,
              TO_CHAR(start_date, 'YYYY-MM-DD') AS start_date,
              TO_CHAR(end_date, 'YYYY-MM-DD') AS end_date
       FROM employee_leave_requests
       WHERE status = 'approved'
         AND start_date <= $2::date
         AND end_date >= $1::date
         AND ($3::int[] IS NULL OR employee_id = ANY($3::int[]))`,
      [range.start, range.end, ids],
    );
    return res.rows;
  }

  private buildSummaries(
    month: string,
    settings: HrSettings,
    employees: EmployeeRow[],
    attendance: AttendanceRow[],
    leaves: { employee_id: number; leave_type: LeaveType; start_date: string; end_date: string }[],
  ): { workDays: number; items: EmployeeAttendanceSummary[] } {
    const workDays = this.workingDays(settings, month);
    const range = monthRange(month);

    const attendanceMap = new Map<string, AttendanceRow>();
    for (const row of attendance) {
      attendanceMap.set(`${row.employee_id}:${row.attendance_date}`, row);
    }

    const paidLeaveByEmployee = new Map<number, Set<string>>();
    const unpaidLeaveByEmployee = new Map<number, Set<string>>();
    for (const leave of leaves) {
      const overlapStart = leave.start_date > range.start ? leave.start_date : range.start;
      const overlapEnd = leave.end_date < range.end ? leave.end_date : range.end;
      if (overlapStart > overlapEnd) continue;
      for (const date of eachDate(overlapStart, overlapEnd)) {
        if (settings.weeklyHolidays.includes(weekdayOf(date))) continue;
        if (leave.leave_type === 'unpaid') {
          const set = unpaidLeaveByEmployee.get(leave.employee_id) ?? new Set<string>();
          set.add(date);
          unpaidLeaveByEmployee.set(leave.employee_id, set);
        } else {
          const set = paidLeaveByEmployee.get(leave.employee_id) ?? new Set<string>();
          set.add(date);
          paidLeaveByEmployee.set(leave.employee_id, set);
        }
      }
    }

    const items = employees.map((emp) => {
      const paidSet = paidLeaveByEmployee.get(emp.id) ?? new Set<string>();
      const unpaidSet = unpaidLeaveByEmployee.get(emp.id) ?? new Set<string>();
      let presentDays = 0;
      let absentDays = 0;
      let lateDays = 0;
      let paidLeaveDays = 0;
      let unpaidLeaveDays = 0;

      for (const date of workDays) {
        if (paidSet.has(date)) {
          paidLeaveDays += 1;
          continue;
        }
        if (unpaidSet.has(date)) {
          unpaidLeaveDays += 1;
          continue;
        }
        const record = attendanceMap.get(`${emp.id}:${date}`);
        if (!record) continue;
        if (record.status === 'absent') {
          absentDays += 1;
        } else if (record.status === 'late') {
          presentDays += 1;
          lateDays += 1;
        } else if (record.status === 'present' || record.status === 'remote') {
          presentDays += 1;
        }
      }

      const baseSalary = round2(toNum(emp.base_salary));
      const dailyRate =
        settings.monthlyWorkDays > 0
          ? round2(baseSalary / settings.monthlyWorkDays)
          : 0;
      const deduction = round2(
        (absentDays + unpaidLeaveDays) * dailyRate * settings.absenceMultiplier,
      );

      return {
        employeeId: emp.id,
        fullName: emp.full_name,
        employeeCode: emp.employee_code,
        department: emp.department,
        role: emp.role,
        roleKey: emp.role_key,
        baseSalary,
        monthlyWorkDays: settings.monthlyWorkDays,
        workDays: workDays.length,
        presentDays,
        absentDays,
        paidLeaveDays,
        unpaidLeaveDays,
        lateDays,
        dailyRate,
        absenceMultiplier: settings.absenceMultiplier,
        deduction,
      };
    });

    return { workDays: workDays.length, items };
  }

  /**
   * Used by the payroll module to compute attendance-driven deductions.
   */
  async getMonthlySummary(period?: string, employeeIds?: number[]) {
    const month = normalizeMonth(period);
    const settings = await this.getSettings();
    const [employees, attendance, leaves] = await Promise.all([
      this.loadEmployees(employeeIds),
      this.loadAttendanceRows(month, employeeIds),
      this.loadApprovedLeaves(month, employeeIds),
    ]);
    const computed = this.buildSummaries(month, settings, employees, attendance, leaves);
    return {
      month,
      settings,
      workDays: computed.workDays,
      items: computed.items,
    };
  }

  /* ------------------------------------------------------------------ */
  /* Attendance register                                                 */
  /* ------------------------------------------------------------------ */

  async getRegister(filters?: {
    month?: string;
    employeeId?: number;
    q?: string;
    status?: string;
  }) {
    const month = normalizeMonth(filters?.month);
    const settings = await this.getSettings();
    const employeeId = filters?.employeeId || null;
    const [employees, attendance, leaves] = await Promise.all([
      this.loadEmployees(employeeId ? [employeeId] : undefined),
      this.loadAttendanceRows(month, employeeId ? [employeeId] : undefined),
      this.loadApprovedLeaves(month, employeeId ? [employeeId] : undefined),
    ]);
    const computed = this.buildSummaries(month, settings, employees, attendance, leaves);

    const q = filters?.q?.trim().toLowerCase();
    const status = filters?.status?.trim();
    const recordsByEmployee = new Map<number, AttendanceRow[]>();
    for (const row of attendance) {
      if (status && row.status !== status) continue;
      const list = recordsByEmployee.get(row.employee_id) ?? [];
      list.push(row);
      recordsByEmployee.set(row.employee_id, list);
    }

    const items = computed.items
      .filter((item) => {
        if (!q) return true;
        return (
          item.fullName.toLowerCase().includes(q) ||
          (item.employeeCode || '').toLowerCase().includes(q) ||
          (item.department || '').toLowerCase().includes(q)
        );
      })
      .map((item) => ({
        ...item,
        records: (recordsByEmployee.get(item.employeeId) ?? []).map((row) =>
          this.mapAttendance(row),
        ),
      }));

    const summary = {
      employeesCount: items.length,
      workDays: computed.workDays,
      totalPresentDays: items.reduce((s, i) => s + i.presentDays, 0),
      totalAbsentDays: items.reduce((s, i) => s + i.absentDays, 0),
      totalPaidLeaveDays: items.reduce((s, i) => s + i.paidLeaveDays, 0),
      totalUnpaidLeaveDays: items.reduce((s, i) => s + i.unpaidLeaveDays, 0),
      totalLateDays: items.reduce((s, i) => s + i.lateDays, 0),
      totalAttendanceDeduction: round2(
        items.reduce((s, i) => s + i.deduction, 0),
      ),
    };

    return { month, settings, summary, items };
  }

  async getMyAttendance(monthInput: string | undefined, requester: TokenPayload) {
    const month = normalizeMonth(monthInput);
    const settings = await this.getSettings();
    const [employees, attendance, leaves] = await Promise.all([
      this.loadEmployees([requester.sub]),
      this.loadAttendanceRows(month, [requester.sub]),
      this.loadApprovedLeaves(month, [requester.sub]),
    ]);
    const computed = this.buildSummaries(month, settings, employees, attendance, leaves);
    const item = computed.items[0] ?? null;

    const leaveRes = await this.db.query<LeaveRow>(
      `SELECT l.id, l.request_number, l.employee_id, e.full_name AS employee_name,
              e.employee_code, e.department, l.leave_type,
              TO_CHAR(l.start_date, 'YYYY-MM-DD') AS start_date,
              TO_CHAR(l.end_date, 'YYYY-MM-DD') AS end_date,
              l.days_count, l.reason, l.status, l.decision_by_id,
              d.full_name AS decision_by_name,
              TO_CHAR(l.decision_at, 'YYYY-MM-DD"T"HH24:MI:SS') AS decision_at,
              l.decision_notes, l.created_at, l.updated_at
       FROM employee_leave_requests l
       JOIN employees e ON e.id = l.employee_id
       LEFT JOIN employees d ON d.id = l.decision_by_id
       WHERE l.employee_id = $1
         AND l.start_date <= $3::date
         AND l.end_date >= $2::date
       ORDER BY l.start_date DESC, l.id DESC`,
      [requester.sub, monthRange(month).start, monthRange(month).end],
    );

    return {
      month,
      settings,
      workDays: computed.workDays,
      summary: item,
      records: attendance.map((row) => this.mapAttendance(row)),
      leaves: leaveRes.rows.map((row) => this.mapLeave(row)),
    };
  }

  private mapAttendance(row: AttendanceRow) {
    return {
      id: row.id,
      employeeId: row.employee_id,
      employeeName: row.employee_name ?? null,
      attendanceDate: row.attendance_date,
      status: row.status,
      statusLabel: attendanceLabel(row.status),
      checkIn: row.check_in,
      checkOut: row.check_out,
      lateMinutes: Number(row.late_minutes || 0),
      leaveRequestId: row.leave_request_id,
      notes: row.notes,
    };
  }

  async markAttendance(
    dto: {
      employeeId: number;
      attendanceDate: string;
      status?: string;
      checkIn?: string | null;
      checkOut?: string | null;
      lateMinutes?: number;
      notes?: string;
    },
    user: TokenPayload,
  ) {
    const employeeId = Number(dto.employeeId);
    if (!employeeId) throw new BadRequestException('اختر الموظف');
    if (!isDate(dto.attendanceDate)) {
      throw new BadRequestException('تاريخ الحضور غير صالح');
    }
    const status: AttendanceStatus = ATTENDANCE_STATUSES.includes(
      dto.status as AttendanceStatus,
    )
      ? (dto.status as AttendanceStatus)
      : 'present';
    const lateMinutes = Math.max(0, Math.trunc(Number(dto.lateMinutes || 0)));
    const checkIn = /^\d{2}:\d{2}$/.test(dto.checkIn || '') ? dto.checkIn! : null;
    const checkOut = /^\d{2}:\d{2}$/.test(dto.checkOut || '') ? dto.checkOut! : null;

    const emp = await this.db.query<{ id: number; full_name: string }>(
      'SELECT id, full_name FROM employees WHERE id = $1',
      [employeeId],
    );
    if (!emp.rows[0]) throw new NotFoundException('الموظف غير موجود');

    const settings = await this.getSettings();
    if (
      settings.weeklyHolidays.includes(weekdayOf(dto.attendanceDate)) &&
      status !== 'holiday' &&
      status !== 'weekend'
    ) {
      throw new BadRequestException(
        'هذا اليوم إجازة أسبوعية للشركة. اختر «إجازة أسبوعية» أو «عطلة رسمية» أو عدّل إعدادات الإجازات الأسبوعية',
      );
    }

    const res = await this.db.query<{ id: number }>(
      `INSERT INTO employee_attendance
         (employee_id, attendance_date, status, check_in, check_out,
          late_minutes, leave_request_id, notes, created_by_id)
       VALUES ($1, $2::date, $3, $4::time, $5::time, $6, NULL, $7, $8)
       ON CONFLICT (employee_id, attendance_date) DO UPDATE SET
         status = EXCLUDED.status,
         check_in = EXCLUDED.check_in,
         check_out = EXCLUDED.check_out,
         late_minutes = EXCLUDED.late_minutes,
         leave_request_id = NULL,
         notes = EXCLUDED.notes,
         updated_at = NOW()
       RETURNING id`,
      [
        employeeId,
        dto.attendanceDate,
        status,
        checkIn,
        checkOut,
        lateMinutes,
        dto.notes?.trim() || null,
        user.sub,
      ],
    );

    await this.audit.log({
      actor: user,
      category: 'permissions',
      action: 'update',
      entityType: 'employee_attendance',
      entityId: res.rows[0].id,
      entityLabel: `${emp.rows[0].full_name} — ${dto.attendanceDate}`,
      summary: `تسجيل حضور (${attendanceLabel(status)}) للموظف ${emp.rows[0].full_name} بتاريخ ${dto.attendanceDate}`,
      afterData: { employeeId, attendanceDate: dto.attendanceDate, status },
    });

    const rows = await this.loadAttendanceRows(
      dto.attendanceDate.slice(0, 7),
      [employeeId],
    );
    const row = rows.find((r) => r.attendance_date === dto.attendanceDate);
    return row ? this.mapAttendance(row) : { id: res.rows[0].id };
  }

  async bulkMarkAttendance(
    dto: {
      employeeIds?: number[];
      attendanceDate?: string;
      dates?: string[];
      status?: string;
      notes?: string;
    },
    user: TokenPayload,
  ) {
    const status: AttendanceStatus = ATTENDANCE_STATUSES.includes(
      dto.status as AttendanceStatus,
    )
      ? (dto.status as AttendanceStatus)
      : 'present';
    const rawDates = Array.isArray(dto.dates) && dto.dates.length > 0
      ? dto.dates
      : dto.attendanceDate
        ? [dto.attendanceDate]
        : [];
    const dates = Array.from(new Set(rawDates.filter(isDate)));
    if (dates.length === 0) throw new BadRequestException('حدد تاريخًا واحدًا على الأقل');
    if (dates.length > 366) throw new BadRequestException('النطاق الزمني كبير جدًا');

    const requestedIds = Array.isArray(dto.employeeIds)
      ? dto.employeeIds.map((id) => Number(id)).filter((id) => id > 0)
      : [];
    const employees = await this.loadEmployees(
      requestedIds.length > 0 ? requestedIds : undefined,
    );
    if (employees.length === 0) throw new BadRequestException('لا يوجد موظفون');

    const settings = await this.getSettings();
    let saved = 0;
    for (const emp of employees) {
      for (const date of dates) {
        if (
          settings.weeklyHolidays.includes(weekdayOf(date)) &&
          status !== 'holiday' &&
          status !== 'weekend'
        ) {
          continue;
        }
        await this.db.query(
          `INSERT INTO employee_attendance
             (employee_id, attendance_date, status, late_minutes, leave_request_id, notes, created_by_id)
           VALUES ($1, $2::date, $3, 0, NULL, $4, $5)
           ON CONFLICT (employee_id, attendance_date) DO UPDATE SET
             status = EXCLUDED.status,
             leave_request_id = NULL,
             notes = EXCLUDED.notes,
             updated_at = NOW()`,
          [
            emp.id,
            date,
            status,
            dto.notes?.trim() || null,
            user.sub,
          ],
        );
        saved += 1;
      }
    }

    await this.audit.log({
      actor: user,
      category: 'permissions',
      action: 'update',
      entityType: 'employee_attendance',
      entityId: null,
      entityLabel: 'تسجيل حضور جماعي',
      summary: `تسجيل حضور جماعي (${attendanceLabel(status)}) لعدد ${employees.length} موظف في ${dates.length} يوم`,
      afterData: { status, dates: dates.length, employees: employees.length },
    });

    return { saved, employees: employees.length, dates: dates.length };
  }

  async deleteAttendance(id: number, user: TokenPayload) {
    const res = await this.db.query<AttendanceRow>(
      `SELECT a.id, a.employee_id, e.full_name AS employee_name,
              TO_CHAR(a.attendance_date, 'YYYY-MM-DD') AS attendance_date,
              a.status, TO_CHAR(a.check_in, 'HH24:MI') AS check_in,
              TO_CHAR(a.check_out, 'HH24:MI') AS check_out,
              a.late_minutes, a.leave_request_id, a.notes
       FROM employee_attendance a
       JOIN employees e ON e.id = a.employee_id
       WHERE a.id = $1`,
      [id],
    );
    const row = res.rows[0];
    if (!row) throw new NotFoundException('سجل الحضور غير موجود');
    await this.db.query('DELETE FROM employee_attendance WHERE id = $1', [id]);
    await this.audit.log({
      actor: user,
      category: 'permissions',
      action: 'delete',
      entityType: 'employee_attendance',
      entityId: id,
      entityLabel: `${row.employee_name} — ${row.attendance_date}`,
      summary: `حذف سجل حضور ${row.employee_name} بتاريخ ${row.attendance_date}`,
      beforeData: { status: row.status },
    });
    return { deleted: true, id };
  }

  /* ------------------------------------------------------------------ */
  /* Leave requests                                                      */
  /* ------------------------------------------------------------------ */

  private mapLeave(row: LeaveRow) {
    return {
      id: row.id,
      requestNumber: row.request_number,
      employeeId: row.employee_id,
      employeeName: row.employee_name,
      employeeCode: row.employee_code,
      department: row.department,
      leaveType: row.leave_type,
      leaveTypeLabel: leaveTypeLabel(row.leave_type),
      startDate: row.start_date,
      endDate: row.end_date,
      daysCount: Number(row.days_count || 0),
      reason: row.reason,
      status: row.status,
      decisionById: row.decision_by_id,
      decisionByName: row.decision_by_name,
      decisionAt: row.decision_at,
      decisionNotes: row.decision_notes,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  private async getLeaveRow(id: number): Promise<LeaveRow> {
    const res = await this.db.query<LeaveRow>(
      `SELECT l.id, l.request_number, l.employee_id, e.full_name AS employee_name,
              e.employee_code, e.department, l.leave_type,
              TO_CHAR(l.start_date, 'YYYY-MM-DD') AS start_date,
              TO_CHAR(l.end_date, 'YYYY-MM-DD') AS end_date,
              l.days_count, l.reason, l.status, l.decision_by_id,
              d.full_name AS decision_by_name,
              TO_CHAR(l.decision_at, 'YYYY-MM-DD"T"HH24:MI:SS') AS decision_at,
              l.decision_notes, l.created_at, l.updated_at
       FROM employee_leave_requests l
       JOIN employees e ON e.id = l.employee_id
       LEFT JOIN employees d ON d.id = l.decision_by_id
       WHERE l.id = $1`,
      [id],
    );
    const row = res.rows[0];
    if (!row) throw new NotFoundException('طلب الإجازة غير موجود');
    return row;
  }

  async listLeaves(
    filters: {
      month?: string;
      status?: string;
      employeeId?: number;
      q?: string;
    },
    requester: TokenPayload,
  ) {
    const isAdmin = ['gm', 'hr'].includes(requester.roleKey);
    const month = filters.month?.trim() ? normalizeMonth(filters.month) : null;
    const range = month ? monthRange(month) : null;
    const status = filters.status?.trim() || null;
    const employeeId = isAdmin
      ? filters.employeeId || null
      : requester.sub;
    const q = filters.q?.trim() || null;

    const res = await this.db.query<LeaveRow>(
      `SELECT l.id, l.request_number, l.employee_id, e.full_name AS employee_name,
              e.employee_code, e.department, l.leave_type,
              TO_CHAR(l.start_date, 'YYYY-MM-DD') AS start_date,
              TO_CHAR(l.end_date, 'YYYY-MM-DD') AS end_date,
              l.days_count, l.reason, l.status, l.decision_by_id,
              d.full_name AS decision_by_name,
              TO_CHAR(l.decision_at, 'YYYY-MM-DD"T"HH24:MI:SS') AS decision_at,
              l.decision_notes, l.created_at, l.updated_at
       FROM employee_leave_requests l
       JOIN employees e ON e.id = l.employee_id
       LEFT JOIN employees d ON d.id = l.decision_by_id
       WHERE ($1::int IS NULL OR l.employee_id = $1)
         AND ($2::text IS NULL OR l.status = $2)
         AND ($3::date IS NULL OR (l.start_date <= $4::date AND l.end_date >= $3::date))
         AND ($5::text IS NULL OR l.request_number ILIKE '%' || $5 || '%'
              OR e.full_name ILIKE '%' || $5 || '%'
              OR COALESCE(l.reason, '') ILIKE '%' || $5 || '%')
       ORDER BY l.created_at DESC, l.id DESC`,
      [
        employeeId,
        status,
        range?.start ?? null,
        range?.end ?? null,
        q,
      ],
    );

    const items = res.rows.map((row) => this.mapLeave(row));
    const summary = {
      count: items.length,
      pendingCount: items.filter((i) => i.status === 'pending').length,
      approvedCount: items.filter((i) => i.status === 'approved').length,
      rejectedCount: items.filter((i) => i.status === 'rejected').length,
      cancelledCount: items.filter((i) => i.status === 'cancelled').length,
      totalDays: items
        .filter((i) => i.status === 'approved')
        .reduce((s, i) => s + i.daysCount, 0),
    };
    return { summary, items };
  }

  async getLeave(id: number, requester: TokenPayload) {
    const row = await this.getLeaveRow(id);
    const isAdmin = ['gm', 'hr'].includes(requester.roleKey);
    if (!isAdmin && row.employee_id !== requester.sub) {
      throw new ForbiddenException('ليس لديك صلاحية عرض هذا الطلب');
    }
    return this.mapLeave(row);
  }

  private async assertNoOverlap(
    employeeId: number,
    startDate: string,
    endDate: string,
    excludeId?: number,
  ): Promise<void> {
    const res = await this.db.query<{ id: number; request_number: string }>(
      `SELECT id, request_number
       FROM employee_leave_requests
       WHERE employee_id = $1
         AND status IN ('pending', 'approved')
         AND start_date <= $3::date
         AND end_date >= $2::date
         AND ($4::int IS NULL OR id <> $4)
       LIMIT 1`,
      [employeeId, startDate, endDate, excludeId ?? null],
    );
    if (res.rows[0]) {
      throw new BadRequestException(
        `يوجد طلب إجازة متداخل مع هذا النطاق (${res.rows[0].request_number})`,
      );
    }
  }

  private async computeLeaveDays(startDate: string, endDate: string): Promise<number> {
    const settings = await this.getSettings();
    return eachDate(startDate, endDate).filter(
      (date) => !settings.weeklyHolidays.includes(weekdayOf(date)),
    ).length;
  }

  async createLeave(
    dto: {
      employeeId?: number;
      leaveType?: string;
      startDate: string;
      endDate: string;
      reason?: string;
    },
    requester: TokenPayload,
  ) {
    const isAdmin = ['gm', 'hr'].includes(requester.roleKey);
    const employeeId = isAdmin && dto.employeeId ? Number(dto.employeeId) : requester.sub;
    if (!employeeId) throw new BadRequestException('اختر الموظف');
    if (!isDate(dto.startDate) || !isDate(dto.endDate)) {
      throw new BadRequestException('تاريخ بداية ونهاية الإجازة مطلوبان');
    }
    if (dto.endDate < dto.startDate) {
      throw new BadRequestException('تاريخ النهاية يجب أن يكون بعد تاريخ البداية');
    }
    if (eachDate(dto.startDate, dto.endDate).length > 120) {
      throw new BadRequestException('لا يمكن طلب إجازة أطول من 120 يومًا');
    }
    const leaveType: LeaveType = LEAVE_TYPES.includes(dto.leaveType as LeaveType)
      ? (dto.leaveType as LeaveType)
      : 'paid';

    const emp = await this.db.query<{ id: number; full_name: string }>(
      'SELECT id, full_name FROM employees WHERE id = $1',
      [employeeId],
    );
    if (!emp.rows[0]) throw new NotFoundException('الموظف غير موجود');

    await this.assertNoOverlap(employeeId, dto.startDate, dto.endDate);
    const daysCount = await this.computeLeaveDays(dto.startDate, dto.endDate);
    if (daysCount <= 0) {
      throw new BadRequestException(
        'كل الأيام المختارة إجازات أسبوعية، اختر نطاقًا يحتوي على أيام عمل',
      );
    }

    const prefixMonth = dto.startDate.slice(0, 7).replace('-', '');
    const seq = await this.db.query<{ n: string }>(
      `SELECT COALESCE(MAX(
                CASE WHEN request_number ~ '^LV-[0-9]{6}-[0-9]+$'
                     THEN split_part(request_number, '-', 3)::int END
              ), 0)::text AS n
       FROM employee_leave_requests
       WHERE request_number LIKE $1`,
      [`LV-${prefixMonth}-%`],
    );
    const requestNumber = `LV-${prefixMonth}-${String(
      Number(seq.rows[0]?.n || 0) + 1,
    ).padStart(3, '0')}`;

    const ins = await this.db.query<{ id: number }>(
      `INSERT INTO employee_leave_requests
         (request_number, employee_id, leave_type, start_date, end_date,
          days_count, reason, status)
       VALUES ($1, $2, $3, $4::date, $5::date, $6, $7, 'pending')
       RETURNING id`,
      [
        requestNumber,
        employeeId,
        leaveType,
        dto.startDate,
        dto.endDate,
        daysCount,
        dto.reason?.trim() || null,
      ],
    );

    await this.audit.log({
      actor: requester,
      category: 'permissions',
      action: 'create',
      entityType: 'leave_request',
      entityId: ins.rows[0].id,
      entityLabel: requestNumber,
      summary: `طلب إجازة (${leaveTypeLabel(leaveType)}) للموظف ${emp.rows[0].full_name} من ${dto.startDate} إلى ${dto.endDate}`,
      afterData: { employeeId, leaveType, daysCount },
    });

    return this.getLeave(ins.rows[0].id, requester);
  }

  async updateLeave(
    id: number,
    dto: {
      leaveType?: string;
      startDate?: string;
      endDate?: string;
      reason?: string;
    },
    requester: TokenPayload,
  ) {
    const current = await this.getLeaveRow(id);
    const isAdmin = ['gm', 'hr'].includes(requester.roleKey);
    if (!isAdmin && current.employee_id !== requester.sub) {
      throw new ForbiddenException('ليس لديك صلاحية تعديل هذا الطلب');
    }
    if (current.status !== 'pending') {
      throw new BadRequestException('لا يمكن تعديل طلب إجازة تم البت فيه');
    }

    const startDate = isDate(dto.startDate) ? dto.startDate : current.start_date;
    const endDate = isDate(dto.endDate) ? dto.endDate : current.end_date;
    if (endDate < startDate) {
      throw new BadRequestException('تاريخ النهاية يجب أن يكون بعد تاريخ البداية');
    }
    const leaveType: LeaveType = LEAVE_TYPES.includes(dto.leaveType as LeaveType)
      ? (dto.leaveType as LeaveType)
      : current.leave_type;

    await this.assertNoOverlap(current.employee_id, startDate, endDate, id);
    const daysCount = await this.computeLeaveDays(startDate, endDate);
    if (daysCount <= 0) {
      throw new BadRequestException('النطاق المختار لا يحتوي على أيام عمل');
    }

    await this.db.query(
      `UPDATE employee_leave_requests
       SET leave_type = $1, start_date = $2::date, end_date = $3::date,
           days_count = $4, reason = $5, updated_at = NOW()
       WHERE id = $6`,
      [
        leaveType,
        startDate,
        endDate,
        daysCount,
        dto.reason !== undefined ? dto.reason.trim() || null : current.reason,
        id,
      ],
    );

    await this.audit.log({
      actor: requester,
      category: 'permissions',
      action: 'update',
      entityType: 'leave_request',
      entityId: id,
      entityLabel: current.request_number,
      summary: `تعديل طلب إجازة ${current.request_number}`,
      afterData: { leaveType, startDate, endDate, daysCount },
    });

    return this.getLeave(id, requester);
  }

  async cancelLeave(id: number, requester: TokenPayload) {
    const current = await this.getLeaveRow(id);
    const isAdmin = ['gm', 'hr'].includes(requester.roleKey);
    if (!isAdmin && current.employee_id !== requester.sub) {
      throw new ForbiddenException('ليس لديك صلاحية إلغاء هذا الطلب');
    }
    if (current.status !== 'pending') {
      throw new BadRequestException('لا يمكن إلغاء طلب إجازة تم البت فيه');
    }
    await this.db.query(
      `UPDATE employee_leave_requests
       SET status = 'cancelled', decision_by_id = $1, decision_at = NOW(),
           decision_notes = 'أُلغي بواسطة الموظف/الإدارة', updated_at = NOW()
       WHERE id = $2`,
      [requester.sub, id],
    );
    await this.db.query(
      'DELETE FROM employee_attendance WHERE leave_request_id = $1',
      [id],
    );
    await this.audit.log({
      actor: requester,
      category: 'permissions',
      action: 'update',
      entityType: 'leave_request',
      entityId: id,
      entityLabel: current.request_number,
      summary: `إلغاء طلب إجازة ${current.request_number}`,
    });
    return this.getLeave(id, requester);
  }

  async decideLeave(
    id: number,
    dto: { status?: string; decisionNotes?: string },
    requester: TokenPayload,
  ) {
    const current = await this.getLeaveRow(id);
    if (current.status !== 'pending') {
      throw new BadRequestException('تم البت في هذا الطلب بالفعل');
    }
    const decision = dto.status === 'rejected' ? 'rejected' : 'approved';

    if (decision === 'approved') {
      const settings = await this.getSettings();
      const dates = eachDate(current.start_date, current.end_date).filter(
        (date) => !settings.weeklyHolidays.includes(weekdayOf(date)),
      );
      for (const date of dates) {
        await this.db.query(
          `INSERT INTO employee_attendance
             (employee_id, attendance_date, status, leave_request_id, notes, created_by_id)
           VALUES ($1, $2::date, 'leave', $3, $4, $5)
           ON CONFLICT (employee_id, attendance_date) DO UPDATE SET
             status = 'leave',
             leave_request_id = EXCLUDED.leave_request_id,
             updated_at = NOW()
           WHERE employee_attendance.status <> 'present'`,
          [
            current.employee_id,
            date,
            id,
            `إجازة ${leaveTypeLabel(current.leave_type)} — ${current.request_number}`,
            requester.sub,
          ],
        );
      }
    } else {
      await this.db.query(
        'DELETE FROM employee_attendance WHERE leave_request_id = $1',
        [id],
      );
    }

    await this.db.query(
      `UPDATE employee_leave_requests
       SET status = $1, decision_by_id = $2, decision_at = NOW(),
           decision_notes = $3, updated_at = NOW()
       WHERE id = $4`,
      [
        decision,
        requester.sub,
        dto.decisionNotes?.trim() || null,
        id,
      ],
    );

    await this.audit.log({
      actor: requester,
      category: 'permissions',
      action: decision === 'approved' ? 'approve' : 'reject',
      entityType: 'leave_request',
      entityId: id,
      entityLabel: current.request_number,
      summary: `${decision === 'approved' ? 'اعتماد' : 'رفض'} طلب إجازة ${current.request_number} للموظف ${current.employee_name}`,
      afterData: { status: decision, decisionNotes: dto.decisionNotes || null },
    });

    return this.getLeave(id, requester);
  }
}

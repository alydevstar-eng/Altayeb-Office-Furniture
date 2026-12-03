import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, scryptSync, timingSafeEqual } from 'crypto';
import { DatabaseService } from '../database/database.service';

export type RoleKey =
  | 'gm'
  | 'hr'
  | 'sales_manager'
  | 'sales'
  | 'production'
  | 'marketing_manager'
  | 'marketing';

export interface EmployeeRecord {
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
  cv_url: string | null;
  contract_url: string | null;
  password_hash: string;
}

export interface AuthEmployee {
  id: number;
  employeeCode: string | null;
  username: string;
  fullName: string;
  role: string;
  roleKey: RoleKey;
  department: string;
  showroomId: number | null;
  showroomName: string | null;
  phone: string | null;
  email: string | null;
  avatarUrl: string | null;
  cvUrl: string | null;
  contractUrl: string | null;
  jobLevel?: string | null;
  baseSalary?: number;
  salaryAllowances?: number;
  salaryNotes?: string | null;
  hireDate?: string | null;
}

export interface TokenPayload {
  sub: number;
  username: string;
  roleKey: RoleKey;
  exp: number;
}

@Injectable()
export class AuthService {
  private readonly secret: string;

  constructor(
    private readonly db: DatabaseService,
    private readonly configService: ConfigService,
  ) {
    this.secret =
      this.configService.get<string>('AUTH_SECRET') ||
      'altayeb-fallback-dev-secret';
  }

  private verifyPassword(password: string, storedHash: string): boolean {
    const parts = storedHash.split(':');
    if (parts.length !== 2) return false;
    const [salt, keyHex] = parts;
    const derived = scryptSync(password, salt, 64);
    const keyBuf = Buffer.from(keyHex, 'hex');
    if (derived.length !== keyBuf.length) return false;
    return timingSafeEqual(derived, keyBuf);
  }

  private signToken(payload: TokenPayload): string {
    const data = Buffer.from(JSON.stringify(payload)).toString('base64url');
    const sig = createHmac('sha256', this.secret)
      .update(data)
      .digest('base64url');
    return `${data}.${sig}`;
  }

  verifyToken(token: string): TokenPayload {
    const parts = token.split('.');
    if (parts.length !== 2) {
      throw new UnauthorizedException('Invalid session token');
    }
    const [data, sig] = parts;
    const expectedSig = createHmac('sha256', this.secret)
      .update(data)
      .digest('base64url');

    const sigBuf = Buffer.from(sig);
    const expectedBuf = Buffer.from(expectedSig);
    if (
      sigBuf.length !== expectedBuf.length ||
      !timingSafeEqual(sigBuf, expectedBuf)
    ) {
      throw new UnauthorizedException('Invalid token signature');
    }

    const payload = JSON.parse(
      Buffer.from(data, 'base64url').toString('utf8'),
    ) as TokenPayload;

    if (!payload.exp || Date.now() > payload.exp) {
      throw new UnauthorizedException('Session expired');
    }
    return payload;
  }

  async login(
    username: string,
    password: string,
  ): Promise<{ accessToken: string; employee: AuthEmployee }> {
    const normalized = username?.trim().toLowerCase();
    if (!normalized || !password) {
      throw new UnauthorizedException('اسم المستخدم وكلمة المرور مطلوبان');
    }

    const result = await this.db.query<EmployeeRecord>(
      `SELECT e.id, e.employee_code, e.username, e.full_name, COALESCE(r.label, e.role) AS role,
              e.role_key, e.department, e.showroom_id, s.name AS showroom_name,
              e.phone, e.email, e.avatar_url, e.cv_url, e.contract_url, e.password_hash
       FROM employees e
       LEFT JOIN showrooms s ON s.id = e.showroom_id
       LEFT JOIN job_roles r ON r.role_key = e.role_key
       WHERE LOWER(e.username) = $1`,
      [normalized],
    );

    const emp = result.rows[0];
    if (!emp || !this.verifyPassword(password, emp.password_hash)) {
      throw new UnauthorizedException('بيانات الدخول غير صحيحة');
    }

    const accessToken = this.signToken({
      sub: emp.id,
      username: emp.username,
      roleKey: emp.role_key,
      exp: Date.now() + 1000 * 60 * 60 * 12,
    });

    return {
      accessToken,
      employee: {
        id: emp.id,
        employeeCode: emp.employee_code,
        username: emp.username,
        fullName: emp.full_name,
        role: emp.role,
        roleKey: emp.role_key,
        department: emp.showroom_name || emp.department,
        showroomId: emp.showroom_id,
        showroomName: emp.showroom_name || emp.department,
        phone: emp.phone,
        email: emp.email,
        avatarUrl: emp.avatar_url,
        cvUrl: emp.cv_url,
        contractUrl: emp.contract_url,
      },
    };
  }

  async getProfile(employeeId: number): Promise<
    AuthEmployee & { invoicesCount: number; invoicesTotal: number }
  > {
    const result = await this.db.query<
      Omit<EmployeeRecord, 'password_hash'> & {
        invoices_count?: string;
        invoices_total?: string;
      }
    >(
      `SELECT e.id, e.employee_code, e.username, e.full_name, COALESCE(r.label, e.role) AS role,
              e.role_key, e.department, e.showroom_id, s.name AS showroom_name,
              e.phone, e.email, e.avatar_url, e.cv_url, e.contract_url,
              (SELECT COUNT(*) FROM sales_invoices si WHERE si.employee_id = e.id AND si.status <> 'cancelled') AS invoices_count,
              (SELECT COALESCE(SUM(CASE WHEN si.currency = 'USD' THEN COALESCE(si.total_amount_egp, si.total_amount * COALESCE(si.rate_snapshot, 1)) ELSE si.total_amount END), 0) FROM sales_invoices si WHERE si.employee_id = e.id AND si.status <> 'cancelled') AS invoices_total
       FROM employees e
       LEFT JOIN showrooms s ON s.id = e.showroom_id
       LEFT JOIN job_roles r ON r.role_key = e.role_key
       WHERE e.id = $1`,
      [employeeId],
    );

    const emp = result.rows[0];
    if (!emp) {
      throw new UnauthorizedException('Employee not found');
    }

    return {
      id: emp.id,
      employeeCode: emp.employee_code,
      username: emp.username,
      fullName: emp.full_name,
      role: emp.role,
      roleKey: emp.role_key,
      department: emp.showroom_name || emp.department,
      showroomId: emp.showroom_id,
      showroomName: emp.showroom_name || emp.department,
      phone: emp.phone,
      email: emp.email,
      avatarUrl: emp.avatar_url,
      cvUrl: emp.cv_url,
      contractUrl: emp.contract_url,
      invoicesCount: Number(emp.invoices_count || 0),
      invoicesTotal: Number(emp.invoices_total || 0),
    };
  }

  async getMyEvaluations(employeeId: number) {
    const roleRes = await this.db.query<{ role_key: string }>(
      'SELECT role_key FROM employees WHERE id = $1',
      [employeeId],
    );
    if (roleRes.rows[0]?.role_key === 'gm') {
      return [];
    }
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
      [employeeId],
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
}

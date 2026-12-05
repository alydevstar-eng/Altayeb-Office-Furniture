// Empty means same-origin; Next.js rewrites /api/* to the NestJS backend,
// so the app works from localhost and from any LAN device.
export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "";

export type RoleKey =
  | "gm"
  | "hr"
  | "sales_manager"
  | "sales"
  | "production"
  | "marketing_manager"
  | "marketing";

export interface Customer {
  id: number;
  customerCode?: string | null;
  fullName: string;
  companyName: string | null;
  gender?: "male" | "female" | null;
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

export interface CustomerNote {
  id: number;
  customerId: number;
  authorId: number;
  authorName: string;
  authorUsername: string;
  note: string;
  createdAt: string;
}

export interface CustomerPhone {
  id?: number;
  phone: string;
  label: string;
}

export interface CustomerAddress {
  id?: number;
  address: string;
  label: string;
}

export interface CustomerDocument {
  id: number;
  customerId: number;
  docType: string;
  title: string | null;
  url: string;
  publicId: string;
  format: string | null;
  createdAt: string;
}

export const CUSTOMER_DOC_TYPES = [
  "عرض سعر",
  "صورة شخصية",
  "بطاقة شخصية",
  "تفويض",
  "إيصال تحويل بنكي",
  "أخرى",
] as const;

export interface Showroom {
  id: number;
  name: string;
  address: string;
  employeesCount: number;
}

export interface JobRole {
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
  canManageWhatsappSessions?: boolean;
  canViewAllWhatsappChats?: boolean;
  permissions?: Record<string, boolean>;
  guideSalaryMin?: number | null;
  guideSalaryMax?: number | null;
  employeesCount: number;
}

export interface Employee {
  id: number;
  employeeCode?: string | null;
  username: string;
  fullName: string;
  role: string;
  roleKey: RoleKey;
  department: string;
  showroomId?: number | null;
  showroomName?: string | null;
  phone: string | null;
  email: string | null;
  avatarUrl?: string | null;
  cvUrl?: string | null;
  contractUrl?: string | null;
  jobLevel?: string | null;
  baseSalary?: number;
  salaryAllowances?: number;
  salaryNotes?: string | null;
  hireDate?: string | null;
  invoicesCount?: number;
  invoicesTotal?: number;
}

export type SalaryAdjustmentKind = "bonus" | "deduction" | "penalty";
export type SalaryAdjustmentStatus = "pending" | "applied" | "cancelled";

export interface SalaryAdjustment {
  id: number;
  adjustmentNumber: string;
  employeeId: number;
  employeeName: string;
  employeeCode: string | null;
  department: string | null;
  kind: SalaryAdjustmentKind;
  kindLabel: string;
  category: string | null;
  title: string;
  amount: number;
  adjustmentDate: string;
  applyMonth: string;
  status: SalaryAdjustmentStatus;
  reason: string | null;
  notes: string | null;
  payrollId: number | null;
  createdByName: string | null;
  createdAt: string;
  updatedAt: string;
}

export type PayrollStatus = "draft" | "paid" | "cancelled";

export interface PayrollLine {
  id: number;
  lineType: string;
  referenceType: string | null;
  referenceId: number | null;
  title: string;
  amount: number;
  isManual: boolean;
}

export interface PayrollRecord {
  id: number;
  payrollNumber: string;
  employeeId: number;
  employeeName: string;
  employeeCode: string | null;
  department: string | null;
  period: string;
  baseSalary: number;
  allowances: number;
  bonuses: number;
  adjustmentBonuses: number;
  deductions: number;
  adjustmentDeductions: number;
  advanceDeduction: number;
  manualBonus: number;
  manualDeduction: number;
  attendanceDeduction: number;
  workDays: number;
  dailyRate: number;
  presentDays: number;
  absentDays: number;
  paidLeaveDays: number;
  unpaidLeaveDays: number;
  grossSalary: number;
  netSalary: number;
  totalDeductions: number;
  status: PayrollStatus;
  treasuryAccountId: number | null;
  treasuryName: string | null;
  notes: string | null;
  paidAt: string | null;
  createdAt: string;
  updatedAt: string;
  lines?: PayrollLine[];
}

export interface PayrollOverviewItem {
  employeeId: number;
  employeeCode: string | null;
  fullName: string;
  role: string;
  roleKey: RoleKey;
  department: string;
  avatarUrl: string | null;
  hireDate: string | null;
  baseSalary: number;
  allowances: number;
  bonuses: number;
  deductions: number;
  adjustmentCount: number;
  advancesOutstanding: number;
  advancesCount: number;
  advanceDeduction: number;
  attendanceDeduction: number;
  workDays: number;
  dailyRate: number;
  presentDays: number;
  absentDays: number;
  paidLeaveDays: number;
  unpaidLeaveDays: number;
  netSalary: number;
  totalDeductions: number;
  payrollId: number | null;
  payrollNumber: string | null;
  payrollStatus: PayrollStatus | null;
  treasuryName: string | null;
  paidAt: string | null;
}

/* ─── Attendance & leaves ─────────────────────────────────────────────────── */

export type AttendanceStatus =
  | "present"
  | "absent"
  | "late"
  | "leave"
  | "holiday"
  | "weekend"
  | "remote";

export type LeaveType = "paid" | "unpaid" | "sick";
export type LeaveStatus = "pending" | "approved" | "rejected" | "cancelled";

export interface HrSettings {
  monthlyWorkDays: number;
  weeklyHolidays: number[];
  absenceMultiplier: number;
  updatedAt?: string | null;
}

export interface AttendanceRecord {
  id: number;
  employeeId: number;
  employeeName: string | null;
  attendanceDate: string;
  status: AttendanceStatus;
  statusLabel: string;
  checkIn: string | null;
  checkOut: string | null;
  lateMinutes: number;
  leaveRequestId: number | null;
  notes: string | null;
}

export interface AttendanceEmployeeSummary {
  employeeId: number;
  fullName: string;
  employeeCode: string | null;
  department: string | null;
  role: string;
  roleKey: RoleKey;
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
  records: AttendanceRecord[];
}

export interface AttendanceRegisterResponse {
  month: string;
  settings: HrSettings;
  summary: {
    employeesCount: number;
    workDays: number;
    totalPresentDays: number;
    totalAbsentDays: number;
    totalPaidLeaveDays: number;
    totalUnpaidLeaveDays: number;
    totalLateDays: number;
    totalAttendanceDeduction: number;
  };
  items: AttendanceEmployeeSummary[];
}

export interface MyAttendanceResponse {
  month: string;
  settings: HrSettings;
  workDays: number;
  summary: AttendanceEmployeeSummary | null;
  records: AttendanceRecord[];
  leaves: LeaveRequest[];
}

export interface LeaveRequest {
  id: number;
  requestNumber: string;
  employeeId: number;
  employeeName: string;
  employeeCode: string | null;
  department: string | null;
  leaveType: LeaveType;
  leaveTypeLabel: string;
  startDate: string;
  endDate: string;
  daysCount: number;
  reason: string | null;
  status: LeaveStatus;
  decisionById: number | null;
  decisionByName: string | null;
  decisionAt: string | null;
  decisionNotes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface LeaveListResponse {
  summary: {
    count: number;
    pendingCount: number;
    approvedCount: number;
    rejectedCount: number;
    cancelledCount: number;
    totalDays: number;
  };
  items: LeaveRequest[];
}

export interface HealthResponse {
  status: string;
  service: string;
  database: {
    connected: boolean;
    database: string;
    serverTime: string;
  };
  cloudinary?: {
    configured: boolean;
    connected: boolean;
    cloudName: string | null;
  };
}

const TOKEN_KEY = "altayeb_token";
const EMPLOYEE_KEY = "altayeb_employee";

export function getStoredToken(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(TOKEN_KEY);
}

export function getStoredEmployee(): Employee | null {
  if (typeof window === "undefined") return null;
  const raw = localStorage.getItem(EMPLOYEE_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as Employee;
  } catch {
    return null;
  }
}

export function setStoredAuth(token: string, employee: Employee): void {
  localStorage.setItem(TOKEN_KEY, token);
  localStorage.setItem(EMPLOYEE_KEY, JSON.stringify(employee));
  window.dispatchEvent(new Event("altayeb-auth-change"));
}

export function clearStoredAuth(): void {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(EMPLOYEE_KEY);
  window.dispatchEvent(new Event("altayeb-auth-change"));
}

export function getMediaViewUrl(url: string): string {
  return `${API_URL}/api/media/view?url=${encodeURIComponent(url)}`;
}

export type NotificationCategory =
  | "sales"
  | "invoices"
  | "delivery"
  | "customers"
  | "inventory"
  | "hr"
  | "feedback"
  | "system";

export type NotificationPriority = "low" | "normal" | "high" | "urgent";

export interface NotificationItem {
  id: number;
  recipientId: number;
  actorId: number | null;
  actorName: string | null;
  type: string;
  category: NotificationCategory;
  priority: NotificationPriority;
  title: string;
  message: string;
  actionUrl: string | null;
  entityType: string | null;
  entityId: number | null;
  metadata: Record<string, unknown>;
  isRead: boolean;
  readAt: string | null;
  isArchived: boolean;
  isPinned: boolean;
  createdAt: string;
}

export interface NotificationPreferences {
  employeeId: number;
  enableSales: boolean;
  enableInvoices: boolean;
  enableDelivery: boolean;
  enableCustomers: boolean;
  enableInventory: boolean;
  enableHr: boolean;
  enableFeedback: boolean;
  enableSystem: boolean;
  soundEnabled: boolean;
  onlyHighPriority: boolean;
}


// ─── Exchange Rate ────────────────────────────────────────────────────────────

export interface ExchangeRateRecord {
  id: number;
  asset: string;
  rate: number;
  adjustedRate: number;
  marginPct: number;
  source: string;
  asOfDate: string;
  fetchedAt: string;
}

export interface CurrentRateResponse {
  record: ExchangeRateRecord;
  formula: string;
  example: { egp: number; usd: number };
  freshness: "fresh" | "stale" | "fallback";
  staleHours?: number;
}

export async function fetchExchangeRate(): Promise<CurrentRateResponse> {
  const token = getStoredToken();
  const res = await fetch(`${API_URL}/api/exchange-rate/current`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error("فشل جلب سعر الصرف");
  return res.json() as Promise<CurrentRateResponse>;
}

export async function refreshExchangeRate(): Promise<CurrentRateResponse> {
  const token = getStoredToken();
  const res = await fetch(`${API_URL}/api/exchange-rate/refresh`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error("فشل تحديث سعر الصرف");
  return res.json() as Promise<CurrentRateResponse>;
}

export interface ExchangeRateSettings {
  marginPct: number;
  manualRate: number | null;
  updatedAt: string;
}

export async function fetchExchangeRateSettings(): Promise<ExchangeRateSettings> {
  const token = getStoredToken();
  const res = await fetch(`${API_URL}/api/exchange-rate/settings`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error("فشل جلب إعدادات سعر الصرف");
  return res.json() as Promise<ExchangeRateSettings>;
}

export async function updateExchangeRateSettings(payload: {
  marginPct?: number;
  manualRate?: number | null;
}): Promise<{ settings: ExchangeRateSettings; currentRate: CurrentRateResponse }> {
  const token = getStoredToken();
  const res = await fetch(`${API_URL}/api/exchange-rate/settings`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error("فشل حفظ إعدادات سعر الصرف");
  return res.json() as Promise<{ settings: ExchangeRateSettings; currentRate: CurrentRateResponse }>;
}

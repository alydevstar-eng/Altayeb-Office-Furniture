"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertBanner } from "@/components/AlertBanner";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import { PrintHeader } from "@/components/PrintHeader";
import {
  API_URL,
  clearStoredAuth,
  type PayrollRecord,
  type SalaryAdjustment,
  getStoredToken,
} from "@/lib/api";
import { useRouter } from "next/navigation";
import { exportToExcelCsv } from "@/lib/export";

interface StatementEmployee {
  id: number;
  employeeCode: string | null;
  fullName: string;
  role: string;
  roleKey: string;
  department: string;
  phone: string | null;
  email: string | null;
  avatarUrl: string | null;
  hireDate: string | null;
  salaryNotes: string | null;
}

interface StatementAdvance {
  id: number;
  advanceNumber: string;
  amount: number;
  paidAmount: number;
  remainingAmount: number;
  status: string;
  advanceDate: string;
  dueDate: string | null;
  reason: string | null;
  treasuryName: string | null;
}

interface StatementSummary {
  baseSalary: number;
  allowances: number;
  bonuses: number;
  deductions: number;
  attendanceDeduction: number;
  workDays: number;
  dailyRate: number;
  presentDays: number;
  absentDays: number;
  paidLeaveDays: number;
  unpaidLeaveDays: number;
  advancesOutstanding: number;
  totalPaidLifetime: number;
  payrollsCount: number;
  currentNet: number;
}

interface StatementData {
  employee: StatementEmployee;
  period: string;
  summary: StatementSummary;
  adjustments: SalaryAdjustment[];
  periodAdjustments: SalaryAdjustment[];
  advances: StatementAdvance[];
  payrolls: PayrollRecord[];
  currentPayroll: PayrollRecord | null;
  latestPaid: PayrollRecord | null;
}

const ADJUSTMENT_STATUS: Record<string, { label: string; cls: string }> = {
  pending: {
    label: "معلق",
    cls: "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300",
  },
  applied: {
    label: "تم تطبيقه",
    cls: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300",
  },
  cancelled: {
    label: "ملغي",
    cls: "bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-300",
  },
};

const PAYROLL_STATUS: Record<string, { label: string; cls: string }> = {
  draft: {
    label: "مسودة",
    cls: "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300",
  },
  paid: {
    label: "مدفوع",
    cls: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300",
  },
  cancelled: {
    label: "ملغي",
    cls: "bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-300",
  },
};

const ADVANCE_STATUS: Record<string, string> = {
  approved: "نشطة",
  partially_paid: "سداد جزئي",
  paid: "مكتملة",
};

function money(value: number | null | undefined) {
  return Number(value || 0).toLocaleString("en-US", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });
}

function formatPeriod(period: string) {
  const [year, month] = period.split("-");
  const months = [
    "يناير",
    "فبراير",
    "مارس",
    "أبريل",
    "مايو",
    "يونيو",
    "يوليو",
    "أغسطس",
    "سبتمبر",
    "أكتوبر",
    "نوفمبر",
    "ديسمبر",
  ];
  const idx = Number(month) - 1;
  return months[idx] ? `${months[idx]} ${year}` : period;
}

export function PayrollStatement({
  mode,
  employeeId,
}: {
  mode: "self" | "employee";
  employeeId?: number;
}) {
  const router = useRouter();
  const [data, setData] = useState<StatementData | null>(null);
  const [period, setPeriod] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    async (targetPeriod?: string) => {
      const token = getStoredToken();
      if (!token) {
        router.replace("/login");
        return;
      }
      setLoading(true);
      setError(null);
      try {
        const url =
          mode === "self"
            ? `${API_URL}/api/payroll/me/statement`
            : `${API_URL}/api/payroll/employees/${employeeId}/statement`;
        const qs = targetPeriod ? `?period=${targetPeriod}` : "";
        const res = await fetch(`${url}${qs}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.status === 401) {
          clearStoredAuth();
          router.replace("/login");
          return;
        }
        if (res.status === 403) {
          throw new Error("ليس لديك صلاحية عرض كشف هذا الموظف");
        }
        if (!res.ok) {
          const d = await res.json().catch(() => ({}));
          throw new Error(d.message || "تعذر تحميل كشف الحساب");
        }
        const result: StatementData = await res.json();
        setData(result);
        setPeriod(result.period);
      } catch (err) {
        setError(err instanceof Error ? err.message : "خطأ غير متوقع");
      } finally {
        setLoading(false);
      }
    },
    [employeeId, mode, router],
  );

  useEffect(() => {
    void load();
  }, [load]);

  const periods = useMemo(() => {
    if (!data) return [];
    const set = new Set<string>();
    set.add(data.period);
    data.payrolls.forEach((p) => set.add(p.period));
    data.adjustments.forEach((a) => set.add(a.applyMonth));
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [data]);

  if (loading && !data) {
    return (
      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
        <LoadingSkeleton rows={6} />
      </main>
    );
  }

  if (error && !data) {
    return (
      <main className="max-w-3xl mx-auto px-4 sm:px-6 py-16 space-y-4">
        <AlertBanner type="error" message={error} />
        <Link
          href="/workspace"
          className="inline-block text-sm font-semibold text-amber-600 dark:text-amber-400 hover:underline"
        >
          ← العودة لمساحة العمل
        </Link>
      </main>
    );
  }

  if (!data) return null;

  const emp = data.employee;
  const summary = data.summary;
  const current = data.currentPayroll;

  return (
    <main className="statement-print max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <PrintHeader
        title={`كشف حساب مرتب: ${emp.fullName}`}
        subtitle={`${emp.role} • ${emp.department} • فترة ${formatPeriod(data.period)}`}
      />

      <AlertBanner type="error" message={error} onDismiss={() => setError(null)} />

      <section className="no-print relative overflow-hidden rounded-3xl bg-gradient-to-br from-slate-900 via-emerald-950 to-slate-900 text-white p-6 sm:p-8 shadow-lg border border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-2">
          <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
            <span>💰</span>
            <span>كشف الراتب والجزاءات والسلف</span>
          </span>
          <h1 className="text-2xl sm:text-3xl font-black">كشف حساب الموظف المالي</h1>
          <p className="text-xs sm:text-sm text-slate-300 max-w-2xl">
            بيان تفصيلي بالراتب الأساسي والبدلات والجزاءات والخصومات والسلفيات المخصومة من الشهر.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={period}
            onChange={(e) => {
              setPeriod(e.target.value);
              void load(e.target.value);
            }}
            className="rounded-xl bg-white/10 border border-white/20 text-white px-3 py-2.5 text-xs font-bold"
          >
            {periods.map((p) => (
              <option key={p} value={p} className="text-slate-900">
                {formatPeriod(p)}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => window.print()}
            className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold"
          >
            🖨️ طباعة الكشف
          </button>
          <button
            type="button"
            onClick={() =>
              exportToExcelCsv(
                `payroll-statement-${emp.employeeCode || emp.id}-${data.period}`,
                [
                  "الفترة",
                  "الراتب الأساسي",
                  "البدلات",
                  "المكافآت",
                  "الخصومات",
                  "خصم السلف",
                  "الصافي",
                  "الحالة",
                ],
                data.payrolls.map((p) => [
                  p.period,
                  p.baseSalary,
                  p.allowances,
                  p.bonuses,
                  p.deductions,
                  p.advanceDeduction,
                  p.netSalary,
                  PAYROLL_STATUS[p.status]?.label || p.status,
                ]),
              )
            }
            className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold border border-white/15"
          >
            📥 تصدير Excel
          </button>
        </div>
      </section>

      <section className="statement-card statement-identity bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm p-6 flex flex-col sm:flex-row sm:items-center gap-4">
        {emp.avatarUrl ? (
          <img
            src={emp.avatarUrl}
            alt={emp.fullName}
            className="h-16 w-16 rounded-2xl object-cover border border-slate-200 dark:border-slate-700 shrink-0"
          />
        ) : (
          <div className="h-16 w-16 rounded-2xl bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 font-black text-2xl flex items-center justify-center shrink-0">
            {emp.fullName.charAt(0)}
          </div>
        )}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-xl font-bold text-slate-900 dark:text-white">
              {emp.fullName}
            </h2>
            {emp.employeeCode && (
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-mono font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200">
                {emp.employeeCode}
              </span>
            )}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {emp.role} • {emp.department}
            {emp.hireDate ? ` • تاريخ التعيين: ${emp.hireDate}` : ""}
          </div>
          {emp.salaryNotes && (
            <div className="text-[11px] text-slate-400 mt-1">
              ملاحظات الراتب: {emp.salaryNotes}
            </div>
          )}
        </div>
        <div className="text-left shrink-0">
          <div className="text-[11px] text-slate-400">صافي الشهر الحالي</div>
          <div className="text-2xl font-black text-emerald-600 dark:text-emerald-400">
            {money(current ? current.netSalary : summary.currentNet)} ج.م
          </div>
          {current && (
            <div className="text-[11px] mt-1">
              <span
                className={`px-2 py-0.5 rounded-full font-bold ${
                  PAYROLL_STATUS[current.status]?.cls || ""
                }`}
              >
                {PAYROLL_STATUS[current.status]?.label || current.status}
              </span>
            </div>
          )}
        </div>
      </section>

      <section className="statement-card statement-summary grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7 gap-3">
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
          <div className="text-[11px] text-slate-500">الراتب الأساسي</div>
          <div className="text-lg font-black mt-1">{money(summary.baseSalary)}</div>
        </div>
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
          <div className="text-[11px] text-slate-500">البدلات</div>
          <div className="text-lg font-black mt-1 text-sky-600 dark:text-sky-400">
            {money(summary.allowances)}
          </div>
        </div>
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
          <div className="text-[11px] text-slate-500">مكافآت الشهر</div>
          <div className="text-lg font-black mt-1 text-emerald-600 dark:text-emerald-400">
            {money(summary.bonuses)}
          </div>
        </div>
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
          <div className="text-[11px] text-slate-500">خصومات وجزاءات الشهر</div>
          <div className="text-lg font-black mt-1 text-rose-600 dark:text-rose-400">
            {money(summary.deductions)}
          </div>
        </div>
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
          <div className="text-[11px] text-slate-500">خصم الغياب والإجازات</div>
          <div className="text-lg font-black mt-1 text-rose-600 dark:text-rose-400">
            {money(summary.attendanceDeduction)}
          </div>
          <div className="text-[10px] text-slate-400 mt-1">
            {summary.absentDays + summary.unpaidLeaveDays} يوم من {summary.workDays}
          </div>
        </div>
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
          <div className="text-[11px] text-slate-500">متبقي السلف</div>
          <div className="text-lg font-black mt-1 text-amber-600 dark:text-amber-400">
            {money(summary.advancesOutstanding)}
          </div>
        </div>
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
          <div className="text-[11px] text-slate-500">إجمالي المصروف تاريخيًا</div>
          <div className="text-lg font-black mt-1 text-indigo-600 dark:text-indigo-400">
            {money(summary.totalPaidLifetime)}
          </div>
        </div>
      </section>

      <section className="statement-card bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-black text-slate-900 dark:text-white">
            🧾 بيان مرتب {formatPeriod(data.period)}
          </h3>
          {current?.treasuryName && (
            <span className="text-[11px] px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-bold">
              🏦 {current.treasuryName}
            </span>
          )}
        </div>

        {!current ? (
          <div className="p-5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 text-xs text-amber-800 dark:text-amber-200 font-semibold">
            لم يتم إنشاء مسير راتب لهذا الشهر بعد. هذه القيم تقديرية بناءً على الراتب
            والجزاءات المسجلة.
          </div>
        ) : null}

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-sm">
          <div className="space-y-2">
            <Row label="الراتب الأساسي" value={current?.baseSalary ?? summary.baseSalary} />
            <Row label="البدلات" value={current?.allowances ?? summary.allowances} />
            <Row
              label="المكافآت والجزاءات الإيجابية"
              value={current ? current.bonuses : summary.bonuses}
              tone="emerald"
            />
            <div className="border-t border-dashed border-slate-200 dark:border-slate-700 pt-2">
              <Row
                label="الإجمالي قبل الخصومات"
                value={
                  current
                    ? current.grossSalary
                    : summary.baseSalary + summary.allowances + summary.bonuses
                }
                strong
              />
            </div>
          </div>
          <div className="space-y-2">
            <Row
              label="الجزاءات والخصومات"
              value={current ? current.deductions : summary.deductions}
              tone="rose"
            />
            <Row
              label="خصم الغياب والإجازات بدون أجر"
              value={
                current ? current.attendanceDeduction : summary.attendanceDeduction
              }
              tone="rose"
            />
            <Row
              label="خصم السلف من الشهر"
              value={current ? current.advanceDeduction : 0}
              tone="rose"
            />
            <div className="border-t border-dashed border-slate-200 dark:border-slate-700 pt-2">
              <Row
                label="إجمالي الخصومات"
                value={
                  current
                    ? current.deductions +
                      current.attendanceDeduction +
                      current.advanceDeduction
                    : summary.deductions + summary.attendanceDeduction
                }
                tone="rose"
                strong
              />
            </div>
            <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 flex items-center justify-between">
              <span className="font-bold text-emerald-800 dark:text-emerald-300">
                الصافي المستحق
              </span>
              <span className="text-lg font-black text-emerald-700 dark:text-emerald-300">
                {money(current ? current.netSalary : summary.currentNet)} ج.م
              </span>
            </div>
          </div>
        </div>

        {current?.lines && current.lines.length > 0 && (
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800">
            <div className="text-xs font-bold text-slate-600 dark:text-slate-300 mb-2">
              بنود الجزاءات والبدلات المطبقة
            </div>
            <div className="flex flex-wrap gap-2">
              {current.lines.map((line) => (
                <span
                  key={line.id}
                  className={`text-[11px] px-2.5 py-1 rounded-lg font-semibold ${
                    line.lineType === "bonus" || line.lineType === "allowance"
                      ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                      : "bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300"
                  }`}
                >
                  {line.title}: {money(line.amount)}
                </span>
              ))}
            </div>
          </div>
        )}
      </section>

      <section className="statement-card bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm p-6 space-y-3">
        <h3 className="text-base font-black text-slate-900 dark:text-white">
          📅 سجل مسيرات الرواتب ({data.payrolls.length})
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-right">
            <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
              <tr>
                <th className="p-3">الفترة</th>
                <th className="p-3">الأساسي</th>
                <th className="p-3">البدلات</th>
                <th className="p-3">المكافآت</th>
                <th className="p-3">الخصومات</th>
                <th className="p-3">خصم الغياب</th>
                <th className="p-3">خصم السلف</th>
                <th className="p-3">الصافي</th>
                <th className="p-3">الحالة</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {data.payrolls.length === 0 ? (
                <tr>
                  <td colSpan={9} className="p-6 text-center text-slate-400">
                    لا توجد مسيرات رواتب مسجلة
                  </td>
                </tr>
              ) : (
                data.payrolls.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/30">
                    <td className="p-3 font-bold">{formatPeriod(p.period)}</td>
                    <td className="p-3">{money(p.baseSalary)}</td>
                    <td className="p-3">{money(p.allowances)}</td>
                    <td className="p-3 text-emerald-600">{money(p.bonuses)}</td>
                    <td className="p-3 text-rose-600">{money(p.deductions)}</td>
                    <td className="p-3 text-rose-600">
                      {money(p.attendanceDeduction)}
                    </td>
                    <td className="p-3 text-amber-600">{money(p.advanceDeduction)}</td>
                    <td className="p-3 font-black">{money(p.netSalary)}</td>
                    <td className="p-3">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          PAYROLL_STATUS[p.status]?.cls || ""
                        }`}
                      >
                        {PAYROLL_STATUS[p.status]?.label || p.status}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      <div className="statement-lower grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className="statement-card bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm p-6 space-y-3">
          <h3 className="text-base font-black text-slate-900 dark:text-white">
            ⚖️ الجزاءات والخصومات والمكافآت ({data.adjustments.length})
          </h3>
          {data.adjustments.length === 0 ? (
            <p className="text-xs text-slate-400">لا توجد جزاءات أو خصومات مسجلة</p>
          ) : (
            <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
              {data.adjustments.map((a) => (
                <div
                  key={a.id}
                  className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs flex items-start justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="font-bold text-slate-800 dark:text-slate-200">
                      {a.title}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      {a.kindLabel} • {a.adjustmentDate} • {formatPeriod(a.applyMonth)}
                      {a.reason ? ` • ${a.reason}` : ""}
                    </div>
                  </div>
                  <div className="text-left shrink-0">
                    <div
                      className={`font-black ${
                        a.kind === "bonus" ? "text-emerald-600" : "text-rose-600"
                      }`}
                    >
                      {a.kind === "bonus" ? "+" : "-"}
                      {money(a.amount)}
                    </div>
                    <span
                      className={`inline-block mt-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        ADJUSTMENT_STATUS[a.status]?.cls || ""
                      }`}
                    >
                      {ADJUSTMENT_STATUS[a.status]?.label || a.status}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="statement-card bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm p-6 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-black text-slate-900 dark:text-white">
              💸 السلفيات ({data.advances.length})
            </h3>
            {summary.advancesOutstanding > 0 && (
              <span className="text-[11px] font-bold text-amber-600">
                متبقي: {money(summary.advancesOutstanding)} ج.م
              </span>
            )}
          </div>
          {data.advances.length === 0 ? (
            <p className="text-xs text-slate-400">لا توجد سلفيات مسجلة</p>
          ) : (
            <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
              {data.advances.map((a) => (
                <div
                  key={a.id}
                  className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-bold text-amber-600">
                      {a.advanceNumber}
                    </span>
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-200 dark:bg-slate-800 font-bold">
                      {ADVANCE_STATUS[a.status] || a.status}
                    </span>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500">
                    <span>{a.advanceDate}</span>
                    {a.dueDate && <span>استحقاق: {a.dueDate}</span>}
                    <span>المبلغ: {money(a.amount)}</span>
                    <span>المسدد: {money(a.paidAmount)}</span>
                    <span className="text-rose-600 font-bold">
                      المتبقي: {money(a.remainingAmount)}
                    </span>
                  </div>
                  {a.reason && (
                    <div className="text-[11px] text-slate-400 mt-1">{a.reason}</div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}

function Row({
  label,
  value,
  tone,
  strong,
}: {
  label: string;
  value: number;
  tone?: "emerald" | "rose";
  strong?: boolean;
}) {
  const toneCls =
    tone === "emerald"
      ? "text-emerald-600 dark:text-emerald-400"
      : tone === "rose"
        ? "text-rose-600 dark:text-rose-400"
        : "text-slate-900 dark:text-white";
  return (
    <div className={`flex items-center justify-between ${strong ? "font-bold" : ""}`}>
      <span className="text-slate-500 dark:text-slate-400 text-xs">{label}</span>
      <span className={`font-black ${toneCls}`}>{money(value)} ج.م</span>
    </div>
  );
}

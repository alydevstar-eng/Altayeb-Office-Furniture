"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertBanner } from "@/components/AlertBanner";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import { PrintHeader } from "@/components/PrintHeader";
import {
  API_URL,
  clearStoredAuth,
  type Employee,
  type PayrollOverviewItem,
  getStoredEmployee,
  getStoredToken,
} from "@/lib/api";
import { exportToExcelCsv } from "@/lib/export";

interface OverviewSummary {
  employeesCount: number;
  totalBase: number;
  totalAllowances: number;
  totalBonuses: number;
  totalDeductions: number;
  totalAttendanceDeduction: number;
  totalAdvancesOutstanding: number;
  totalNet: number;
  totalPaid: number;
  paidCount: number;
  draftCount: number;
  pendingCount: number;
}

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

export default function PayrollCenterPage() {
  const router = useRouter();
  const [me, setMe] = useState<Employee | null>(null);
  const [period, setPeriod] = useState("");
  const [periods, setPeriods] = useState<string[]>([]);
  const [summary, setSummary] = useState<OverviewSummary | null>(null);
  const [items, setItems] = useState<PayrollOverviewItem[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (targetPeriod?: string) => {
    const token = getStoredToken();
    const user = getStoredEmployee();
    if (!token || !user) {
      router.replace("/login");
      return;
    }
    if (user.roleKey !== "gm" && user.roleKey !== "hr") {
      router.replace("/hr/payroll/me");
      return;
    }
    setMe(user);
    setLoading(true);
    setError(null);
    try {
      const qs = targetPeriod ? `?period=${targetPeriod}` : "";
      const res = await fetch(`${API_URL}/api/payroll/overview${qs}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) {
        clearStoredAuth();
        router.replace("/login");
        return;
      }
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.message || "تعذر تحميل المركز المالي");
      setSummary(d.summary || null);
      setItems(Array.isArray(d.items) ? d.items : []);
      setPeriods(Array.isArray(d.periods) ? d.periods : []);
      if (d.period) setPeriod(d.period);
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطأ غير متوقع");
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (i) =>
        i.fullName.toLowerCase().includes(q) ||
        (i.employeeCode || "").toLowerCase().includes(q) ||
        i.department.toLowerCase().includes(q),
    );
  }, [items, search]);

  const visibleSummary = useMemo(() => {
    if (!search.trim()) return summary;
    const withSalary = filtered.filter(
      (i) => i.baseSalary > 0 || i.allowances > 0,
    );
    return {
      employeesCount: withSalary.length,
      totalBase: withSalary.reduce((s, i) => s + i.baseSalary, 0),
      totalAllowances: withSalary.reduce((s, i) => s + i.allowances, 0),
      totalBonuses: withSalary.reduce((s, i) => s + i.bonuses, 0),
      totalDeductions: withSalary.reduce((s, i) => s + i.totalDeductions, 0),
      totalAttendanceDeduction: withSalary.reduce(
        (s, i) => s + i.attendanceDeduction,
        0,
      ),
      totalAdvancesOutstanding: withSalary.reduce(
        (s, i) => s + i.advancesOutstanding,
        0,
      ),
      totalNet: withSalary.reduce((s, i) => s + i.netSalary, 0),
      totalPaid: withSalary
        .filter((i) => i.payrollStatus === "paid")
        .reduce((s, i) => s + i.netSalary, 0),
      paidCount: withSalary.filter((i) => i.payrollStatus === "paid").length,
      draftCount: withSalary.filter((i) => i.payrollStatus === "draft").length,
      pendingCount: withSalary.filter((i) => !i.payrollStatus).length,
    };
  }, [filtered, search, summary]);

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <PrintHeader
        title="المركز المالي للموظفين — المرتبات والجزاءات"
        subtitle={period ? `فترة ${formatPeriod(period)}` : undefined}
      />

      <section className="no-print relative overflow-hidden rounded-3xl bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 text-white p-6 sm:p-8 shadow-lg border border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-2">
          <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-bold bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
            <span>💰</span>
            <span>المركز المالي للموظفين</span>
          </span>
          <h1 className="text-2xl sm:text-3xl font-black">
            المرتبات والجزاءات والخصومات
          </h1>
          <p className="text-xs sm:text-sm text-slate-300 max-w-2xl">
            نظرة شاملة على رواتب الموظفين، الجزاءات والخصومات، السلفيات المتبقية،
            وصافي المستحقات لكل موظف في الشهر.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={period}
            onChange={(e) => void load(e.target.value)}
            className="rounded-xl bg-white/10 border border-white/20 text-white px-3 py-2.5 text-xs font-bold"
          >
            {periods.map((p) => (
              <option key={p} value={p} className="text-slate-900">
                {formatPeriod(p)}
              </option>
            ))}
          </select>
          <Link
            href="/hr/payroll/adjustments"
            className="px-4 py-2.5 rounded-xl bg-rose-500 hover:bg-rose-400 text-white text-xs font-black"
          >
            ⚖️ الجزاءات والخصومات
          </Link>
          <Link
            href="/hr/payroll/payrolls"
            className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black"
          >
            🧾 مسير الرواتب
          </Link>
          <button
            type="button"
            onClick={() => window.print()}
            className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold"
          >
            🖨️ طباعة البيان
          </button>
        </div>
      </section>

      <AlertBanner type="error" message={error} onDismiss={() => setError(null)} />

      {loading && !summary ? (
        <LoadingSkeleton rows={6} />
      ) : (
        <>
          <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
              <div className="text-[11px] text-slate-500">موظفون لهم راتب</div>
              <div className="text-xl font-black mt-1">{visibleSummary?.employeesCount ?? 0}</div>
            </div>
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
              <div className="text-[11px] text-slate-500">إجمالي الأساسي + البدلات</div>
              <div className="text-xl font-black mt-1 text-sky-600 dark:text-sky-400">
                {money((visibleSummary?.totalBase ?? 0) + (visibleSummary?.totalAllowances ?? 0))}
              </div>
            </div>
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
              <div className="text-[11px] text-slate-500">إجمالي المكافآت</div>
              <div className="text-xl font-black mt-1 text-emerald-600 dark:text-emerald-400">
                {money(visibleSummary?.totalBonuses)}
              </div>
            </div>
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
              <div className="text-[11px] text-slate-500">إجمالي الخصومات والجزاءات</div>
              <div className="text-xl font-black mt-1 text-rose-600 dark:text-rose-400">
                {money(visibleSummary?.totalDeductions)}
              </div>
            </div>
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
              <div className="text-[11px] text-slate-500">خصم الغياب والإجازات</div>
              <div className="text-xl font-black mt-1 text-rose-600 dark:text-rose-400">
                {money(visibleSummary?.totalAttendanceDeduction)}
              </div>
            </div>
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
              <div className="text-[11px] text-slate-500">متبقي السلفيات</div>
              <div className="text-xl font-black mt-1 text-amber-600 dark:text-amber-400">
                {money(visibleSummary?.totalAdvancesOutstanding)}
              </div>
            </div>
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
              <div className="text-[11px] text-slate-500">صافي المستحقات</div>
              <div className="text-xl font-black mt-1 text-indigo-600 dark:text-indigo-400">
                {money(visibleSummary?.totalNet)}
              </div>
            </div>
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
              <div className="text-[11px] text-slate-500">تم صرفه فعليًا</div>
              <div className="text-xl font-black mt-1 text-emerald-600 dark:text-emerald-400">
                {money(visibleSummary?.totalPaid)}
              </div>
            </div>
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
              <div className="text-[11px] text-slate-500">حالة المسير</div>
              <div className="text-[11px] mt-2 flex flex-wrap gap-1.5">
                <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 font-bold">
                  مسودة: {visibleSummary?.draftCount ?? 0}
                </span>
                <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 font-bold">
                  مدفوع: {visibleSummary?.paidCount ?? 0}
                </span>
                <span className="px-2 py-0.5 rounded-full bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300 font-bold">
                  لم يُنشأ: {visibleSummary?.pendingCount ?? 0}
                </span>
              </div>
            </div>
          </section>

          <div className="no-print flex flex-wrap items-center justify-between gap-3">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="بحث باسم الموظف أو الكود أو القسم..."
              className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs w-72"
            />
            <button
              type="button"
              onClick={() =>
                exportToExcelCsv(
                  `payroll-overview-${period}`,
                  [
                    "الكود",
                    "الموظف",
                    "القسم",
                    "الأساسي",
                    "البدلات",
                    "المكافآت",
                    "الخصومات",
                    "خصم الغياب",
                    "خصم السلف",
                    "الصافي",
                    "السلف المتبقية",
                    "حالة المسير",
                  ],
                  filtered.map((i) => [
                    i.employeeCode || "",
                    i.fullName,
                    i.department,
                    i.baseSalary,
                    i.allowances,
                    i.bonuses,
                    i.totalDeductions,
                    i.attendanceDeduction,
                    i.advanceDeduction,
                    i.netSalary,
                    i.advancesOutstanding,
                    i.payrollStatus
                      ? PAYROLL_STATUS[i.payrollStatus]?.label || i.payrollStatus
                      : "لم يُنشأ",
                  ]),
                )
              }
              className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-slate-800 text-white text-xs font-bold"
            >
              📥 تصدير Excel
            </button>
          </div>

          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-x-auto shadow-sm">
            <table className="w-full text-xs text-right">
              <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
                <tr>
                  <th className="p-3">الموظف</th>
                  <th className="p-3">الأساسي</th>
                  <th className="p-3">البدلات</th>
                  <th className="p-3">المكافآت</th>
                  <th className="p-3">الجزاءات/الخصومات</th>
                  <th className="p-3">خصم الغياب</th>
                  <th className="p-3">السلف المتبقية</th>
                  <th className="p-3">خصم السلف</th>
                  <th className="p-3">الصافي</th>
                  <th className="p-3">المسير</th>
                  <th className="no-print p-3">كشف</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={11} className="p-8 text-center text-slate-400">
                      لا يوجد موظفون مطابقون
                    </td>
                  </tr>
                ) : (
                  filtered.map((i) => (
                    <tr
                      key={i.employeeId}
                      className="hover:bg-slate-50 dark:hover:bg-slate-800/30"
                    >
                      <td className="p-3">
                        <Link
                          href={`/hr/payroll/employees/${i.employeeId}`}
                          className="font-bold hover:text-indigo-500"
                        >
                          {i.fullName}
                        </Link>
                        <div className="text-[11px] text-slate-400">
                          {i.employeeCode || "—"} • {i.department}
                        </div>
                      </td>
                      <td className="p-3 font-bold">{money(i.baseSalary)}</td>
                      <td className="p-3">{money(i.allowances)}</td>
                      <td className="p-3 text-emerald-600">{money(i.bonuses)}</td>
                      <td className="p-3 text-rose-600">{money(i.deductions)}</td>
                      <td className="p-3 text-rose-600">
                        {money(i.attendanceDeduction)}
                        {i.absentDays + i.unpaidLeaveDays > 0 && (
                          <div className="text-[10px] text-slate-400">
                            {i.absentDays + i.unpaidLeaveDays} يوم
                          </div>
                        )}
                      </td>
                      <td className="p-3 text-amber-600">
                        {money(i.advancesOutstanding)}
                        {i.advancesCount > 0 && (
                          <div className="text-[10px] text-slate-400">
                            {i.advancesCount} سلفة
                          </div>
                        )}
                      </td>
                      <td className="p-3 font-bold text-rose-600">
                        {money(i.advanceDeduction)}
                      </td>
                      <td className="p-3 font-black text-indigo-600 dark:text-indigo-400">
                        {money(i.netSalary)}
                      </td>
                      <td className="p-3">
                        {i.payrollStatus ? (
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              PAYROLL_STATUS[i.payrollStatus]?.cls || ""
                            }`}
                          >
                            {PAYROLL_STATUS[i.payrollStatus]?.label || i.payrollStatus}
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                            لم يُنشأ
                          </span>
                        )}
                      </td>
                      <td className="no-print p-3">
                        <Link
                          href={`/hr/payroll/employees/${i.employeeId}`}
                          className="px-2.5 py-1 rounded-lg bg-slate-900 dark:bg-slate-800 text-white font-bold"
                        >
                          عرض
                        </Link>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {me?.roleKey && (
            <p className="text-[11px] text-slate-400">
              يمكنك إنشاء مسير رواتب الشهر من صفحة «مسير الرواتب» ثم صرفه من الخزنة،
              وسيتم خصم السلف تلقائيًا ضمن المسير.
            </p>
          )}
        </>
      )}
    </main>
  );
}

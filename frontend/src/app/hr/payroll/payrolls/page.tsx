"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { AlertBanner } from "@/components/AlertBanner";
import { ConfirmDeleteModal } from "@/components/ConfirmDeleteModal";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import { PrintHeader } from "@/components/PrintHeader";
import {
  API_URL,
  clearStoredAuth,
  type PayrollRecord,
  getStoredEmployee,
  getStoredToken,
} from "@/lib/api";
import { exportToExcelCsv } from "@/lib/export";

interface PayrollSummary {
  count: number;
  grossTotal: number;
  netTotal: number;
  paidTotal: number;
  draftCount: number;
  paidCount: number;
}

interface TreasuryAccount {
  id: number;
  name: string;
  currency: string;
  balance: number;
}

const STATUS_LABELS: Record<string, { label: string; cls: string }> = {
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

const LINE_LABELS: Record<string, string> = {
  bonus: "مكافأة",
  deduction: "خصم",
  penalty: "جزاء",
  advance: "خصم سلف",
  allowance: "بدل",
  absence: "خصم غياب",
};

function money(value: number | null | undefined) {
  return Number(value || 0).toLocaleString("en-US", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });
}

function currentMonth() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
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

export default function PayrollRunsPage() {
  const router = useRouter();
  const [items, setItems] = useState<PayrollRecord[]>([]);
  const [summary, setSummary] = useState<PayrollSummary>({
    count: 0,
    grossTotal: 0,
    netTotal: 0,
    paidTotal: 0,
    draftCount: 0,
    paidCount: 0,
  });
  const [accounts, setAccounts] = useState<TreasuryAccount[]>([]);
  const [period, setPeriod] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [showGenerate, setShowGenerate] = useState(false);
  const [generatePeriod, setGeneratePeriod] = useState("");
  const [generating, setGenerating] = useState(false);

  const [detail, setDetail] = useState<PayrollRecord | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const [editTarget, setEditTarget] = useState<PayrollRecord | null>(null);
  const [editAdvance, setEditAdvance] = useState("");
  const [editBonus, setEditBonus] = useState("");
  const [editDeduction, setEditDeduction] = useState("");
  const [editNotes, setEditNotes] = useState("");
  const [editSaving, setEditSaving] = useState(false);

  const [payTarget, setPayTarget] = useState<PayrollRecord | null>(null);
  const [payAccountId, setPayAccountId] = useState("");
  const [payDate, setPayDate] = useState("");
  const [paying, setPaying] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<PayrollRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    if (!period) return;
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
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams();
      if (period) qs.set("period", period);
      if (statusFilter) qs.set("status", statusFilter);
      if (search.trim()) qs.set("q", search.trim());

      const [payRes, accRes] = await Promise.all([
        fetch(`${API_URL}/api/payroll/payrolls?${qs.toString()}`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
        fetch(`${API_URL}/api/treasury/accounts`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
      ]);
      if (payRes.status === 401) {
        clearStoredAuth();
        router.replace("/login");
        return;
      }
      const d = await payRes.json().catch(() => ({}));
      if (!payRes.ok) throw new Error(d.message || "تعذر تحميل مسيرات الرواتب");
      setItems(Array.isArray(d.items) ? d.items : []);
      setSummary(
        d.summary || {
          count: 0,
          grossTotal: 0,
          netTotal: 0,
          paidTotal: 0,
          draftCount: 0,
          paidCount: 0,
        },
      );
      if (accRes.ok) {
        const list: TreasuryAccount[] = await accRes.json();
        setAccounts(list);
        setPayAccountId((prev) => prev || (list[0] ? String(list[0].id) : ""));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطأ غير متوقع");
    } finally {
      setLoading(false);
    }
  }, [router, period, statusFilter, search]);

  useEffect(() => {
    setPeriod((prev) => prev || currentMonth());
    setGeneratePeriod((prev) => prev || currentMonth());
    setPayDate((prev) => prev || new Date().toISOString().slice(0, 10));
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function openDetail(id: number) {
    const token = getStoredToken();
    if (!token) return;
    setDetailLoading(true);
    setError(null);
    try {
      const res = await fetch(`${API_URL}/api/payroll/payrolls/${id}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.message || "تعذر تحميل تفاصيل المسير");
      setDetail(d);
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطأ غير متوقع");
    } finally {
      setDetailLoading(false);
    }
  }

  function openEdit(row: PayrollRecord) {
    setEditTarget(row);
    setEditAdvance(String(row.advanceDeduction));
    setEditBonus(String(row.manualBonus));
    setEditDeduction(String(row.manualDeduction));
    setEditNotes(row.notes || "");
  }

  function openPay(row: PayrollRecord) {
    setPayTarget(row);
    setPayDate(new Date().toISOString().slice(0, 10));
  }

  async function handleGenerate(e: FormEvent) {
    e.preventDefault();
    const token = getStoredToken();
    if (!token) return;
    setGenerating(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await fetch(`${API_URL}/api/payroll/payrolls/generate`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ period: generatePeriod, overwrite: true }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.message || "تعذر توليد مسير الرواتب");
      setShowGenerate(false);
      setPeriod(generatePeriod);
      setSuccess(
        `تم توليد المسير: ${d.created || 0} جديد، ${d.updated || 0} محدث، ${d.skippedPaid || 0} مدفوع مسبقًا، ${d.noSalary || 0} بدون راتب`,
      );
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطأ غير متوقع");
    } finally {
      setGenerating(false);
    }
  }

  async function handleEdit(e: FormEvent) {
    e.preventDefault();
    if (!editTarget) return;
    const token = getStoredToken();
    if (!token) return;
    setEditSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await fetch(
        `${API_URL}/api/payroll/payrolls/${editTarget.id}`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            advanceDeduction: Number(editAdvance || 0),
            manualBonus: Number(editBonus || 0),
            manualDeduction: Number(editDeduction || 0),
            notes: editNotes,
          }),
        },
      );
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.message || "تعذر تعديل المسير");
      setEditTarget(null);
      setSuccess("تم تحديث مسودة المسير بنجاح");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطأ غير متوقع");
    } finally {
      setEditSaving(false);
    }
  }

  async function handlePay(e: FormEvent) {
    e.preventDefault();
    if (!payTarget) return;
    const token = getStoredToken();
    if (!token) return;
    setPaying(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await fetch(
        `${API_URL}/api/payroll/payrolls/${payTarget.id}/pay`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            treasuryAccountId: payAccountId ? Number(payAccountId) : undefined,
            payDate,
          }),
        },
      );
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.message || "تعذر صرف الراتب");
      setPayTarget(null);
      setSuccess(
        `تم صرف راتب ${d.employeeName || ""} بصافي ${money(d.netSalary)} ج.م وخصم السلف المحددة`,
      );
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطأ غير متوقع");
    } finally {
      setPaying(false);
    }
  }

  async function handleDelete() {
    if (!deleteTarget) return;
    const token = getStoredToken();
    if (!token) return;
    setDeleting(true);
    try {
      const res = await fetch(
        `${API_URL}/api/payroll/payrolls/${deleteTarget.id}`,
        {
          method: "DELETE",
          headers: { Authorization: `Bearer ${token}` },
        },
      );
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.message || "تعذر حذف المسير");
      setDeleteTarget(null);
      setSuccess("تم حذف مسودة المسير بنجاح");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطأ غير متوقع");
    } finally {
      setDeleting(false);
    }
  }

  const paidNet = useMemo(
    () =>
      items
        .filter((i) => i.status === "paid")
        .reduce((s, i) => s + i.netSalary, 0),
    [items],
  );

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <PrintHeader
        title="مسير رواتب الموظفين"
        subtitle={period ? `فترة ${formatPeriod(period)}` : undefined}
      />

      <section className="no-print relative overflow-hidden rounded-3xl bg-gradient-to-br from-slate-900 via-amber-950 to-slate-900 text-white p-6 sm:p-8 shadow-lg border border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-2">
          <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30">
            <span>🧾</span>
            <span>مسير الرواتب الشهري</span>
          </span>
          <h1 className="text-2xl sm:text-3xl font-black">
            مسير رواتب الموظفين
          </h1>
          <p className="text-xs sm:text-sm text-slate-300 max-w-2xl">
            توليد مسير الشهر تلقائيًا من الراتب الأساسي والبدلات والجزاءات
            والسلف، ثم اعتماده وصرفه من الخزنة.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setGeneratePeriod(period || currentMonth());
              setShowGenerate(true);
            }}
            className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black"
          >
            ⚙️ توليد / تحديث المسير
          </button>
          <Link
            href="/hr/payroll/adjustments"
            className="px-4 py-2.5 rounded-xl bg-rose-500 hover:bg-rose-400 text-white text-xs font-black"
          >
            ⚖️ الجزاءات والخصومات
          </Link>
          <Link
            href="/hr/payroll"
            className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold border border-white/15"
          >
            💰 المركز المالي
          </Link>
          <button
            type="button"
            onClick={() => window.print()}
            className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold"
          >
            🖨️ طباعة
          </button>
        </div>
      </section>

      <AlertBanner type="error" message={error} onDismiss={() => setError(null)} />
      <AlertBanner
        type="success"
        message={success}
        onDismiss={() => setSuccess(null)}
      />

      <section className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
          <div className="text-[11px] text-slate-500">عدد المسيرات</div>
          <div className="text-xl font-black mt-1">{summary.count}</div>
        </div>
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
          <div className="text-[11px] text-slate-500">إجمالي الإجمالي</div>
          <div className="text-xl font-black mt-1 text-sky-600 dark:text-sky-400">
            {money(summary.grossTotal)}
          </div>
        </div>
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
          <div className="text-[11px] text-slate-500">إجمالي الصافي</div>
          <div className="text-xl font-black mt-1 text-indigo-600 dark:text-indigo-400">
            {money(summary.netTotal)}
          </div>
        </div>
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
          <div className="text-[11px] text-slate-500">المصروف فعليًا</div>
          <div className="text-xl font-black mt-1 text-emerald-600 dark:text-emerald-400">
            {money(paidNet)}
          </div>
        </div>
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
          <div className="text-[11px] text-slate-500">حالة المسير</div>
          <div className="text-[11px] mt-2 flex flex-wrap gap-1.5">
            <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 font-bold">
              مسودة: {summary.draftCount}
            </span>
            <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 font-bold">
              مدفوع: {summary.paidCount}
            </span>
          </div>
        </div>
      </section>

      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          <input
            type="month"
            value={period}
            onChange={(e) => setPeriod(e.target.value)}
            className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-bold"
          />
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
          >
            <option value="">كل الحالات</option>
            <option value="draft">مسودة</option>
            <option value="paid">مدفوع</option>
          </select>
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="بحث برقم المسير أو اسم الموظف..."
            className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs w-60"
          />
        </div>
        <button
          type="button"
          onClick={() =>
            exportToExcelCsv(
              `payroll-runs-${period}`,
              [
                "رقم المسير",
                "الموظف",
                "الفترة",
                "الأساسي",
                "البدلات",
                "المكافآت",
                "الخصومات",
                "خصم الغياب",
                "خصم السلف",
                "الصافي",
                "الحالة",
                "الخزنة",
              ],
              items.map((i) => [
                i.payrollNumber,
                i.employeeName,
                i.period,
                i.baseSalary,
                i.allowances,
                i.bonuses,
                i.deductions,
                i.attendanceDeduction,
                i.advanceDeduction,
                i.netSalary,
                STATUS_LABELS[i.status]?.label || i.status,
                i.treasuryName || "",
              ]),
            )
          }
          className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-slate-800 text-white text-xs font-bold"
        >
          📥 تصدير Excel
        </button>
      </div>

      {loading ? (
        <LoadingSkeleton rows={6} />
      ) : (
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-x-auto shadow-sm">
          <table className="w-full text-xs text-right">
            <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
              <tr>
                <th className="p-3">رقم المسير</th>
                <th className="p-3">الموظف</th>
                <th className="p-3">الأساسي + البدلات</th>
                <th className="p-3">المكافآت</th>
                <th className="p-3">الخصومات</th>
                <th className="p-3">خصم الغياب</th>
                <th className="p-3">خصم السلف</th>
                <th className="p-3">الصافي</th>
                <th className="p-3">الحالة</th>
                <th className="no-print p-3">إجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {items.length === 0 ? (
                <tr>
                  <td colSpan={10} className="p-8 text-center text-slate-400">
                    لا يوجد مسير رواتب لهذه الفترة. اضغط «توليد / تحديث المسير».
                  </td>
                </tr>
              ) : (
                items.map((p) => (
                  <tr
                    key={p.id}
                    className="hover:bg-slate-50 dark:hover:bg-slate-800/30"
                  >
                    <td className="p-3 font-mono font-bold text-amber-600">
                      {p.payrollNumber}
                    </td>
                    <td className="p-3">
                      <Link
                        href={`/hr/payroll/employees/${p.employeeId}`}
                        className="font-bold hover:text-amber-500"
                      >
                        {p.employeeName}
                      </Link>
                      <div className="text-[11px] text-slate-400">
                        {p.employeeCode || "—"} • {p.department || "—"}
                      </div>
                    </td>
                    <td className="p-3 font-bold">
                      {money(p.baseSalary + p.allowances)}
                    </td>
                    <td className="p-3 text-emerald-600">{money(p.bonuses)}</td>
                    <td className="p-3 text-rose-600">{money(p.deductions)}</td>
                    <td className="p-3 text-rose-600">
                      {money(p.attendanceDeduction)}
                      {p.absentDays + p.unpaidLeaveDays > 0 && (
                        <div className="text-[10px] text-slate-400">
                          {p.absentDays + p.unpaidLeaveDays} يوم
                        </div>
                      )}
                    </td>
                    <td className="p-3 text-amber-600">{money(p.advanceDeduction)}</td>
                    <td className="p-3 font-black text-indigo-600 dark:text-indigo-400">
                      {money(p.netSalary)}
                    </td>
                    <td className="p-3">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          STATUS_LABELS[p.status]?.cls || ""
                        }`}
                      >
                        {STATUS_LABELS[p.status]?.label || p.status}
                      </span>
                      {p.treasuryName && (
                        <div className="text-[10px] text-slate-400 mt-1">
                          {p.treasuryName}
                        </div>
                      )}
                    </td>
                    <td className="no-print p-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void openDetail(p.id)}
                          className="px-2.5 py-1 rounded-lg bg-slate-900 dark:bg-slate-800 text-white font-bold"
                        >
                          تفاصيل
                        </button>
                        {p.status === "draft" && (
                          <>
                            <button
                              type="button"
                              onClick={() => openEdit(p)}
                              className="px-2.5 py-1 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-bold"
                            >
                              تعديل
                            </button>
                            <button
                              type="button"
                              onClick={() => openPay(p)}
                              className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold"
                            >
                              صرف
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(p)}
                              className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-bold"
                            >
                              حذف
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {showGenerate && (
        <div className="no-print fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleGenerate}
            className="w-full max-w-md rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-black">توليد مسير الرواتب</h2>
              <button
                type="button"
                onClick={() => setShowGenerate(false)}
                className="text-slate-400"
              >
                ✕
              </button>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              سيتم إنشاء أو تحديث مسير لكل موظف له راتب أساسي أو بدلات، مع احتساب
              الجزاءات المعلقة لشهر التطبيق وخصم السلف المتبقية تلقائيًا.
            </p>
            <div>
              <label className="block text-xs font-bold mb-1">شهر المسير *</label>
              <input
                type="month"
                required
                value={generatePeriod}
                onChange={(e) => setGeneratePeriod(e.target.value)}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-bold"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowGenerate(false)}
                className="px-4 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 text-xs font-bold"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={generating}
                className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black disabled:opacity-50"
              >
                {generating ? "جاري التوليد..." : "توليد المسير"}
              </button>
            </div>
          </form>
        </div>
      )}

      {detail && (
        <div className="no-print fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-2xl my-8 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-black">
                  مسير {detail.payrollNumber}
                </h2>
                <p className="text-xs text-slate-500">
                  {detail.employeeName} • {formatPeriod(detail.period)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDetail(null)}
                className="text-slate-400"
              >
                ✕
              </button>
            </div>

            {detailLoading ? (
              <LoadingSkeleton rows={4} />
            ) : (
              <>
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <DetailRow label="الراتب الأساسي" value={detail.baseSalary} />
                  <DetailRow label="البدلات" value={detail.allowances} />
                  <DetailRow label="المكافآت" value={detail.bonuses} />
                  <DetailRow label="الجزاءات/الخصومات" value={detail.deductions} />
                  <DetailRow
                    label="خصم الغياب/الإجازات بدون أجر"
                    value={detail.attendanceDeduction}
                  />
                  <DetailRow
                    label="أيام الحضور / الغياب / بدون أجر"
                    value={`${detail.presentDays} / ${detail.absentDays} / ${detail.unpaidLeaveDays}`}
                  />
                  <DetailRow label="خصم السلف" value={detail.advanceDeduction} />
                  <DetailRow
                    label="إجمالي قبل الخصم"
                    value={detail.grossSalary}
                    strong
                  />
                  <DetailRow
                    label="الصافي المستحق"
                    value={detail.netSalary}
                    strong
                    tone="emerald"
                  />
                  <DetailRow
                    label="الحالة"
                    value={STATUS_LABELS[detail.status]?.label || detail.status}
                    strong
                  />
                </div>

                {detail.lines && detail.lines.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-xs font-bold text-slate-600 dark:text-slate-300">
                      بنود المسير
                    </div>
                    {detail.lines.map((line) => (
                      <div
                        key={line.id}
                        className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs flex items-center justify-between gap-2"
                      >
                        <span>
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-200 dark:bg-slate-800 mr-2">
                            {LINE_LABELS[line.lineType] || line.lineType}
                          </span>
                          {line.title}
                        </span>
                        <span
                          className={`font-black ${
                            line.lineType === "bonus" || line.lineType === "allowance"
                              ? "text-emerald-600"
                              : "text-rose-600"
                          }`}
                        >
                          {line.lineType === "bonus" || line.lineType === "allowance"
                            ? "+"
                            : "-"}
                          {money(line.amount)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {detail.notes && (
                  <div className="text-xs text-slate-500 bg-slate-50 dark:bg-slate-950 rounded-xl p-3">
                    ملاحظات: {detail.notes}
                  </div>
                )}
              </>
            )}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDetail(null)}
                className="px-4 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 text-xs font-bold"
              >
                إغلاق
              </button>
            </div>
          </div>
        </div>
      )}

      {editTarget && (
        <div className="no-print fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleEdit}
            className="w-full max-w-md rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-black">
                تعديل مسودة {editTarget.payrollNumber}
              </h2>
              <button
                type="button"
                onClick={() => setEditTarget(null)}
                className="text-slate-400"
              >
                ✕
              </button>
            </div>
            <div className="text-xs text-slate-500">
              {editTarget.employeeName} • الصافي الحالي:{" "}
              <strong>{money(editTarget.netSalary)} ج.م</strong>
            </div>
            <div className="grid grid-cols-1 gap-3">
              <div>
                <label className="block text-xs font-bold mb-1">
                  خصم السلف من الشهر
                </label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={editAdvance}
                  onChange={(e) => setEditAdvance(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-black"
                />
                <div className="text-[11px] text-slate-400 mt-1">
                  لا يمكن أن يتجاوز إجمالي السلف المتبقية على الموظف.
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold mb-1">
                    مكافأة إضافية
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={editBonus}
                    onChange={(e) => setEditBonus(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-black"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">
                    خصم إضافي
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={editDeduction}
                    onChange={(e) => setEditDeduction(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-black"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold mb-1">ملاحظات</label>
                <input
                  type="text"
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                />
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs space-y-1">
                <div className="flex justify-between">
                  <span>الإجمالي:</span>
                  <strong>
                    {money(
                      editTarget.baseSalary +
                        editTarget.allowances +
                        editTarget.adjustmentBonuses +
                        Number(editBonus || 0),
                    )}{" "}
                    ج.م
                  </strong>
                </div>
                <div className="flex justify-between text-rose-600">
                  <span>الخصومات:</span>
                  <strong>
                    {money(
                      editTarget.adjustmentDeductions +
                        editTarget.attendanceDeduction +
                        Number(editDeduction || 0) +
                        Number(editAdvance || 0),
                    )}{" "}
                    ج.م
                  </strong>
                </div>
                <div className="flex justify-between text-emerald-600 border-t border-slate-200 dark:border-slate-800 pt-1">
                  <span>الصافي المتوقع:</span>
                  <strong>
                    {money(
                      editTarget.baseSalary +
                        editTarget.allowances +
                        editTarget.adjustmentBonuses +
                        Number(editBonus || 0) -
                        editTarget.adjustmentDeductions -
                        editTarget.attendanceDeduction -
                        Number(editDeduction || 0) -
                        Number(editAdvance || 0),
                    )}{" "}
                    ج.م
                  </strong>
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditTarget(null)}
                className="px-4 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 text-xs font-bold"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={editSaving}
                className="px-5 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-black disabled:opacity-50"
              >
                {editSaving ? "جاري الحفظ..." : "حفظ التعديل"}
              </button>
            </div>
          </form>
        </div>
      )}

      {payTarget && (
        <div className="no-print fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <form
            onSubmit={handlePay}
            className="w-full max-w-md rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-black">صرف راتب</h2>
              <button
                type="button"
                onClick={() => setPayTarget(null)}
                className="text-slate-400"
              >
                ✕
              </button>
            </div>
            <div className="text-xs text-slate-500">
              {payTarget.employeeName} • صافي{" "}
              <strong className="text-emerald-600">
                {money(payTarget.netSalary)} ج.م
              </strong>{" "}
              (خصم سلف {money(payTarget.advanceDeduction)} ج.م)
            </div>
            <div>
              <label className="block text-xs font-bold mb-1">
                الخزنة التي سيُصرف منها *
              </label>
              <select
                required
                value={payAccountId}
                onChange={(e) => setPayAccountId(e.target.value)}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-bold"
              >
                <option value="">اختر الخزنة...</option>
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} — الرصيد {money(a.balance)} {a.currency}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold mb-1">تاريخ الصرف</label>
              <input
                type="date"
                value={payDate}
                onChange={(e) => setPayDate(e.target.value)}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPayTarget(null)}
                className="px-4 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 text-xs font-bold"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={paying}
                className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black disabled:opacity-50"
              >
                {paying ? "جاري الصرف..." : "تأكيد صرف الراتب"}
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmDeleteModal
        open={Boolean(deleteTarget)}
        title="حذف مسودة مسير"
        message={
          deleteTarget
            ? `هل تريد حذف مسودة مسير ${deleteTarget.payrollNumber} للموظف ${deleteTarget.employeeName}؟`
            : ""
        }
        loading={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
      />
    </main>
  );
}

function DetailRow({
  label,
  value,
  strong,
  tone,
}: {
  label: string;
  value: number | string;
  strong?: boolean;
  tone?: "emerald";
}) {
  return (
    <div className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
      <span className="text-slate-500">{label}</span>
      <span
        className={`${strong ? "font-black" : "font-bold"} ${
          tone === "emerald" ? "text-emerald-600" : "text-slate-900 dark:text-white"
        }`}
      >
        {typeof value === "number" ? `${money(value)} ج.م` : value}
      </span>
    </div>
  );
}

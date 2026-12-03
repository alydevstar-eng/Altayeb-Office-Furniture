"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useCallback, useEffect, useState } from "react";
import { AlertBanner } from "@/components/AlertBanner";
import { ConfirmDeleteModal } from "@/components/ConfirmDeleteModal";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import { PrintHeader } from "@/components/PrintHeader";
import {
  API_URL,
  clearStoredAuth,
  type Employee,
  type SalaryAdjustment,
  getStoredEmployee,
  getStoredToken,
} from "@/lib/api";
import { exportToExcelCsv } from "@/lib/export";

interface AdjustmentSummary {
  count: number;
  totalBonus: number;
  totalDeductions: number;
  pendingCount: number;
  appliedCount: number;
  cancelledCount: number;
}

const KIND_LABELS: Record<string, string> = {
  bonus: "مكافأة",
  deduction: "خصم",
  penalty: "جزاء",
};

const STATUS_LABELS: Record<string, { label: string; cls: string }> = {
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

const CATEGORY_SUGGESTIONS = [
  "تأخير",
  "غياب بدون إذن",
  "مخالفة تعليمات",
  "تلف عهدة",
  "شكوى عميل",
  "مكافأة أداء",
  "مكافأة التزام",
];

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

function today() {
  return new Date().toISOString().slice(0, 10);
}

export default function PayrollAdjustmentsPage() {
  const router = useRouter();
  const [items, setItems] = useState<SalaryAdjustment[]>([]);
  const [summary, setSummary] = useState<AdjustmentSummary>({
    count: 0,
    totalBonus: 0,
    totalDeductions: 0,
    pendingCount: 0,
    appliedCount: 0,
    cancelledCount: 0,
  });
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [period, setPeriod] = useState("");
  const [kindFilter, setKindFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [search, setSearch] = useState("");

  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<SalaryAdjustment | null>(null);
  const [saving, setSaving] = useState(false);
  const [formEmployeeId, setFormEmployeeId] = useState("");
  const [formKind, setFormKind] = useState("deduction");
  const [formCategory, setFormCategory] = useState("");
  const [formTitle, setFormTitle] = useState("");
  const [formAmount, setFormAmount] = useState("");
  const [formDate, setFormDate] = useState("");
  const [formMonth, setFormMonth] = useState("");
  const [formReason, setFormReason] = useState("");
  const [formNotes, setFormNotes] = useState("");
  const [formStatus, setFormStatus] = useState("pending");

  const [deleteTarget, setDeleteTarget] = useState<SalaryAdjustment | null>(null);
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
      if (kindFilter) qs.set("kind", kindFilter);
      if (statusFilter) qs.set("status", statusFilter);
      if (search.trim()) qs.set("q", search.trim());

      const [adjRes, empRes] = await Promise.all([
        fetch(`${API_URL}/api/payroll/adjustments?${qs.toString()}`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
        fetch(`${API_URL}/api/employees`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
      ]);
      if (adjRes.status === 401) {
        clearStoredAuth();
        router.replace("/login");
        return;
      }
      const d = await adjRes.json().catch(() => ({}));
      if (!adjRes.ok) throw new Error(d.message || "تعذر تحميل الجزاءات");
      setItems(Array.isArray(d.items) ? d.items : []);
      setSummary(
        d.summary || {
          count: 0,
          totalBonus: 0,
          totalDeductions: 0,
          pendingCount: 0,
          appliedCount: 0,
          cancelledCount: 0,
        },
      );
      if (empRes.ok) setEmployees(await empRes.json());
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطأ غير متوقع");
    } finally {
      setLoading(false);
    }
  }, [router, period, kindFilter, statusFilter, search]);

  useEffect(() => {
    setPeriod((prev) => prev || currentMonth());
    setFormDate((prev) => prev || today());
    setFormMonth((prev) => prev || currentMonth());
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  function openCreate() {
    setEditing(null);
    setFormEmployeeId("");
    setFormKind("deduction");
    setFormCategory("");
    setFormTitle("");
    setFormAmount("");
    setFormDate(today());
    setFormMonth(period || currentMonth());
    setFormReason("");
    setFormNotes("");
    setFormStatus("pending");
    setShowForm(true);
  }

  function openEdit(item: SalaryAdjustment) {
    setEditing(item);
    setFormEmployeeId(String(item.employeeId));
    setFormKind(item.kind);
    setFormCategory(item.category || "");
    setFormTitle(item.title);
    setFormAmount(String(item.amount));
    setFormDate(item.adjustmentDate);
    setFormMonth(item.applyMonth);
    setFormReason(item.reason || "");
    setFormNotes(item.notes || "");
    setFormStatus(item.status);
    setShowForm(true);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const token = getStoredToken();
    if (!token) return;
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const body = {
        employeeId: Number(formEmployeeId),
        kind: formKind,
        category: formCategory.trim() || undefined,
        title: formTitle.trim(),
        amount: Number(formAmount),
        adjustmentDate: formDate,
        applyMonth: formMonth,
        reason: formReason.trim() || undefined,
        notes: formNotes.trim() || undefined,
        ...(editing ? { status: formStatus } : {}),
      };
      const res = await fetch(
        editing
          ? `${API_URL}/api/payroll/adjustments/${editing.id}`
          : `${API_URL}/api/payroll/adjustments`,
        {
          method: editing ? "PATCH" : "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(body),
        },
      );
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.message || "تعذر حفظ الجزاء / الخصم");
      setShowForm(false);
      setSuccess(
        editing
          ? "تم تحديث الجزاء / الخصم بنجاح"
          : "تم تسجيل الجزاء / الخصم بنجاح وسيُطبق على مسير الشهر",
      );
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطأ غير متوقع");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!deleteTarget) return;
    const token = getStoredToken();
    if (!token) return;
    setDeleting(true);
    try {
      const res = await fetch(
        `${API_URL}/api/payroll/adjustments/${deleteTarget.id}`,
        {
          method: "DELETE",
          headers: { Authorization: `Bearer ${token}` },
        },
      );
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.message || "تعذر حذف السجل");
      setDeleteTarget(null);
      setSuccess("تم حذف الجزاء / الخصم بنجاح");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطأ غير متوقع");
    } finally {
      setDeleting(false);
    }
  }

  const selectedEmployee = employees.find(
    (e) => String(e.id) === formEmployeeId,
  );

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <PrintHeader
        title="الجزاءات والخصومات والمكافآت"
        subtitle={`فترة ${period}`}
      />

      <section className="no-print relative overflow-hidden rounded-3xl bg-gradient-to-br from-slate-900 via-rose-950 to-slate-900 text-white p-6 sm:p-8 shadow-lg border border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-2">
          <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-bold bg-rose-500/20 text-rose-300 border border-rose-500/30">
            <span>⚖️</span>
            <span>نظام الجزاءات والخصومات الشهرية</span>
          </span>
          <h1 className="text-2xl sm:text-3xl font-black">
            الجزاءات والخصومات والمكافآت
          </h1>
          <p className="text-xs sm:text-sm text-slate-300 max-w-2xl">
            تسجيل الجزاءات والخصومات والمكافآت لكل موظف وتحديد شهر التطبيق،
            لتُدرج تلقائيًا في مسير الرواتب.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={openCreate}
            className="px-4 py-2.5 rounded-xl bg-rose-500 hover:bg-rose-400 text-white text-xs font-black"
          >
            ➕ جزاء / خصم جديد
          </button>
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
          <div className="text-[11px] text-slate-500">عدد السجلات</div>
          <div className="text-xl font-black mt-1">{summary.count}</div>
        </div>
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
          <div className="text-[11px] text-slate-500">إجمالي المكافآت</div>
          <div className="text-xl font-black mt-1 text-emerald-600 dark:text-emerald-400">
            {money(summary.totalBonus)}
          </div>
        </div>
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
          <div className="text-[11px] text-slate-500">إجمالي الجزاءات والخصومات</div>
          <div className="text-xl font-black mt-1 text-rose-600 dark:text-rose-400">
            {money(summary.totalDeductions)}
          </div>
        </div>
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
          <div className="text-[11px] text-slate-500">معلقة لم تُطبق</div>
          <div className="text-xl font-black mt-1 text-amber-600 dark:text-amber-400">
            {summary.pendingCount}
          </div>
        </div>
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
          <div className="text-[11px] text-slate-500">تم تطبيقها</div>
          <div className="text-xl font-black mt-1 text-emerald-600 dark:text-emerald-400">
            {summary.appliedCount}
          </div>
        </div>
      </section>

      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          <input
            type="month"
            value={period}
            onChange={(e) => setPeriod(e.target.value)}
            className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
          />
          <select
            value={kindFilter}
            onChange={(e) => setKindFilter(e.target.value)}
            className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
          >
            <option value="">كل الأنواع</option>
            <option value="penalty">جزاء</option>
            <option value="deduction">خصم</option>
            <option value="bonus">مكافأة</option>
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
          >
            <option value="">كل الحالات</option>
            <option value="pending">معلق</option>
            <option value="applied">تم تطبيقه</option>
            <option value="cancelled">ملغي</option>
          </select>
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="بحث باسم الموظف أو العنوان..."
            className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs w-60"
          />
        </div>
        <button
          type="button"
          onClick={() =>
            exportToExcelCsv(
              `payroll-adjustments-${period}`,
              [
                "الرقم",
                "الموظف",
                "النوع",
                "التصنيف",
                "العنوان",
                "المبلغ",
                "تاريخ الجزاء",
                "شهر التطبيق",
                "الحالة",
                "السبب",
              ],
              items.map((i) => [
                i.adjustmentNumber,
                i.employeeName,
                i.kindLabel,
                i.category || "",
                i.title,
                i.amount,
                i.adjustmentDate,
                i.applyMonth,
                STATUS_LABELS[i.status]?.label || i.status,
                i.reason || "",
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
                <th className="p-3">الرقم</th>
                <th className="p-3">الموظف</th>
                <th className="p-3">النوع / العنوان</th>
                <th className="p-3">المبلغ</th>
                <th className="p-3">التاريخ</th>
                <th className="p-3">شهر التطبيق</th>
                <th className="p-3">الحالة</th>
                <th className="no-print p-3">إجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {items.length === 0 ? (
                <tr>
                  <td colSpan={8} className="p-8 text-center text-slate-400">
                    لا توجد جزاءات أو خصومات مسجلة لهذه الفترة
                  </td>
                </tr>
              ) : (
                items.map((a) => (
                  <tr
                    key={a.id}
                    className="hover:bg-slate-50 dark:hover:bg-slate-800/30"
                  >
                    <td className="p-3 font-mono font-bold text-slate-500">
                      {a.adjustmentNumber}
                    </td>
                    <td className="p-3">
                      <Link
                        href={`/hr/payroll/employees/${a.employeeId}`}
                        className="font-bold hover:text-rose-500"
                      >
                        {a.employeeName}
                      </Link>
                      <div className="text-[11px] text-slate-400">
                        {a.employeeCode || "—"} • {a.department || "—"}
                      </div>
                    </td>
                    <td className="p-3">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          a.kind === "bonus"
                            ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                            : "bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300"
                        }`}
                      >
                        {KIND_LABELS[a.kind] || a.kindLabel}
                      </span>
                      <div className="font-bold mt-1">{a.title}</div>
                      {a.category && (
                        <div className="text-[11px] text-slate-400">{a.category}</div>
                      )}
                    </td>
                    <td
                      className={`p-3 font-black ${
                        a.kind === "bonus" ? "text-emerald-600" : "text-rose-600"
                      }`}
                    >
                      {a.kind === "bonus" ? "+" : "-"}
                      {money(a.amount)}
                    </td>
                    <td className="p-3">{a.adjustmentDate}</td>
                    <td className="p-3 font-bold">{a.applyMonth}</td>
                    <td className="p-3">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          STATUS_LABELS[a.status]?.cls || ""
                        }`}
                      >
                        {STATUS_LABELS[a.status]?.label || a.status}
                      </span>
                    </td>
                    <td className="no-print p-3">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEdit(a)}
                          className="px-2.5 py-1 rounded-lg bg-slate-900 dark:bg-slate-800 text-white font-bold"
                        >
                          تعديل
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(a)}
                          className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-bold"
                        >
                          حذف
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {showForm && (
        <div className="no-print fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleSubmit}
            className="w-full max-w-2xl my-8 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-black">
                {editing ? "تعديل جزاء / خصم" : "تسجيل جزاء / خصم جديد"}
              </h2>
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="text-slate-400"
              >
                ✕
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-bold mb-1">الموظف *</label>
                <select
                  required
                  disabled={Boolean(editing)}
                  value={formEmployeeId}
                  onChange={(e) => setFormEmployeeId(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-bold disabled:opacity-60"
                >
                  <option value="">اختر الموظف...</option>
                  {employees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.fullName} ({emp.department})
                      {emp.employeeCode ? ` — ${emp.employeeCode}` : ""}
                    </option>
                  ))}
                </select>
                {selectedEmployee && (
                  <div className="text-[11px] text-slate-500 mt-1">
                    الراتب الأساسي: {money(selectedEmployee.baseSalary)} ج.م • البدلات:{" "}
                    {money(selectedEmployee.salaryAllowances)} ج.م
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-bold mb-1">النوع *</label>
                <select
                  value={formKind}
                  onChange={(e) => setFormKind(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-bold"
                >
                  <option value="deduction">خصم</option>
                  <option value="penalty">جزاء</option>
                  <option value="bonus">مكافأة</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold mb-1">التصنيف</label>
                <input
                  type="text"
                  list="adjustment-categories"
                  value={formCategory}
                  onChange={(e) => setFormCategory(e.target.value)}
                  placeholder="مثال: تأخير / غياب"
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                />
                <datalist id="adjustment-categories">
                  {CATEGORY_SUGGESTIONS.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-bold mb-1">
                  العنوان / سبب الخصم *
                </label>
                <input
                  type="text"
                  required
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  placeholder="مثال: خصم تأخير يوم 12/05"
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-bold"
                />
              </div>

              <div>
                <label className="block text-xs font-bold mb-1">المبلغ *</label>
                <input
                  type="number"
                  min={1}
                  step="0.01"
                  required
                  value={formAmount}
                  onChange={(e) => setFormAmount(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-black"
                />
              </div>

              <div>
                <label className="block text-xs font-bold mb-1">تاريخ الجزاء</label>
                <input
                  type="date"
                  value={formDate}
                  onChange={(e) => setFormDate(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-bold mb-1">
                  شهر التطبيق على المسير *
                </label>
                <input
                  type="month"
                  required
                  value={formMonth}
                  onChange={(e) => setFormMonth(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-bold"
                />
              </div>

              {editing && (
                <div>
                  <label className="block text-xs font-bold mb-1">الحالة</label>
                  <select
                    value={formStatus}
                    onChange={(e) => setFormStatus(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-bold"
                  >
                    <option value="pending">معلق</option>
                    <option value="cancelled">ملغي</option>
                  </select>
                </div>
              )}

              <div className="sm:col-span-2">
                <label className="block text-xs font-bold mb-1">السبب / التفاصيل</label>
                <input
                  type="text"
                  value={formReason}
                  onChange={(e) => setFormReason(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-bold mb-1">ملاحظات داخلية</label>
                <input
                  type="text"
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="px-4 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 text-xs font-bold"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-black disabled:opacity-50"
              >
                {saving ? "جاري الحفظ..." : editing ? "حفظ التعديل" : "تسجيل السجل"}
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmDeleteModal
        open={Boolean(deleteTarget)}
        title="حذف جزاء / خصم"
        message={
          deleteTarget
            ? `هل تريد حذف «${deleteTarget.title}» للموظف ${deleteTarget.employeeName}؟`
            : ""
        }
        loading={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
      />
    </main>
  );
}

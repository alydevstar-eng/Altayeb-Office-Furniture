"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { FormEvent, Suspense, useCallback, useEffect, useState } from "react";
import { AlertBanner } from "@/components/AlertBanner";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import { PrintHeader } from "@/components/PrintHeader";
import { API_URL, clearStoredAuth, getStoredEmployee, getStoredToken } from "@/lib/api";
import { exportToExcelCsv } from "@/lib/export";

interface AdvanceRow {
  id: number;
  advanceNumber: string;
  employeeId: number;
  employeeName: string;
  employeeCode: string | null;
  department: string | null;
  treasuryName: string | null;
  currency: "EGP" | "USD";
  amount: number;
  paidAmount: number;
  remainingAmount: number;
  status: string;
  advanceDate: string;
  dueDate: string | null;
  reason: string | null;
}

interface TreasuryAccount {
  id: number;
  name: string;
  currency: "EGP" | "USD";
  balance: number;
}

interface EmployeeOption {
  id: number;
  fullName: string;
  department: string;
}

const STATUS_LABELS: Record<string, { label: string; cls: string }> = {
  approved: { label: "نشطة (لم تُسدد)", cls: "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300" },
  partially_paid: { label: "سداد جزئي", cls: "bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300" },
  paid: { label: "مكتملة السداد", cls: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300" },
};

function AdvancesPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const qEmpId = searchParams.get("employeeId");
  const qNew = searchParams.get("new");
  const qBulkEmpId = searchParams.get("bulkEmployeeId");
  const [items, setItems] = useState<AdvanceRow[]>([]);
  const [summary, setSummary] = useState({ count: 0, totalDisbursed: 0, totalPaid: 0, totalRemaining: 0 });
  const [accounts, setAccounts] = useState<TreasuryAccount[]>([]);
  const [employees, setEmployees] = useState<EmployeeOption[]>([]);
  const [canManage, setCanManage] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");

  // Create Advance Modal
  const [showAdd, setShowAdd] = useState(false);
  const [empId, setEmpId] = useState("");
  const [accId, setAccId] = useState("");
  const [amount, setAmount] = useState("");
  const [advDate, setAdvDate] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [reason, setReason] = useState("");

  // Repay Modal
  const [repayAdv, setRepayAdv] = useState<AdvanceRow | null>(null);
  const [repayAccId, setRepayAccId] = useState("");
  const [repayAmount, setRepayAmount] = useState("");
  const [repayDate, setRepayDate] = useState("");
  const [repayNotes, setRepayNotes] = useState("");

  // Bulk Repay Modal
  const [showBulkRepay, setShowBulkRepay] = useState(false);
  const [bulkScope, setBulkScope] = useState<"all" | "employee">("all");
  const [bulkEmpId, setBulkEmpId] = useState("");
  const [bulkAccId, setBulkAccId] = useState("");
  const [bulkDate, setBulkDate] = useState("");
  const [bulkNotes, setBulkNotes] = useState("");
  const [bulkSaving, setBulkSaving] = useState(false);

  const load = useCallback(async () => {
    const token = getStoredToken();
    const user = getStoredEmployee();
    if (!token || !user) {
      router.replace("/login");
      return;
    }
    const mgr = ["gm", "hr"].includes(user.roleKey);
    setCanManage(mgr);
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (statusFilter) qs.set("status", statusFilter);
      if (search.trim()) qs.set("q", search.trim());

      const reqs: Promise<Response>[] = [
        fetch(`${API_URL}/api/treasury/advances?${qs.toString()}`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
      ];
      if (mgr) {
        reqs.push(
          fetch(`${API_URL}/api/treasury/accounts`, { headers: { Authorization: `Bearer ${token}` } }),
          fetch(`${API_URL}/api/employees`, { headers: { Authorization: `Bearer ${token}` } }),
        );
      }

      const [advRes, accRes, empRes] = await Promise.all(reqs);
      if (advRes.status === 401) {
        clearStoredAuth();
        router.replace("/login");
        return;
      }
      if (advRes.ok) {
        const d = await advRes.json();
        setSummary(d.summary || { count: 0, totalDisbursed: 0, totalPaid: 0, totalRemaining: 0 });
        setItems(Array.isArray(d.items) ? d.items : []);
      }
      if (accRes?.ok) {
        const accs: TreasuryAccount[] = await accRes.json();
        setAccounts(accs);
        if (!accId && accs.length > 0) setAccId(String(accs[0].id));
        if (!repayAccId && accs.length > 0) setRepayAccId(String(accs[0].id));
        if (!bulkAccId && accs.length > 0) setBulkAccId(String(accs[0].id));
      }
      if (empRes?.ok) {
        setEmployees(await empRes.json());
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطأ غير متوقع");
    } finally {
      setLoading(false);
    }
  }, [router, statusFilter, search, accId, repayAccId]);

  useEffect(() => {
    const today = new Date().toISOString().slice(0, 10);
    setAdvDate(today);
    setRepayDate(today);
    setBulkDate(today);
    if (qEmpId) {
      setEmpId(qEmpId);
    }
    if (qNew === "1") {
      setShowAdd(true);
    }
    if (qBulkEmpId) {
      setBulkScope("employee");
      setBulkEmpId(qBulkEmpId);
      setShowBulkRepay(true);
    }
    void load();
  }, [load, qEmpId, qNew, qBulkEmpId]);

  async function handleCreateAdvance(e: FormEvent) {
    e.preventDefault();
    const token = getStoredToken();
    if (!token) return;
    setError(null);
    setSuccess(null);
    try {
      const res = await fetch(`${API_URL}/api/treasury/advances`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          employeeId: Number(empId),
          treasuryAccountId: Number(accId),
          amount: Number(amount),
          advanceDate: advDate,
          dueDate: dueDate || null,
          reason,
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.message || "تعذر صرف السلفة");
      setShowAdd(false);
      setAmount("");
      setReason("");
      setSuccess("تم صرف السلفة وخصمها من الخزنة بنجاح");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطأ");
    }
  }

  async function handleRepay(e: FormEvent) {
    e.preventDefault();
    const token = getStoredToken();
    if (!token || !repayAdv) return;
    setError(null);
    setSuccess(null);
    try {
      const res = await fetch(`${API_URL}/api/treasury/advances/${repayAdv.id}/repay`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          treasuryAccountId: Number(repayAccId),
          amount: Number(repayAmount),
          repaymentDate: repayDate,
          notes: repayNotes,
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.message || "تعذر تسجيل السداد");
      setRepayAdv(null);
      setRepayAmount("");
      setRepayNotes("");
      setSuccess("تم تسجيل سداد السلفة وإضافتها للخزنة بنجاح");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطأ");
    }
  }

  async function handleBulkRepay(e: FormEvent) {
    e.preventDefault();
    const token = getStoredToken();
    if (!token) return;
    setError(null);
    setSuccess(null);
    setBulkSaving(true);
    try {
      const res = await fetch(`${API_URL}/api/treasury/advances/bulk-repay`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          scope: bulkScope,
          employeeId: bulkScope === "employee" ? Number(bulkEmpId) : undefined,
          treasuryAccountId: Number(bulkAccId),
          repaymentDate: bulkDate,
          notes: bulkNotes,
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.message || "تعذر تنفيذ التحصيل الجماعي");
      setShowBulkRepay(false);
      setBulkNotes("");
      setSuccess(
        `تم تحصيل ${d.count} سلفة بإجمالي ${Number(d.totalCollected || 0).toLocaleString()} ج.م وإيداعها في الخزنة بنجاح`,
      );
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطأ");
    } finally {
      setBulkSaving(false);
    }
  }

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <PrintHeader title="كشف سلفيات الموظفين والسداد" subtitle="مرتبط تلقائيًا بحركة الخزينة" />

      <section className="no-print relative overflow-hidden rounded-3xl bg-gradient-to-br from-slate-900 via-amber-950 to-slate-900 text-white p-6 sm:p-8 shadow-lg border border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-2">
          <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30">
            <span>💸</span>
            <span>نظام سلفيات الموظفين المرتبط بالخزنة</span>
          </span>
          <h1 className="text-2xl sm:text-3xl font-black">إدارة السلفيات والسداد</h1>
          <p className="text-xs sm:text-sm text-slate-300 max-w-2xl">
            صرف السلفيات للموظفين مع خصم تلقائي من الخزنة المحددة، ومتابعة أقساط السداد وإعادتها للخزنة.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canManage && (
            <>
              <button
                type="button"
                onClick={() => setShowAdd(true)}
                className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black"
              >
                ➕ صرف سلفة جديدة
              </button>
              <button
                type="button"
                onClick={() => setShowBulkRepay(true)}
                className="px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black"
              >
                💰 تحصيل دفعة واحدة
              </button>
              <Link
                href="/management/treasury"
                className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold border border-white/15"
              >
                🏦 الخزينة
              </Link>
            </>
          )}
          <button
            type="button"
            onClick={() => window.print()}
            className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold"
          >
            🖨️ طباعة الكشف
          </button>
        </div>
      </section>

      {error && <AlertBanner type="error" message={error} onDismiss={() => setError(null)} />}
      {success && <AlertBanner type="success" message={success} onDismiss={() => setSuccess(null)} />}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 shadow-sm">
          <div className="text-xs text-slate-500">عدد السلفيات</div>
          <div className="text-2xl font-black mt-1">{summary.count}</div>
        </div>
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 shadow-sm">
          <div className="text-xs text-slate-500">إجمالي المنصرف</div>
          <div className="text-2xl font-black text-amber-600 mt-1">{summary.totalDisbursed.toLocaleString("en-US")} ج.م</div>
        </div>
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 shadow-sm">
          <div className="text-xs text-slate-500">إجمالي المسدد</div>
          <div className="text-2xl font-black text-emerald-600 mt-1">{summary.totalPaid.toLocaleString("en-US")} ج.م</div>
        </div>
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 shadow-sm">
          <div className="text-xs text-slate-500">المتبقي على الموظفين</div>
          <div className="text-2xl font-black text-rose-600 mt-1">{summary.totalRemaining.toLocaleString("en-US")} ج.م</div>
        </div>
      </div>

      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
          >
            <option value="">كل الحالات</option>
            <option value="approved">نشطة</option>
            <option value="partially_paid">سداد جزئي</option>
            <option value="paid">مكتملة السداد</option>
          </select>
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="بحث باسم الموظف أو رقم السلفة..."
            className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs w-60"
          />
        </div>
        <button
          type="button"
          onClick={() =>
            exportToExcelCsv(
              "employee-advances",
              ["رقم السلفة", "الموظف", "التاريخ", "المبلغ", "المسدد", "المتبقي", "الحالة", "السبب"],
              items.map((i) => [
                i.advanceNumber,
                i.employeeName,
                i.advanceDate,
                i.amount,
                i.paidAmount,
                i.remainingAmount,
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
        <LoadingSkeleton rows={5} />
      ) : (
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-x-auto shadow-sm">
          <table className="w-full text-xs text-right">
            <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
              <tr>
                <th className="p-3">رقم السلفة</th>
                <th className="p-3">الموظف</th>
                <th className="p-3">التاريخ / الخزنة</th>
                <th className="p-3">المبلغ</th>
                <th className="p-3">المسدد</th>
                <th className="p-3">المتبقي</th>
                <th className="p-3">الحالة</th>
                {canManage && <th className="no-print p-3">سداد</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {items.length === 0 ? (
                <tr>
                  <td colSpan={8} className="p-8 text-center text-slate-400">
                    لا توجد سلفيات مسجلة
                  </td>
                </tr>
              ) : (
                items.map((a) => {
                  const st = STATUS_LABELS[a.status] || { label: a.status, cls: "bg-slate-100 text-slate-700" };
                  return (
                    <tr key={a.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/30">
                      <td className="p-3 font-mono font-bold text-amber-600">{a.advanceNumber}</td>
                      <td className="p-3">
                        <Link href={`/hr/employees/${a.employeeId}`} className="font-bold hover:text-amber-500">
                          {a.employeeName}
                        </Link>
                        {a.reason && <div className="text-[11px] text-slate-500">{a.reason}</div>}
                      </td>
                      <td className="p-3">
                        <div>{a.advanceDate}</div>
                        <div className="text-[11px] text-slate-400">{a.treasuryName || "—"}</div>
                      </td>
                      <td className="p-3 font-black">{a.amount.toLocaleString("en-US")} ج.م</td>
                      <td className="p-3 font-bold text-emerald-600">{a.paidAmount.toLocaleString("en-US")} ج.م</td>
                      <td className="p-3 font-black text-rose-600">{a.remainingAmount.toLocaleString("en-US")} ج.م</td>
                      <td className="p-3">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${st.cls}`}>{st.label}</span>
                      </td>
                      {canManage && (
                        <td className="no-print p-3">
                          {a.remainingAmount > 0 ? (
                            <button
                              type="button"
                              onClick={() => {
                                setRepayAdv(a);
                                setRepayAmount(String(a.remainingAmount));
                              }}
                              className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold"
                            >
                              💰 سداد
                            </button>
                          ) : (
                            <span className="text-emerald-600 font-bold">✓</span>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Add Advance Modal */}
      {showAdd && (
        <div className="no-print fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateAdvance}
            className="w-full max-w-md rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4 shadow-2xl"
          >
            <h2 className="text-lg font-black">صرف سلفة موظف جديدة</h2>
            <div>
              <label className="block text-xs font-bold mb-1">الموظف *</label>
              <select
                required
                value={empId}
                onChange={(e) => setEmpId(e.target.value)}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-bold"
              >
                <option value="">اختر الموظف...</option>
                {employees.map((e) => (
                  <option key={e.id} value={String(e.id)}>
                    {e.fullName} ({e.department})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold mb-1">الخزنة (سيتم الخصم منها تلقائيًا) *</label>
              <select
                required
                value={accId}
                onChange={(e) => setAccId(e.target.value)}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-bold"
              >
                {accounts.map((a) => (
                  <option key={a.id} value={String(a.id)}>
                    {a.name} (الرصيد: {a.balance.toLocaleString("en-US")})
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold mb-1">المبلغ *</label>
                <input
                  type="number"
                  min={1}
                  step="0.01"
                  required
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-black"
                />
              </div>
              <div>
                <label className="block text-xs font-bold mb-1">تاريخ الصرف</label>
                <input
                  type="date"
                  value={advDate}
                  onChange={(e) => setAdvDate(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-bold mb-1">موعد الاستحقاق / الخصم (اختياري)</label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-bold mb-1">السبب / الملاحظات</label>
              <input
                type="text"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="مثال: سلفة على الراتب..."
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowAdd(false)} className="px-4 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 text-xs font-bold">
                إلغاء
              </button>
              <button type="submit" className="px-5 py-2 rounded-xl bg-amber-500 text-slate-950 text-xs font-black">
                صرف من الخزنة
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Repay Modal */}
      {repayAdv && (
        <div className="no-print fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleRepay}
            className="w-full max-w-md rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4 shadow-2xl"
          >
            <h2 className="text-lg font-black">سداد سلفة: {repayAdv.employeeName}</h2>
            <div className="text-xs text-slate-500">
              المتبقي: <strong className="text-rose-600">{repayAdv.remainingAmount.toLocaleString("en-US")} ج.م</strong>
            </div>
            <div>
              <label className="block text-xs font-bold mb-1">الخزنة المستلمة *</label>
              <select
                required
                value={repayAccId}
                onChange={(e) => setRepayAccId(e.target.value)}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-bold"
              >
                {accounts.map((a) => (
                  <option key={a.id} value={String(a.id)}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold mb-1">مبلغ السداد *</label>
                <input
                  type="number"
                  min={1}
                  max={repayAdv.remainingAmount}
                  step="0.01"
                  required
                  value={repayAmount}
                  onChange={(e) => setRepayAmount(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-black"
                />
              </div>
              <div>
                <label className="block text-xs font-bold mb-1">تاريخ السداد</label>
                <input
                  type="date"
                  value={repayDate}
                  onChange={(e) => setRepayDate(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-bold mb-1">ملاحظات</label>
              <input
                type="text"
                value={repayNotes}
                onChange={(e) => setRepayNotes(e.target.value)}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setRepayAdv(null)} className="px-4 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 text-xs font-bold">
                إلغاء
              </button>
              <button type="submit" className="px-5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-black">
                تأكيد السداد للخزنة
              </button>
            </div>
          </form>
        </div>
      )}

      {showBulkRepay && (
        <div className="no-print fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleBulkRepay}
            className="w-full max-w-md rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-black">💰 تحصيل وتسديد السلفيات دفعة واحدة</h2>
              <button type="button" onClick={() => setShowBulkRepay(false)} className="text-slate-400">
                ✕
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setBulkScope("all")}
                className={`py-2 px-3 rounded-xl text-xs font-bold border ${
                  bulkScope === "all"
                    ? "bg-emerald-600 text-white border-emerald-600"
                    : "bg-slate-50 dark:bg-slate-950 border-slate-300 dark:border-slate-700"
                }`}
              >
                جميع الموظفين
              </button>
              <button
                type="button"
                onClick={() => setBulkScope("employee")}
                className={`py-2 px-3 rounded-xl text-xs font-bold border ${
                  bulkScope === "employee"
                    ? "bg-emerald-600 text-white border-emerald-600"
                    : "bg-slate-50 dark:bg-slate-950 border-slate-300 dark:border-slate-700"
                }`}
              >
                موظف محدد
              </button>
            </div>

            {bulkScope === "employee" && (
              <div>
                <label className="block text-xs font-bold mb-1">اختر الموظف *</label>
                <select
                  required
                  value={bulkEmpId}
                  onChange={(e) => setBulkEmpId(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                >
                  <option value="">-- اختر الموظف --</option>
                  {employees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.fullName} ({emp.department})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="block text-xs font-bold mb-1">الخزنة المستلمة *</label>
              <select
                required
                value={bulkAccId}
                onChange={(e) => setBulkAccId(e.target.value)}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
              >
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} (الرصيد: {a.balance.toLocaleString()})
                  </option>
                ))}
              </select>
            </div>

            <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 p-3 text-xs">
              {(() => {
                const targetRows = items.filter(
                  (r) =>
                    Number(r.remainingAmount) > 0 &&
                    (bulkScope === "all" || String(r.employeeId) === bulkEmpId),
                );
                const total = targetRows.reduce((s, r) => s + Number(r.remainingAmount || 0), 0);
                return (
                  <div className="flex justify-between font-bold text-emerald-800 dark:text-emerald-300">
                    <span>السلفيات المستحقة ({targetRows.length}):</span>
                    <span>{total.toLocaleString()} ج.م</span>
                  </div>
                );
              })()}
            </div>

            <div>
              <label className="block text-xs font-bold mb-1">تاريخ التحصيل</label>
              <input
                type="date"
                value={bulkDate}
                onChange={(e) => setBulkDate(e.target.value)}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
              />
            </div>

            <div>
              <label className="block text-xs font-bold mb-1">ملاحظات</label>
              <input
                type="text"
                value={bulkNotes}
                onChange={(e) => setBulkNotes(e.target.value)}
                placeholder="مثال: تسوية رواتب الشهر..."
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowBulkRepay(false)}
                className="px-4 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 text-xs font-bold"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={bulkSaving}
                className="px-5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-black disabled:opacity-60"
              >
                {bulkSaving ? "جاري التحصيل..." : "تأكيد التحصيل للخزنة"}
              </button>
            </div>
          </form>
        </div>
      )}
    </main>
  );
}

export default function AdvancesPage() {
  return (
    <Suspense fallback={<main className="p-6"><LoadingSkeleton rows={8} /></main>}>
      <AdvancesPageContent />
    </Suspense>
  );
}

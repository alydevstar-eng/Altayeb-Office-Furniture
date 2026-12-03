"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { AlertBanner } from "@/components/AlertBanner";
import { ConfirmDeleteModal } from "@/components/ConfirmDeleteModal";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import { SearchableSelect } from "@/components/SearchableSelect";
import {
  API_URL,
  clearStoredAuth,
  type Employee,
  getStoredEmployee,
  getStoredToken,
} from "@/lib/api";

interface InvoiceSummary {
  id: number;
  invoiceNumber: string;
  customerName: string;
  customerPhone: string | null;
  invoiceDate: string;
  deliveryDate: string | null;
  status: string;
  totalAmount: number;
  paidAmount: number;
  remainingAmount: number;
}

const STATUS_BADGES: Record<string, { label: string; cls: string }> = {
  draft: {
    label: "مسودة",
    cls: "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300",
  },
  confirmed: {
    label: "مؤكدة",
    cls: "bg-sky-100 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300",
  },
  partially_paid: {
    label: "مدفوعة جزئياً",
    cls: "bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300",
  },
  paid: {
    label: "مدفوعة بالكامل",
    cls: "bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300",
  },
  delivered: {
    label: "تم التسليم",
    cls: "bg-purple-100 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300",
  },
  cancelled: {
    label: "ملغاة",
    cls: "bg-red-100 dark:bg-red-950/60 text-red-700 dark:text-red-300",
  },
};

function EmployeeInvoicesContent() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [me, setMe] = useState<Employee | null>(null);
  const [employee, setEmployee] = useState<Employee | null>(null);
  const [invoices, setInvoices] = useState<InvoiceSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [error, setError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<InvoiceSummary | null>(null);
  const [deleting, setDeleting] = useState(false);

  const canMutate = me?.roleKey === "gm" || me?.roleKey === "sales_manager";

  const load = useCallback(async () => {
    const token = getStoredToken();
    const user = getStoredEmployee();
    if (!token || !user) {
      router.replace("/login");
      return;
    }
    setMe(user);
    setLoading(true);
    setError(null);
    try {
      const [empRes, invRes] = await Promise.all([
        fetch(`${API_URL}/api/employees/${params.id}`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
        fetch(`${API_URL}/api/invoices?employeeId=${params.id}`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
      ]);
      if (empRes.status === 401) {
        clearStoredAuth();
        router.replace("/login");
        return;
      }
      if (!empRes.ok) throw new Error("تعذر تحميل بيانات الموظف");
      setEmployee(await empRes.json());
      if (invRes.ok) {
        setInvoices(await invRes.json());
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطأ في التحميل");
    } finally {
      setLoading(false);
    }
  }, [params.id, router]);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return invoices.filter((inv) => {
      if (statusFilter !== "all" && inv.status !== statusFilter) return false;
      if (!q) return true;
      return (
        inv.invoiceNumber.toLowerCase().includes(q) ||
        inv.customerName.toLowerCase().includes(q) ||
        (inv.customerPhone || "").toLowerCase().includes(q)
      );
    });
  }, [invoices, search, statusFilter]);

  const totals = useMemo(() => {
    return filtered.reduce(
      (acc, i) => {
        if (i.status !== "cancelled") {
          acc.total += Number(i.totalAmount || 0);
          acc.paid += Number(i.paidAmount || 0);
          acc.remaining += Number(i.remainingAmount || 0);
        }
        return acc;
      },
      { total: 0, paid: 0, remaining: 0 },
    );
  }, [filtered]);

  async function handleDelete() {
    const token = getStoredToken();
    if (!token || !deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fetch(`${API_URL}/api/invoices/${deleteTarget.id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error("فشل حذف الفاتورة");
      setDeleteTarget(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "فشل حذف الفاتورة");
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  }

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black text-slate-900 dark:text-white">
            🧾 فواتير الموظف: {employee?.fullName || "..."}
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
            {employee?.role}
            {employee?.employeeCode && ` • ${employee.employeeCode}`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={`/hr/employees/${params.id}`}
            className="px-4 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs font-bold"
          >
            ← ملف الموظف
          </Link>
          {canMutate && (
            <Link
              href="/crm/invoices/new"
              className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black"
            >
              ➕ فاتورة جديدة
            </Link>
          )}
        </div>
      </div>

      <AlertBanner type="error" message={error} onDismiss={() => setError(null)} />

      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="text-xs text-slate-400">عدد الفواتير</div>
          <div className="text-2xl font-black text-slate-900 dark:text-white mt-1">
            {filtered.length}
          </div>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="text-xs text-slate-400">إجمالي المبيعات</div>
          <div className="text-xl sm:text-2xl font-black text-sky-600 dark:text-sky-400 mt-1">
            {totals.total.toLocaleString()} ج.م
          </div>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="text-xs text-slate-400">المقدم والمحصّل</div>
          <div className="text-xl sm:text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-1">
            {totals.paid.toLocaleString()} ج.م
          </div>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="text-xs text-slate-400">المتبقي</div>
          <div className="text-xl sm:text-2xl font-black text-amber-600 dark:text-amber-400 mt-1">
            {totals.remaining.toLocaleString()} ج.م
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="🔍 ابحث برقم الفاتورة أو اسم العميل..."
          className="px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-white"
        />
        <SearchableSelect
          value={statusFilter}
          onChange={setStatusFilter}
          options={[
            { value: "all", label: "جميع الحالات" },
            ...Object.entries(STATUS_BADGES).map(([k, v]) => ({
              value: k,
              label: v.label,
            })),
          ]}
          placeholder="فلترة بالحالة..."
        />
      </div>

      {loading ? (
        <LoadingSkeleton rows={4} />
      ) : filtered.length === 0 ? (
        <div className="p-10 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center text-sm text-slate-500">
          لا توجد فواتير مطابقة لهذا الموظف.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((inv) => {
            const st = STATUS_BADGES[inv.status] || STATUS_BADGES.confirmed;
            return (
              <div
                key={inv.id}
                className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs flex flex-col justify-between gap-4"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-black text-sky-600 dark:text-sky-400">
                      {inv.invoiceNumber}
                    </span>
                    <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${st.cls}`}>
                      {st.label}
                    </span>
                  </div>
                  <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
                    {inv.customerName}
                  </h2>
                  <div className="text-xs text-slate-500">
                    📅 {inv.invoiceDate}
                  </div>
                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800 grid grid-cols-3 gap-2 text-xs">
                    <div>
                      <div className="text-slate-400 text-[11px]">الإجمالي</div>
                      <div className="font-black text-slate-900 dark:text-white">
                        {inv.totalAmount.toLocaleString()}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-400 text-[11px]">المقدم</div>
                      <div className="font-black text-emerald-600">
                        {inv.paidAmount.toLocaleString()}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-400 text-[11px]">الباقي</div>
                      <div className="font-black text-amber-600">
                        {inv.remainingAmount.toLocaleString()}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                  <Link
                    href={`/crm/invoices/${inv.id}`}
                    className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-xl bg-slate-900 dark:bg-slate-800 text-white text-xs font-bold"
                  >
                    <span>👁️</span>
                    <span>معاينة وطباعة</span>
                  </Link>
                  {canMutate && (
                    <div className="flex items-center gap-1.5">
                      <Link
                        href={`/crm/invoices/${inv.id}/edit`}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 text-xs font-bold"
                      >
                        <span>✏️</span>
                        <span>تعديل</span>
                      </Link>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(inv)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400 text-xs font-bold"
                      >
                        <span>🗑️</span>
                        <span>حذف</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <ConfirmDeleteModal
        open={Boolean(deleteTarget)}
        title="تأكيد حذف الفاتورة"
        message={`هل أنت متأكد من حذف الفاتورة "${deleteTarget?.invoiceNumber}"؟`}
        loading={deleting}
        onConfirm={() => void handleDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </main>
  );
}

export default function EmployeeInvoicesPage() {
  return (
    <Suspense
      fallback={
        <main className="max-w-7xl mx-auto px-4 py-16 text-center text-sm text-slate-500">
          جاري التحميل...
        </main>
      }
    >
      <EmployeeInvoicesContent />
    </Suspense>
  );
}

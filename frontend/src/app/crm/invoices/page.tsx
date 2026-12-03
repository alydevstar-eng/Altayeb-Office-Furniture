"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertBanner } from "@/components/AlertBanner";
import { ConfirmDeleteModal } from "@/components/ConfirmDeleteModal";
import { EmptyState } from "@/components/EmptyState";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import { SearchableSelect } from "@/components/SearchableSelect";
import { InvoiceStatusBadge } from "@/components/StatusBadge";
import { toast } from "@/components/Toast";
import { ViewToggle, type ViewMode } from "@/components/ViewToggle";
import {
  API_URL,
  clearStoredAuth,
  type Employee,
  getStoredEmployee,
  getStoredToken,
} from "@/lib/api";
import { exportToExcelCsv } from "@/lib/export";

interface InvoiceSummary {
  id: number;
  invoiceNumber: string;
  customerName: string;
  customerPhone: string | null;
  employeeName: string | null;
  invoiceDate: string;
  deliveryDate: string | null;
  status: string;
  totalAmount: number;
  paidAmount: number;
  remainingAmount: number;
  itemsCount: number;
  currency?: "EGP" | "USD";
  rateSnapshot?: number | null;
  totalAmountEgp?: number | null;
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

export default function InvoicesPage() {
  const router = useRouter();
  const [me, setMe] = useState<Employee | null>(null);
  const [invoices, setInvoices] = useState<InvoiceSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [currencyFilter, setCurrencyFilter] = useState<"all" | "EGP" | "USD">("all");
  const [error, setError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<InvoiceSummary | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [viewMode, setViewMode] = useState<ViewMode>("grid");

  const canDelete = me?.roleKey === "gm" || me?.roleKey === "sales_manager";

  const load = useCallback(async () => {
    const token = getStoredToken();
    const user = getStoredEmployee();
    if (!token || !user) {
      router.replace("/login");
      return;
    }
    if (!["sales", "sales_manager", "gm"].includes(user.roleKey)) {
      router.replace("/workspace");
      return;
    }
    setMe(user);
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`${API_URL}/api/invoices`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) {
        clearStoredAuth();
        router.replace("/login");
        return;
      }
      if (!res.ok) throw new Error("تعذر تحميل الفواتير");
      setInvoices(await res.json());
    } catch (err) {
      setError(err instanceof Error ? err.message : "تعذر تحميل الفواتير");
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return invoices.filter((inv) => {
      if (statusFilter !== "all" && inv.status !== statusFilter) return false;
      const cur = inv.currency || "EGP";
      if (currencyFilter !== "all" && cur !== currencyFilter) return false;
      if (!q) return true;
      return (
        inv.invoiceNumber.toLowerCase().includes(q) ||
        inv.customerName.toLowerCase().includes(q) ||
        (inv.customerPhone || "").toLowerCase().includes(q)
      );
    });
  }, [invoices, search, statusFilter, currencyFilter]);

  const totals = useMemo(() => {
    return filtered.reduce(
      (acc, i) => {
        if (i.status !== "cancelled") {
          if (i.currency === "USD") {
            acc.usd.count += 1;
            acc.usd.total += Number(i.totalAmount || 0);
            acc.usd.paid += Number(i.paidAmount || 0);
            acc.usd.remaining += Number(i.remainingAmount || 0);
          } else {
            acc.egp.count += 1;
            acc.egp.total += Number(i.totalAmount || 0);
            acc.egp.paid += Number(i.paidAmount || 0);
            acc.egp.remaining += Number(i.remainingAmount || 0);
          }
        }
        return acc;
      },
      {
        egp: { count: 0, total: 0, paid: 0, remaining: 0 },
        usd: { count: 0, total: 0, paid: 0, remaining: 0 },
      },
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
      toast(`تم حذف الفاتورة بنجاح`, "success");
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
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-slate-900 via-slate-900 to-sky-950 text-white p-6 sm:p-8 shadow-lg border border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-2">
          <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-bold bg-sky-500/15 text-sky-300 border border-sky-500/30">
            <span>🧾</span>
            <span>قسم المبيعات — نظام الفواتير</span>
          </span>
          <h1 className="text-2xl sm:text-3xl font-black">
            فواتير المبيعات والأطقم
          </h1>
          <p className="text-xs sm:text-sm text-slate-300">
            إصدار فواتير احترافية تشمل المنتجات والأطقم، الخصومات، الضريبة، التوصيل، المقدم والباقي، والطباعة الفورية.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 self-start lg:self-auto">
          <button
            type="button"
            disabled={filtered.length === 0}
            onClick={() =>
              exportToExcelCsv(
                `invoices-${new Date().toISOString().slice(0, 10)}`,
                [
                  "رقم الفاتورة",
                  "العميل",
                  "الهاتف",
                  "مسؤول المبيعات",
                  "التاريخ",
                  "الحالة",
                  "العملة",
                  "الإجمالي",
                  "المدفوع",
                  "المتبقي",
                  "المعادل (ج.م)",
                  "عدد البنود",
                ],
                filtered.map((inv) => [
                  inv.invoiceNumber,
                  inv.customerName,
                  inv.customerPhone || "",
                  inv.employeeName || "",
                  inv.invoiceDate?.slice(0, 10) || "",
                  STATUS_BADGES[inv.status]?.label || inv.status,
                  inv.currency || "EGP",
                  inv.totalAmount,
                  inv.paidAmount,
                  inv.remainingAmount,
                  inv.currency === "USD" && inv.totalAmountEgp ? inv.totalAmountEgp : inv.totalAmount,
                  inv.itemsCount,
                ]),
              )
            }
            className="px-4 py-3 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs sm:text-sm font-bold border border-white/15 transition disabled:opacity-40"
          >
            📥 تصدير Excel
          </button>
          <Link
            href="/crm/invoices/new"
            className="px-5 py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs sm:text-sm font-black shadow-md transition"
          >
            ➕ إصدار فاتورة جديدة
          </Link>
        </div>
      </section>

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
            {totals.egp.total.toLocaleString()} ج.م
          </div>
          {totals.usd.count > 0 && (
            <div className="text-xs font-black text-emerald-600 dark:text-emerald-400 mt-1">
              🇺🇸 {totals.usd.total.toLocaleString()} $ ({totals.usd.count})
            </div>
          )}
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="text-xs text-slate-400">إجمالي المقدم والمحصّل</div>
          <div className="text-xl sm:text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-1">
            {totals.egp.paid.toLocaleString()} ج.م
          </div>
          {totals.usd.count > 0 && (
            <div className="text-xs font-black text-emerald-600 dark:text-emerald-400 mt-1">
              🇺🇸 {totals.usd.paid.toLocaleString()} $
            </div>
          )}
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="text-xs text-slate-400">إجمالي المتبقي</div>
          <div className="text-xl sm:text-2xl font-black text-amber-600 dark:text-amber-400 mt-1">
            {totals.egp.remaining.toLocaleString()} ج.م
          </div>
          {totals.usd.count > 0 && (
            <div className="text-xs font-black text-amber-600 dark:text-amber-400 mt-1">
              🇺🇸 {totals.usd.remaining.toLocaleString()} $
            </div>
          )}
        </div>
      </section>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="🔍 ابحث برقم الفاتورة أو اسم العميل أو الهاتف..."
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
        <select
          value={currencyFilter}
          onChange={(e) => setCurrencyFilter(e.target.value as "all" | "EGP" | "USD")}
          className="px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-bold text-slate-900 dark:text-white"
        >
          <option value="all">كل العملات (جنيه + دولار)</option>
          <option value="EGP">🇪🇬 جنيه مصري فقط</option>
          <option value="USD">🇺🇸 دولار أمريكي فقط</option>
        </select>
      </div>
      <div className="flex justify-end">
        <ViewToggle value={viewMode} onChange={setViewMode} />
      </div>

      {loading ? (
        <LoadingSkeleton rows={5} />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon="🧾"
          title="لا توجد فواتير مطابقة"
          description="جرب تغيير فلاتر البحث أو الحالة"
          actions={[]}
        />
      ) : viewMode === "table" ? (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 overflow-x-auto bg-white dark:bg-slate-900">
          <table className="w-full text-xs text-right">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                <th className="px-3 py-3 font-bold">رقم الفاتورة</th>
                <th className="px-3 py-3 font-bold">العميل</th>
                <th className="px-3 py-3 font-bold">المبيعات</th>
                <th className="px-3 py-3 font-bold">التاريخ</th>
                <th className="px-3 py-3 font-bold">الحالة</th>
                <th className="px-3 py-3 font-bold">الإجمالي</th>
                <th className="px-3 py-3 font-bold">المدفوع</th>
                <th className="px-3 py-3 font-bold">الباقي</th>
                <th className="px-3 py-3 font-bold text-left">إجراءات</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((inv) => {
                const cur = inv.currency === "USD" ? "$" : "ج.م";
                return (
                  <tr key={inv.id} className="border-b border-slate-100 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition">
                    <td className="px-3 py-2.5 font-mono font-black text-sky-600 dark:text-sky-400">{inv.invoiceNumber}</td>
                    <td className="px-3 py-2.5 font-semibold text-slate-900 dark:text-white">{inv.customerName}</td>
                    <td className="px-3 py-2.5 text-slate-500 dark:text-slate-400">{inv.employeeName || "—"}</td>
                    <td className="px-3 py-2.5 text-slate-500 dark:text-slate-400">{inv.invoiceDate?.slice(0,10)}</td>
                    <td className="px-3 py-2.5"><InvoiceStatusBadge status={inv.status} /></td>
                    <td className="px-3 py-2.5 font-black text-slate-900 dark:text-white">{inv.totalAmount.toLocaleString()} {cur}</td>
                    <td className="px-3 py-2.5 font-black text-emerald-600">{inv.paidAmount.toLocaleString()} {cur}</td>
                    <td className="px-3 py-2.5 font-black text-amber-600">{inv.remainingAmount.toLocaleString()} {cur}</td>
                    <td className="px-3 py-2.5 text-left">
                      <div className="inline-flex items-center gap-1">
                        <Link href={`/crm/invoices/${inv.id}`} className="px-2 py-1 rounded-lg bg-slate-900 dark:bg-slate-700 text-white text-[10px] font-bold hover:bg-slate-700 transition">معاينة</Link>
                        <Link href={`/crm/invoices/${inv.id}/edit`} className="px-2 py-1 rounded-lg bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 text-[10px] font-bold hover:bg-amber-100 transition">تعديل</Link>
                        {canDelete && (
                          <button type="button" onClick={() => setDeleteTarget(inv)} className="px-2 py-1 rounded-lg bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400 text-[10px] font-bold hover:bg-red-100 transition">حذف</button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : viewMode === "list" ? (
        <div className="space-y-2">
          {filtered.map((inv) => {
            const cur = inv.currency === "USD" ? "$" : "ج.م";
            return (
              <div key={inv.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-sky-400/70 transition">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="font-mono text-xs font-black text-sky-600 dark:text-sky-400 shrink-0">{inv.invoiceNumber}</span>
                  <div className="min-w-0">
                    <p className="font-bold text-sm text-slate-900 dark:text-white truncate">{inv.customerName}</p>
                    <p className="text-[11px] text-slate-400">{inv.invoiceDate?.slice(0,10)} {inv.employeeName ? `· ${inv.employeeName}` : ""}</p>
                  </div>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <InvoiceStatusBadge status={inv.status} />
                  {inv.currency === "USD" && <span className="text-[10px] font-bold bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400 px-1.5 py-0.5 rounded-full">USD</span>}
                  <div className="text-xs text-right">
                    <div className="font-black text-slate-900 dark:text-white">{inv.totalAmount.toLocaleString()} {cur}</div>
                    <div className="text-amber-600 font-bold">متبقي: {inv.remainingAmount.toLocaleString()} {cur}</div>
                  </div>
                  <div className="flex items-center gap-1">
                    <Link href={`/crm/invoices/${inv.id}`} className="px-2.5 py-1.5 rounded-xl bg-slate-900 dark:bg-slate-700 text-white text-xs font-bold hover:bg-slate-700 transition">معاينة</Link>
                    <Link href={`/crm/invoices/${inv.id}/edit`} className="px-2.5 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 text-xs font-bold hover:bg-amber-100 transition">تعديل</Link>
                    {canDelete && (
                      <button type="button" onClick={() => setDeleteTarget(inv)} className="px-2.5 py-1.5 rounded-xl bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400 text-xs font-bold hover:bg-red-100 transition">🗑️</button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((inv) => {
            return (
              <div
                key={inv.id}
                className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs flex flex-col justify-between gap-4 hover:border-sky-400/70 transition"
              >
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-black text-sky-600 dark:text-sky-400">
                      {inv.invoiceNumber}
                    </span>
                    <div className="flex items-center gap-1.5">
                      {inv.currency === "USD" && (
                        <span className="text-[10px] font-bold bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400 px-1.5 py-0.5 rounded-full">
                          🇺🇸 USD
                        </span>
                      )}
                      <InvoiceStatusBadge status={inv.status} />
                    </div>
                  </div>
                  <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
                    {inv.customerName}
                  </h2>
                  <div className="text-xs text-slate-500 dark:text-slate-400 space-y-0.5">
                    <div>📅 تاريخ الفاتورة: {inv.invoiceDate}</div>
                    {inv.deliveryDate && (
                      <div>🚚 التوصيل: {inv.deliveryDate}</div>
                    )}
                    {inv.employeeName && (
                      <div>👤 المبيعات: {inv.employeeName}</div>
                    )}
                  </div>
                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800 grid grid-cols-3 gap-2 text-xs">
                    <div>
                      <div className="text-slate-400 text-[11px]">الإجمالي</div>
                      <div className="font-black text-slate-900 dark:text-white">
                        {inv.totalAmount.toLocaleString()}
                        {" "}{inv.currency === "USD" ? "$" : "ج.م"}
                      </div>
                      {inv.currency === "USD" && inv.totalAmountEgp && (
                        <div className="text-[10px] text-slate-400">
                          ≈ {inv.totalAmountEgp.toLocaleString()} ج.م
                        </div>
                      )}
                    </div>
                    <div>
                      <div className="text-slate-400 text-[11px]">المقدم</div>
                      <div className="font-black text-emerald-600">
                        {inv.paidAmount.toLocaleString()}
                        {" "}{inv.currency === "USD" ? "$" : "ج.م"}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-400 text-[11px]">الباقي</div>
                      <div className="font-black text-amber-600">
                        {inv.remainingAmount.toLocaleString()}
                        {" "}{inv.currency === "USD" ? "$" : "ج.م"}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                  <Link
                    href={`/crm/invoices/${inv.id}`}
                    className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-xl bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 text-white text-xs font-bold transition"
                  >
                    <span>👁️</span>
                    <span>معاينة وطباعة</span>
                  </Link>
                  <div className="flex items-center gap-1.5">
                    <Link
                      href={`/crm/invoices/${inv.id}/edit`}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/50 hover:bg-amber-100 text-amber-700 dark:text-amber-300 text-xs font-bold transition"
                    >
                      <span>✏️</span>
                      <span>تعديل</span>
                    </Link>
                    {canDelete && (
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(inv)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-red-50 dark:bg-red-950/40 hover:bg-red-100 text-red-600 dark:text-red-400 text-xs font-bold transition"
                      >
                        <span>🗑️</span>
                        <span>حذف</span>
                      </button>
                    )}
                  </div>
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

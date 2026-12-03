"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertBanner } from "@/components/AlertBanner";
import { ConfirmDeleteModal } from "@/components/ConfirmDeleteModal";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import { ViewToggle, type ViewMode } from "@/components/ViewToggle";
import {
  API_URL,
  clearStoredAuth,
  type Employee,
  getStoredEmployee,
  getStoredToken,
} from "@/lib/api";
import { exportToExcelCsv } from "@/lib/export";

interface QuotationSummary {
  id: number;
  quotationNumber: string;
  customerName: string;
  customerPhone: string | null;
  employeeName: string | null;
  quotationDate: string;
  validUntil: string | null;
  status: string;
  totalAmount: number;
  convertedInvoiceId: number | null;
  convertedInvoiceNumber: string | null;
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
  sent: {
    label: "مرسل للعميل",
    cls: "bg-sky-100 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300",
  },
  approved: {
    label: "موافق عليه",
    cls: "bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300",
  },
  converted: {
    label: "محول لفاتورة",
    cls: "bg-purple-100 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300",
  },
  rejected: {
    label: "مرفوض",
    cls: "bg-red-100 dark:bg-red-950/60 text-red-700 dark:text-red-300",
  },
  expired: {
    label: "منتهي الصلاحية",
    cls: "bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300",
  },
};

export default function QuotationsPage() {
  const router = useRouter();
  const [me, setMe] = useState<Employee | null>(null);
  const [quotations, setQuotations] = useState<QuotationSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [currencyFilter, setCurrencyFilter] = useState<"all" | "EGP" | "USD">("all");
  const [error, setError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<QuotationSummary | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [viewMode, setViewMode] = useState<ViewMode>("table");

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
      const res = await fetch(`${API_URL}/api/quotations`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) {
        clearStoredAuth();
        router.replace("/login");
        return;
      }
      if (!res.ok) throw new Error("تعذر تحميل عروض الأسعار");
      setQuotations(await res.json());
    } catch (err) {
      setError(err instanceof Error ? err.message : "تعذر تحميل عروض الأسعار");
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return quotations.filter((qt) => {
      if (statusFilter !== "all" && qt.status !== statusFilter) return false;
      const cur = qt.currency || "EGP";
      if (currencyFilter !== "all" && cur !== currencyFilter) return false;
      if (!q) return true;
      return (
        qt.quotationNumber.toLowerCase().includes(q) ||
        qt.customerName.toLowerCase().includes(q) ||
        (qt.customerPhone || "").toLowerCase().includes(q)
      );
    });
  }, [quotations, search, statusFilter, currencyFilter]);

  async function handleDelete() {
    const token = getStoredToken();
    if (!token || !deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fetch(`${API_URL}/api/quotations/${deleteTarget.id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error("فشل حذف عرض السعر");
      setDeleteTarget(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "فشل حذف عرض السعر");
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  }

  const egpValue = filtered
    .filter((q) => (q.currency || "EGP") === "EGP")
    .reduce((s, q) => s + q.totalAmount, 0);
  const usdFiltered = filtered.filter((q) => q.currency === "USD");
  const usdValue = usdFiltered.reduce((s, q) => s + q.totalAmount, 0);
  const convertedCount = filtered.filter((q) => q.status === "converted").length;

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-6">
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-slate-900 via-slate-900 to-indigo-950 text-white p-6 sm:p-8 shadow-lg border border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-2">
          <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-bold bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
            <span>📋</span>
            <span>عروض الأسعار والتحويل السريع</span>
          </span>
          <h1 className="text-2xl sm:text-3xl font-black">عروض الأسعار الرسمية</h1>
          <p className="text-xs sm:text-sm text-slate-300">
            إصدار عروض أسعار احترافية بصلاحية محددة وتحويلها بضغطة زر إلى فواتير مبيعات مع خصم المخزون.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 self-start lg:self-auto">
          <button
            type="button"
            disabled={filtered.length === 0}
            onClick={() =>
              exportToExcelCsv(
                `quotations-${new Date().toISOString().slice(0, 10)}`,
                [
                  "رقم عرض السعر",
                  "العميل",
                  "الهاتف",
                  "المسؤول",
                  "تاريخ العرض",
                  "صالح حتى",
                  "الحالة",
                  "العملة",
                  "الإجمالي",
                  "المعادل (ج.م)",
                  "الفاتورة المحولة",
                ],
                filtered.map((q) => [
                  q.quotationNumber,
                  q.customerName,
                  q.customerPhone || "",
                  q.employeeName || "",
                  q.quotationDate?.slice(0, 10) || "",
                  q.validUntil?.slice(0, 10) || "",
                  STATUS_BADGES[q.status]?.label || q.status,
                  q.currency || "EGP",
                  q.totalAmount,
                  q.currency === "USD" && q.totalAmountEgp ? q.totalAmountEgp : q.totalAmount,
                  q.convertedInvoiceNumber || "",
                ]),
              )
            }
            className="px-4 py-3 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs sm:text-sm font-bold border border-white/15 transition disabled:opacity-40"
          >
            📥 تصدير Excel
          </button>
          <Link
            href="/crm/quotations/new"
            className="px-5 py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs sm:text-sm font-black shadow-md transition"
          >
            ➕ إصدار عرض سعر جديد
          </Link>
        </div>
      </section>

      <AlertBanner type="error" message={error} onDismiss={() => setError(null)} />

      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="text-xs text-slate-400">عدد العروض</div>
          <div className="text-2xl font-black text-slate-900 dark:text-white mt-1">
            {filtered.length}
          </div>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="text-xs text-slate-400">إجمالي قيمة العروض</div>
          <div className="text-xl sm:text-2xl font-black text-indigo-600 dark:text-indigo-400 mt-1">
            {egpValue.toLocaleString("en-US")} ج.م
          </div>
          {usdFiltered.length > 0 && (
            <div className="text-xs font-black text-emerald-600 dark:text-emerald-400 mt-1">
              🇺🇸 {usdValue.toLocaleString("en-US")} $ ({usdFiltered.length})
            </div>
          )}
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="text-xs text-slate-400">تم تحويلها لفواتير</div>
          <div className="text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-1">
            {convertedCount}
          </div>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="text-xs text-slate-400">نسبة التحويل</div>
          <div className="text-2xl font-black text-amber-600 dark:text-amber-400 mt-1">
            {filtered.length > 0 ? Math.round((convertedCount / filtered.length) * 100) : 0}%
          </div>
        </div>
      </section>

      <section className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row gap-3">
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="بحث برقم العرض أو اسم العميل أو الهاتف..."
          className="flex-1 px-4 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs sm:text-sm"
        />
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-4 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs sm:text-sm font-bold"
        >
          <option value="all">كل الحالات</option>
          <option value="draft">مسودة</option>
          <option value="sent">مرسل للعميل</option>
          <option value="approved">موافق عليه</option>
          <option value="converted">محول لفاتورة</option>
          <option value="expired">منتهي الصلاحية</option>
          <option value="rejected">مرفوض</option>
        </select>
        <select
          value={currencyFilter}
          onChange={(e) => setCurrencyFilter(e.target.value as "all" | "EGP" | "USD")}
          className="px-4 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs sm:text-sm font-bold"
        >
          <option value="all">كل العملات</option>
          <option value="EGP">🇪🇬 جنيه مصري</option>
          <option value="USD">🇺🇸 دولار أمريكي</option>
        </select>
        <ViewToggle value={viewMode} onChange={setViewMode} />
      </section>

      {loading ? (
        <LoadingSkeleton rows={5} />
      ) : filtered.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-12 text-center text-sm text-slate-500">
          لا توجد عروض أسعار مطابقة للبحث.
        </div>
      ) : viewMode === "grid" ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((qt) => {
            const badge = STATUS_BADGES[qt.status] || STATUS_BADGES.draft;
            const cur = qt.currency === "USD" ? "$" : "ج.م";
            return (
              <div key={qt.id} className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xs flex flex-col justify-between gap-4 hover:border-indigo-400/70 transition">
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-black text-indigo-600 dark:text-indigo-400">{qt.quotationNumber}</span>
                    <div className="flex items-center gap-1.5">
                      {qt.currency === "USD" && <span className="text-[10px] font-bold bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400 px-1.5 py-0.5 rounded-full">🇺🇸 USD</span>}
                      <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${badge.cls}`}>{badge.label}</span>
                    </div>
                  </div>
                  <h2 className="font-extrabold text-slate-900 dark:text-white">{qt.customerName}</h2>
                  <div className="text-xs text-slate-500">📅 {qt.quotationDate?.slice(0,10)} {qt.validUntil ? `· صالح حتى: ${qt.validUntil.slice(0,10)}` : ""}</div>
                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                    <div className="font-black text-slate-900 dark:text-white">{qt.totalAmount.toLocaleString()} {cur}</div>
                    {qt.currency === "USD" && qt.totalAmountEgp && <div className="text-[11px] text-slate-400">≈ {qt.totalAmountEgp.toLocaleString()} ج.م</div>}
                  </div>
                </div>
                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap gap-1.5">
                  <Link href={`/crm/quotations/${qt.id}`} className="px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 text-xs font-bold">عرض / تحويل</Link>
                  {qt.status !== "converted" && <Link href={`/crm/quotations/${qt.id}/edit`} className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-bold">تعديل</Link>}
                  {canDelete && qt.status !== "converted" && <button type="button" onClick={() => setDeleteTarget(qt)} className="px-2.5 py-1.5 rounded-lg bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400 text-xs font-bold">حذف</button>}
                </div>
              </div>
            );
          })}
        </div>
      ) : viewMode === "list" ? (
        <div className="space-y-2">
          {filtered.map((qt) => {
            const badge = STATUS_BADGES[qt.status] || STATUS_BADGES.draft;
            const cur = qt.currency === "USD" ? "$" : "ج.م";
            return (
              <div key={qt.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-indigo-400/70 transition">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="font-mono text-xs font-black text-indigo-600 dark:text-indigo-400 shrink-0">{qt.quotationNumber}</span>
                  <div className="min-w-0">
                    <p className="font-bold text-sm text-slate-900 dark:text-white truncate">{qt.customerName}</p>
                    <p className="text-[11px] text-slate-400">{qt.quotationDate?.slice(0,10)}</p>
                  </div>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${badge.cls}`}>{badge.label}</span>
                  <div className="font-black text-sm text-slate-900 dark:text-white">{qt.totalAmount.toLocaleString()} {cur}</div>
                  <div className="flex gap-1">
                    <Link href={`/crm/quotations/${qt.id}`} className="px-2.5 py-1.5 rounded-xl bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 text-xs font-bold">عرض</Link>
                    {qt.status !== "converted" && <Link href={`/crm/quotations/${qt.id}/edit`} className="px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-bold">تعديل</Link>}
                    {canDelete && qt.status !== "converted" && <button type="button" onClick={() => setDeleteTarget(qt)} className="px-2.5 py-1.5 rounded-xl bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400 text-xs font-bold">🗑️</button>}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 overflow-x-auto shadow-xs">
          <table className="w-full text-right text-xs sm:text-sm">
            <thead className="bg-slate-50 dark:bg-slate-800/70 text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="p-4">رقم العرض</th>
                <th className="p-4">العميل</th>
                <th className="p-4">التاريخ</th>
                <th className="p-4">صالح حتى</th>
                <th className="p-4">الحالة</th>
                <th className="p-4">الإجمالي</th>
                <th className="p-4">الإجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filtered.map((qt) => {
                const badge = STATUS_BADGES[qt.status] || STATUS_BADGES.draft;
                return (
                  <tr
                    key={qt.id}
                    className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition"
                  >
                    <td className="p-4 font-mono font-bold text-slate-900 dark:text-white">
                      <Link href={`/crm/quotations/${qt.id}`} className="hover:text-amber-500">
                        {qt.quotationNumber}
                      </Link>
                      {qt.currency === "USD" && (
                        <span className="mr-1.5 text-[10px] font-bold bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400 px-1.5 py-0.5 rounded-full">
                          🇺🇸 USD
                        </span>
                      )}
                    </td>
                    <td className="p-4">
                      <div className="font-bold text-slate-900 dark:text-white">
                        {qt.customerName}
                      </div>
                      {qt.customerPhone && (
                        <div className="text-[11px] text-slate-400">{qt.customerPhone}</div>
                      )}
                    </td>
                    <td className="p-4 text-slate-600 dark:text-slate-300">
                      {qt.quotationDate?.slice(0, 10)}
                    </td>
                    <td className="p-4 text-slate-600 dark:text-slate-300">
                      {qt.validUntil?.slice(0, 10) || "—"}
                    </td>
                    <td className="p-4">
                      <span className={`px-2.5 py-1 rounded-full text-[11px] font-bold ${badge.cls}`}>
                        {badge.label}
                      </span>
                      {qt.convertedInvoiceId && (
                        <div className="mt-1">
                          <Link
                            href={`/crm/invoices/${qt.convertedInvoiceId}`}
                            className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 hover:underline"
                          >
                            🧾 {qt.convertedInvoiceNumber}
                          </Link>
                        </div>
                      )}
                    </td>
                    <td className="p-4 font-black text-slate-900 dark:text-white">
                      {qt.totalAmount.toLocaleString("en-US")} {qt.currency === "USD" ? "$" : "ج.م"}
                      {qt.currency === "USD" && qt.totalAmountEgp && (
                        <div className="text-[11px] font-normal text-slate-400">
                          ≈ {qt.totalAmountEgp.toLocaleString("en-US")} ج.م
                        </div>
                      )}
                    </td>
                    <td className="p-4">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Link
                          href={`/crm/quotations/${qt.id}`}
                          className="px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950 text-xs font-bold"
                        >
                          عرض / تحويل
                        </Link>
                        {qt.status !== "converted" && (
                          <Link
                            href={`/crm/quotations/${qt.id}/edit`}
                            className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-bold"
                          >
                            تعديل
                          </Link>
                        )}
                        {canDelete && qt.status !== "converted" && (
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(qt)}
                            className="px-2.5 py-1.5 rounded-lg bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400 text-xs font-bold"
                          >
                            حذف
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <ConfirmDeleteModal
        open={Boolean(deleteTarget)}
        title="حذف عرض السعر"
        message={`هل أنت متأكد من حذف عرض السعر ${deleteTarget?.quotationNumber || ""}؟`}
        loading={deleting}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </main>
  );
}

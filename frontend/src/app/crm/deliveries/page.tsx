"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertBanner } from "@/components/AlertBanner";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import { ViewToggle, type ViewMode } from "@/components/ViewToggle";
import { API_URL, clearStoredAuth, getStoredEmployee, getStoredToken } from "@/lib/api";
import { exportToExcelCsv } from "@/lib/export";

interface DeliveryAttachment {
  url: string;
  publicId?: string | null;
  caption?: string | null;
}

interface DeliveryRow {
  id: number;
  invoiceNumber: string;
  customerId: number;
  customerName: string;
  customerPhone: string | null;
  customerAddress: string | null;
  employeeName: string | null;
  warehouseName: string | null;
  invoiceDate: string;
  deliveryDate: string | null;
  status: string;
  deliveryStatus: string;
  deliveryTrackingNote: string | null;
  deliveryNotes: string | null;
  deliveryAttachments: DeliveryAttachment[];
  attachmentsCount: number;
  catalogImages?: { title: string; imageUrl: string }[];
  deliveredAt: string | null;
  deliveryUpdatedAt: string | null;
  totalAmount: number;
  remainingAmount: number;
  currency: "EGP" | "USD";
  itemsCount: number;
}

interface DeliverySummary {
  total: number;
  pending: number;
  preparing: number;
  ready: number;
  shipped: number;
  out_for_delivery: number;
  delivered: number;
  partial: number;
  postponed: number;
}

export const DELIVERY_STATUS_META: Record<
  string,
  { label: string; icon: string; badgeClass: string }
> = {
  pending: {
    label: "قيد الانتظار",
    icon: "⏳",
    badgeClass: "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300",
  },
  preparing: {
    label: "جاري التجهيز",
    icon: "🔨",
    badgeClass: "bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300",
  },
  ready: {
    label: "جاهز للتسليم",
    icon: "✅",
    badgeClass: "bg-cyan-100 dark:bg-cyan-950/60 text-cyan-700 dark:text-cyan-300",
  },
  shipped: {
    label: "تم الشحن",
    icon: "📦",
    badgeClass: "bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300",
  },
  out_for_delivery: {
    label: "خرج للتوصيل",
    icon: "🚚",
    badgeClass: "bg-sky-100 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300",
  },
  delivered: {
    label: "تم التسليم",
    icon: "🎉",
    badgeClass: "bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300",
  },
  partial: {
    label: "تسليم جزئي",
    icon: "🧩",
    badgeClass: "bg-purple-100 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300",
  },
  postponed: {
    label: "مؤجل",
    icon: "🗓️",
    badgeClass: "bg-orange-100 dark:bg-orange-950/60 text-orange-700 dark:text-orange-300",
  },
  cancelled: {
    label: "ملغي",
    icon: "✖️",
    badgeClass: "bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300",
  },
};

export default function DeliveriesPage() {
  const router = useRouter();
  const [statusFilter, setStatusFilter] = useState("");
  const [search, setSearch] = useState("");
  const [viewMode, setViewMode] = useState<ViewMode>("table");
  const [summary, setSummary] = useState<DeliverySummary | null>(null);
  const [items, setItems] = useState<DeliveryRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [updatingId, setUpdatingId] = useState<number | null>(null);

  const load = useCallback(async () => {
    const token = getStoredToken();
    const user = getStoredEmployee();
    if (!token || !user) {
      router.replace("/login");
      return;
    }
    if (!["sales", "sales_manager", "gm", "production"].includes(user.roleKey)) {
      router.replace("/workspace");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams();
      if (statusFilter) qs.set("deliveryStatus", statusFilter);
      if (search.trim()) qs.set("q", search.trim());
      const res = await fetch(`${API_URL}/api/invoices/deliveries?${qs.toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) {
        clearStoredAuth();
        router.replace("/login");
        return;
      }
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.message || "تعذر تحميل بيانات التسليمات");
      }
      const data = await res.json();
      setSummary(data.summary || null);
      setItems(Array.isArray(data.items) ? data.items : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطأ غير متوقع");
    } finally {
      setLoading(false);
    }
  }, [router, statusFilter, search]);

  useEffect(() => {
    void load();
  }, [load]);

  async function quickUpdateStatus(invoiceId: number, nextStatus: string, invoiceNumber: string) {
    const token = getStoredToken();
    if (!token) return;
    setUpdatingId(invoiceId);
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await fetch(`${API_URL}/api/invoices/${invoiceId}/delivery`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ deliveryStatus: nextStatus }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.message || "تعذر تحديث حالة التسليم");
      }
      setSuccessMsg(`تم تحديث حالة تسليم الفاتورة ${invoiceNumber} إلى "${DELIVERY_STATUS_META[nextStatus]?.label || nextStatus}"`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "تعذر التحديث");
    } finally {
      setUpdatingId(null);
    }
  }

  async function sendDeliveryWhatsApp(row: DeliveryRow) {
    const token = getStoredToken();
    if (!token || !row.customerPhone) return;
    setUpdatingId(row.id);
    setError(null);
    setSuccessMsg(null);
    try {
      const meta =
        DELIVERY_STATUS_META[row.deliveryStatus] || DELIVERY_STATUS_META.pending;
      const text = [
        `أهلاً بحضرتك أ/ ${row.customerName} 🚚`,
        `تحديث حالة تسليم طلبك (فاتورة رقم: ${row.invoiceNumber}):`,
        `📌 الحالة الحالية: ${meta.icon} ${meta.label}`,
        row.deliveryTrackingNote ? `📝 ملاحظة: ${row.deliveryTrackingNote}` : "",
        ``,
        `مع تحيات شركة الطيب للأثاث المكتبي`,
      ]
        .filter(Boolean)
        .join("\n");

      const res = await fetch(`${API_URL}/api/whatsapp/send`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          phone: row.customerPhone,
          text,
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.message || "تعذر الإرسال عبر واتساب");
      setSuccessMsg(`تم إرسال حالة التسليم للعميل (${row.customerName}) عبر واتساب.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "تعذر الإرسال عبر واتساب");
    } finally {
      setUpdatingId(null);
    }
  }

  const filterChips = useMemo(
    () => [
      { key: "", label: `الكل (${summary?.total ?? items.length})` },
      { key: "pending", label: `⏳ قيد الانتظار (${summary?.pending ?? 0})` },
      { key: "preparing", label: `🔨 جاري التجهيز (${summary?.preparing ?? 0})` },
      { key: "ready", label: `✅ جاهز للتسليم (${summary?.ready ?? 0})` },
      { key: "out_for_delivery", label: `🚚 خرج للتوصيل (${summary?.out_for_delivery ?? 0})` },
      { key: "delivered", label: `🎉 تم التسليم (${summary?.delivered ?? 0})` },
      { key: "postponed", label: `🗓️ مؤجل (${summary?.postponed ?? 0})` },
    ],
    [summary, items.length],
  );

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 text-white p-6 sm:p-8 shadow-lg border border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-2">
          <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-bold bg-sky-500/20 text-sky-300 border border-sky-500/30">
            <span>🚚</span>
            <span>قسم متابعة التسليمات وحالة الفواتير</span>
          </span>
          <h1 className="text-2xl sm:text-3xl font-black">
            متابعة التسليمات ومرفقات الفواتير
          </h1>
          <p className="text-xs sm:text-sm text-slate-300 max-w-2xl">
            تحكم كامل في مراحل تجهيز وتسليم الفواتير، مع استعراض الصور المرفقة، ملاحظات البائع والإنتاج، وسجل التحديثات الزمني.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/crm/invoices/new"
            className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black"
          >
            ➕ فاتورة جديدة
          </Link>
          <button
            type="button"
            onClick={() =>
              exportToExcelCsv(
                "deliveries-status",
                ["رقم الفاتورة", "العميل", "الهاتف", "العنوان", "تاريخ التسليم", "حالة التسليم", "الملاحظات", "المرفقات"],
                items.map((r) => [
                  r.invoiceNumber,
                  r.customerName,
                  r.customerPhone || "",
                  r.customerAddress || "",
                  r.deliveryDate || "",
                  DELIVERY_STATUS_META[r.deliveryStatus]?.label || r.deliveryStatus,
                  r.deliveryNotes || r.deliveryTrackingNote || "",
                  r.attachmentsCount,
                ]),
              )
            }
            className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold border border-white/15"
          >
            📥 تصدير Excel
          </button>
        </div>
      </section>

      {error && <AlertBanner type="error" message={error} onDismiss={() => setError(null)} />}
      {successMsg && <AlertBanner type="success" message={successMsg} onDismiss={() => setSuccessMsg(null)} />}

      {/* KPIs */}
      {summary && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {[
            { label: "قيد الانتظار", val: summary.pending, color: "text-slate-700 dark:text-slate-200" },
            { label: "جاري التجهيز", val: summary.preparing, color: "text-amber-600" },
            { label: "جاهز للتسليم", val: summary.ready, color: "text-cyan-600" },
            { label: "خرج للتوصيل", val: summary.out_for_delivery, color: "text-sky-600" },
            { label: "تم التسليم", val: summary.delivered, color: "text-emerald-600" },
            { label: "مؤجل / جزئي", val: summary.postponed + summary.partial, color: "text-orange-600" },
          ].map((k, idx) => (
            <div key={idx} className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 shadow-sm">
              <div className="text-[11px] text-slate-500">{k.label}</div>
              <div className={`text-2xl font-black mt-1 ${k.color}`}>{k.val}</div>
            </div>
          ))}
        </div>
      )}

      {/* Filter Pills + Search + ViewToggle */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {filterChips.map((c) => (
            <button
              key={c.key}
              type="button"
              onClick={() => setStatusFilter(c.key)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition ${
                statusFilter === c.key
                  ? "bg-slate-900 text-white dark:bg-amber-500 dark:text-slate-950 border-transparent"
                  : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:bg-slate-50"
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="بحث برقم الفاتورة أو العميل أو الهاتف..."
            className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs w-64"
          />
          <ViewToggle value={viewMode} onChange={setViewMode} />
        </div>
      </div>

      {loading ? (
        <LoadingSkeleton rows={6} />
      ) : viewMode === "table" ? (
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-x-auto shadow-sm">
          <table className="w-full text-xs text-right">
            <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
              <tr>
                <th className="p-3">الفاتورة</th>
                <th className="p-3">العميل / العنوان</th>
                <th className="p-3">الموعد / المخزن</th>
                <th className="p-3">الملاحظات والصور</th>
                <th className="p-3">تغيير الحالة سريعًا</th>
                <th className="p-3">إدارة ومعاينة</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {items.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-8 text-center text-slate-400">
                    لا توجد فواتير مطابقة للبحث
                  </td>
                </tr>
              ) : (
                items.map((r) => {
                  const meta = DELIVERY_STATUS_META[r.deliveryStatus] || DELIVERY_STATUS_META.pending;
                  return (
                    <tr key={r.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/30">
                      <td className="p-3">
                        <Link href={`/crm/deliveries/${r.id}`} className="font-mono font-black text-amber-600 hover:underline">
                          {r.invoiceNumber}
                        </Link>
                        <div className="text-[11px] text-slate-400">{r.itemsCount} بنود • {r.totalAmount.toLocaleString("en-US")} {r.currency === "USD" ? "$" : "ج.م"}</div>
                      </td>
                      <td className="p-3">
                        <div className="font-bold">{r.customerName}</div>
                        <div className="text-[11px] text-slate-500">
                          {r.customerPhone || "—"} {r.customerAddress ? `• ${r.customerAddress}` : ""}
                        </div>
                      </td>
                      <td className="p-3">
                        <div className="font-semibold">{r.deliveryDate || "غير محدد"}</div>
                        <div className="text-[11px] text-slate-400">{r.warehouseName || "بدون مخزن"}</div>
                      </td>
                      <td className="p-3 max-w-xs">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {(r.catalogImages?.length ?? 0) > 0 && (
                            <div className="flex -space-x-1.5 space-x-reverse ml-1">
                              {r.catalogImages!.slice(0, 3).map((ci, cIdx) => (
                                <img
                                  key={cIdx}
                                  src={ci.imageUrl}
                                  alt={ci.title}
                                  title={ci.title}
                                  className="w-7 h-7 rounded-md object-cover border border-white dark:border-slate-800 shadow-xs"
                                />
                              ))}
                            </div>
                          )}
                          {r.attachmentsCount > 0 && (
                            <span className="px-2 py-0.5 rounded-full bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 text-[10px] font-bold">
                              📷 {r.attachmentsCount} مرفق
                            </span>
                          )}
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${meta.badgeClass}`}>
                            {meta.icon} {meta.label}
                          </span>
                        </div>
                        {(r.deliveryNotes || r.deliveryTrackingNote) && (
                          <div className="text-[11px] text-slate-500 truncate mt-1">
                            {r.deliveryTrackingNote || r.deliveryNotes}
                          </div>
                        )}
                      </td>
                      <td className="p-3">
                        <select
                          disabled={updatingId === r.id}
                          value={r.deliveryStatus}
                          onChange={(e) => quickUpdateStatus(r.id, e.target.value, r.invoiceNumber)}
                          className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs font-bold"
                        >
                          {Object.entries(DELIVERY_STATUS_META).map(([k, v]) => (
                            <option key={k} value={k}>
                              {v.icon} {v.label}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="p-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Link
                            href={`/crm/deliveries/${r.id}`}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-900 dark:bg-amber-500 dark:text-slate-950 text-white font-bold hover:opacity-90"
                          >
                            <span>🚚</span>
                            <span>التفاصيل والصور</span>
                          </Link>
                          <button
                            type="button"
                            disabled={updatingId === r.id}
                            onClick={() => void sendDeliveryWhatsApp(r)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-emerald-600 text-white font-bold hover:bg-emerald-500 disabled:opacity-50"
                          >
                            <span>💬</span>
                            <span>إرسال الحالة واتساب</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      ) : (
        <div className={viewMode === "grid" ? "grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4" : "space-y-3"}>
          {items.map((r) => {
            const meta = DELIVERY_STATUS_META[r.deliveryStatus] || DELIVERY_STATUS_META.pending;
            return (
              <div key={r.id} className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-sm space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <Link href={`/crm/deliveries/${r.id}`} className="font-mono font-black text-xs text-amber-600 hover:underline">
                      {r.invoiceNumber}
                    </Link>
                    <h3 className="font-black text-base">{r.customerName}</h3>
                    <div className="text-xs text-slate-500">{r.customerPhone || "—"}</div>
                  </div>
                  <span className={`px-2.5 py-1 rounded-full text-[11px] font-bold ${meta.badgeClass}`}>
                    {meta.icon} {meta.label}
                  </span>
                </div>

                {r.customerAddress && (
                  <div className="text-xs text-slate-500 bg-slate-50 dark:bg-slate-950 p-2.5 rounded-xl">
                    📍 {r.customerAddress}
                  </div>
                )}

                {r.deliveryAttachments.length > 0 && (
                  <div className="flex items-center gap-2 overflow-x-auto pb-1">
                    {r.deliveryAttachments.slice(0, 4).map((att, idx) => (
                      <img
                        key={idx}
                        src={att.url}
                        alt={att.caption || "مرفق"}
                        className="w-12 h-12 rounded-lg object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                      />
                    ))}
                    {r.deliveryAttachments.length > 4 && (
                      <span className="text-[11px] font-bold text-slate-400">
                        +{r.deliveryAttachments.length - 4}
                      </span>
                    )}
                  </div>
                )}

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <select
                    disabled={updatingId === r.id}
                    value={r.deliveryStatus}
                    onChange={(e) => quickUpdateStatus(r.id, e.target.value, r.invoiceNumber)}
                    className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs font-bold"
                  >
                    {Object.entries(DELIVERY_STATUS_META).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v.icon} {v.label}
                      </option>
                    ))}
                  </select>
                  <Link
                    href={`/crm/deliveries/${r.id}`}
                    className="px-3 py-1.5 rounded-xl bg-slate-900 dark:bg-amber-500 dark:text-slate-950 text-white text-xs font-bold"
                  >
                    🚚 معاينة وتحكم
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </main>
  );
}

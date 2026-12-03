"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { FormEvent, Suspense, useCallback, useEffect, useState } from "react";
import { AlertBanner } from "@/components/AlertBanner";
import { ImageLightbox } from "@/components/ImageLightbox";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import { API_URL, clearStoredAuth, getStoredEmployee, getStoredToken } from "@/lib/api";

interface DeliveryAttachment {
  url: string;
  publicId?: string | null;
  caption?: string | null;
  uploadedAt?: string;
  uploadedBy?: string;
}

interface DeliveryLog {
  id: number;
  status: string;
  note: string | null;
  attachments: DeliveryAttachment[];
  actorName: string | null;
  createdAt: string;
}

interface InvoiceDeliveryDetail {
  invoice: {
    id: number;
    invoiceNumber: string;
    customerName: string;
    customerPhone: string | null;
    customerAddress: string | null;
    warehouseName: string | null;
    invoiceDate: string;
    deliveryDate: string | null;
    status: string;
    deliveryStatus: string;
    deliveryTrackingNote: string | null;
    deliveryNotes: string | null;
    deliveryAttachments: DeliveryAttachment[];
    deliveredAt: string | null;
    totalAmount: number;
    paidAmount: number;
    remainingAmount: number;
    currency: "EGP" | "USD";
    notes: string | null;
  };
  items: {
    id: number;
    itemTitle: string;
    itemSku: string | null;
    catalogImageUrl?: string | null;
    quantity: number;
    color: string | null;
    dimensions: string | null;
    notes: string | null;
  }[];
  deliveryLogs: DeliveryLog[];
}

const STEPS = [
  { key: "pending", label: "قيد الانتظار", icon: "⏳" },
  { key: "preparing", label: "جاري التجهيز", icon: "🔨" },
  { key: "ready", label: "جاهز للتسليم", icon: "✅" },
  { key: "out_for_delivery", label: "خرج للتوصيل", icon: "🚚" },
  { key: "delivered", label: "تم التسليم", icon: "🎉" },
];

const ALL_STATUSES: Record<string, { label: string; icon: string }> = {
  pending: { label: "قيد الانتظار", icon: "⏳" },
  preparing: { label: "جاري التجهيز", icon: "🔨" },
  ready: { label: "جاهز للتسليم", icon: "✅" },
  shipped: { label: "تم الشحن", icon: "📦" },
  out_for_delivery: { label: "خرج للتوصيل", icon: "🚚" },
  delivered: { label: "تم التسليم", icon: "🎉" },
  partial: { label: "تسليم جزئي", icon: "🧩" },
  postponed: { label: "مؤجل", icon: "🗓️" },
  cancelled: { label: "ملغي", icon: "✖️" },
};

function DeliveryDetailContent() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [data, setData] = useState<InvoiceDeliveryDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [lightboxSrc, setLightboxSrc] = useState<string | null>(null);

  // Control form
  const [deliveryStatus, setDeliveryStatus] = useState("pending");
  const [deliveryDate, setDeliveryDate] = useState("");
  const [deliveryNotes, setDeliveryNotes] = useState("");
  const [trackingNote, setTrackingNote] = useState("");
  const [newAttachments, setNewAttachments] = useState<DeliveryAttachment[]>([]);
  const [modNotes, setModNotes] = useState<Record<number, string>>({});
  const [uploadingItemId, setUploadingItemId] = useState<number | null>(null);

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
    try {
      const res = await fetch(`${API_URL}/api/invoices/${params.id}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) {
        clearStoredAuth();
        router.replace("/login");
        return;
      }
      if (!res.ok) throw new Error("تعذر تحميل تفاصيل الفاتورة والتسليم");
      const d: InvoiceDeliveryDetail = await res.json();
      setData(d);
      setDeliveryStatus(d.invoice.deliveryStatus || "pending");
      setDeliveryDate(d.invoice.deliveryDate || "");
      setDeliveryNotes(d.invoice.deliveryNotes || "");
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطأ غير متوقع");
    } finally {
      setLoading(false);
    }
  }, [params.id, router]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleSaveUpdate(e: FormEvent) {
    e.preventDefault();
    const token = getStoredToken();
    if (!token || !data) return;
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await fetch(`${API_URL}/api/invoices/${data.invoice.id}/delivery`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          deliveryStatus,
          deliveryDate: deliveryDate || null,
          deliveryNotes,
          deliveryTrackingNote: trackingNote,
          newAttachments,
        }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.message || "تعذر حفظ تحديث التسليم");
      }
      setTrackingNote("");
      setNewAttachments([]);
      setSuccess("تم تحديث حالة التسليم والمرفقات بنجاح");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "تعذر التحديث");
    } finally {
      setSaving(false);
    }
  }

  async function handleRemoveAttachment(url: string) {
    const token = getStoredToken();
    if (!token || !data) return;
    try {
      const res = await fetch(`${API_URL}/api/invoices/${data.invoice.id}/delivery`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          deliveryStatus: data.invoice.deliveryStatus,
          removeAttachmentUrl: url,
        }),
      });
      if (res.ok) {
        setSuccess("تم حذف الصورة المرفقة");
        await load();
      }
    } catch {}
  }

  async function handleAttachCatalogModification(item: InvoiceDeliveryDetail["items"][number], file: File) {
    const token = getStoredToken();
    if (!token || !data) return;
    setUploadingItemId(item.id);
    setError(null);
    setSuccess(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const upRes = await fetch(`${API_URL}/api/media/upload`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: fd,
      });
      if (!upRes.ok) throw new Error("فشل رفع الصورة المعدلة");
      const media = await upRes.json();
      const noteText = (modNotes[item.id] || "").trim();
      const caption = noteText
        ? `تعديل على صورة (${item.itemTitle}): ${noteText}`
        : `تعديل على صورة (${item.itemTitle})`;

      const res = await fetch(`${API_URL}/api/invoices/${data.invoice.id}/delivery`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          deliveryStatus: data.invoice.deliveryStatus,
          deliveryTrackingNote: caption,
          newAttachments: [
            {
              url: media.url,
              publicId: media.public_id,
              caption,
            },
          ],
        }),
      });
      if (!res.ok) throw new Error("تعذر حفظ التعديل على الصورة");
      setModNotes((prev) => ({ ...prev, [item.id]: "" }));
      setSuccess(`تم إدراج تعديل الصورة لـ "${item.itemTitle}" بنجاح`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "تعذر رفع التعديل");
    } finally {
      setUploadingItemId(null);
    }
  }

  if (loading) {
    return (
      <main className="max-w-6xl mx-auto px-4 py-8">
        <LoadingSkeleton rows={6} />
      </main>
    );
  }

  if (!data) {
    return (
      <main className="max-w-6xl mx-auto px-4 py-8 space-y-4">
        <AlertBanner type="error" message={error || "الفاتورة غير موجودة"} />
        <Link href="/crm/deliveries" className="text-xs font-bold text-amber-600 hover:underline">
          ← العودة لمتابعة التسليمات
        </Link>
      </main>
    );
  }

  const { invoice, items, deliveryLogs } = data;
  const activeStepIdx = STEPS.findIndex((s) => s.key === invoice.deliveryStatus);

  return (
    <main className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <ImageLightbox src={lightboxSrc} onClose={() => setLightboxSrc(null)} />

      {/* Header */}
      <section className="rounded-3xl bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 text-white p-6 sm:p-8 shadow-lg border border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="text-xs text-sky-300 font-bold">
            <Link href="/crm/deliveries" className="hover:underline">متابعة التسليمات</Link>
            {" / "}
            <span>{invoice.invoiceNumber}</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-black">
            تسليم فاتورة {invoice.invoiceNumber}
          </h1>
          <div className="text-xs text-slate-300 flex flex-wrap gap-3">
            <span>العميل: <strong>{invoice.customerName}</strong></span>
            {invoice.customerPhone && <span>📞 {invoice.customerPhone}</span>}
            {invoice.customerAddress && <span>📍 {invoice.customerAddress}</span>}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href={`/crm/invoices/${invoice.id}`}
            className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black"
          >
            🧾 عرض الفاتورة الكاملة
          </Link>
          <Link
            href="/crm/deliveries"
            className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold border border-white/15"
          >
            ← كل التسليمات
          </Link>
        </div>
      </section>

      {error && <AlertBanner type="error" message={error} onDismiss={() => setError(null)} />}
      {success && <AlertBanner type="success" message={success} onDismiss={() => setSuccess(null)} />}

      {/* Visual Stepper */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-sm">
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          {STEPS.map((st, idx) => {
            const done = activeStepIdx >= idx;
            const current = invoice.deliveryStatus === st.key;
            return (
              <div
                key={st.key}
                className={`p-3 rounded-xl border text-center transition ${
                  current
                    ? "bg-amber-500 text-slate-950 border-amber-500 font-black shadow"
                    : done
                      ? "bg-emerald-50 dark:bg-emerald-950/30 border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 font-bold"
                      : "bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-400"
                }`}
              >
                <div className="text-xl">{st.icon}</div>
                <div className="text-xs mt-1">{st.label}</div>
              </div>
            );
          })}
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Control Panel */}
        <form
          onSubmit={handleSaveUpdate}
          className="lg:col-span-2 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-sm space-y-4"
        >
          <h2 className="text-base font-black">🎛️ التحكم في حالة التسليم والمرفقات</h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                حالة التسليم الحالية
              </label>
              <select
                value={deliveryStatus}
                onChange={(e) => setDeliveryStatus(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-bold"
              >
                {Object.entries(ALL_STATUSES).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v.icon} {v.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
                موعد التسليم المتوقع / الفعلي
              </label>
              <input
                type="date"
                value={deliveryDate}
                onChange={(e) => setDeliveryDate(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
              ملاحظات التسليم الأساسية (تظهر للجميع في قسم التسليمات)
            </label>
            <textarea
              rows={2}
              value={deliveryNotes}
              onChange={(e) => setDeliveryNotes(e.target.value)}
              placeholder="ملاحظات العنوان، الدور، تفاصيل التركيب..."
              className="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
              ملاحظة التحديث الحالي (تُسجل في السجل الزمني)
            </label>
            <input
              type="text"
              value={trackingNote}
              onChange={(e) => setTrackingNote(e.target.value)}
              placeholder="مثال: تم تحميل البضاعة في السيارة رقم ... أو تم التسليم وتوقيع العميل"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
            />
          </div>

          <div className="space-y-2">
            <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold cursor-pointer">
              <span>{uploading ? "⏳ جاري رفع الصور..." : "📷 إضافة صور جديدة (التجهيز / الشحن / إثبات التسليم)"}</span>
              <input
                type="file"
                accept="image/*"
                multiple
                disabled={uploading}
                className="hidden"
                onChange={async (e) => {
                  const files = Array.from(e.target.files || []);
                  if (files.length === 0) return;
                  const token = getStoredToken();
                  if (!token) return;
                  setUploading(true);
                  try {
                    for (const file of files) {
                      const fd = new FormData();
                      fd.append("file", file);
                      const upRes = await fetch(`${API_URL}/api/media/upload`, {
                        method: "POST",
                        headers: { Authorization: `Bearer ${token}` },
                        body: fd,
                      });
                      if (upRes.ok) {
                        const media = await upRes.json();
                        setNewAttachments((prev) => [
                          ...prev,
                          { url: media.url, publicId: media.public_id, caption: file.name },
                        ]);
                      }
                    }
                  } finally {
                    setUploading(false);
                    e.target.value = "";
                  }
                }}
              />
            </label>

            {newAttachments.length > 0 && (
              <div className="grid grid-cols-3 gap-2 pt-2">
                {newAttachments.map((att, idx) => (
                  <div key={idx} className="relative rounded-xl border border-indigo-300 p-1 bg-indigo-50/40">
                    <img src={att.url} alt={att.caption || ""} className="w-full h-20 object-cover rounded-lg" />
                    <input
                      type="text"
                      value={att.caption || ""}
                      onChange={(e) =>
                        setNewAttachments((prev) =>
                          prev.map((a, i) => (i === idx ? { ...a, caption: e.target.value } : a)),
                        )
                      }
                      placeholder="وصف الصورة"
                      className="w-full mt-1 px-2 py-0.5 text-[10px] rounded border border-slate-200"
                    />
                    <button
                      type="button"
                      onClick={() => setNewAttachments((prev) => prev.filter((_, i) => i !== idx))}
                      className="absolute top-1.5 left-1.5 w-5 h-5 rounded-full bg-rose-600 text-white text-[10px] font-black"
                    >
                      ✕
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <button
            type="submit"
            disabled={saving}
            className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-sm font-black shadow"
          >
            {saving ? "جاري الحفظ..." : "💾 حفظ تحديث التسليم والمرفقات"}
          </button>
        </form>

        {/* Financial & Invoice Info */}
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-sm space-y-4">
          <h2 className="text-base font-black">💰 ملخص الفاتورة</h2>
          <div className="space-y-2 text-xs">
            <div className="flex justify-between">
              <span className="text-slate-500">إجمالي الفاتورة:</span>
              <span className="font-black">
                {invoice.totalAmount.toLocaleString("en-US")} {invoice.currency === "USD" ? "$" : "ج.م"}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">المدفوع:</span>
              <span className="font-bold text-emerald-600">
                {invoice.paidAmount.toLocaleString("en-US")} {invoice.currency === "USD" ? "$" : "ج.م"}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">المتبقي عند التسليم:</span>
              <span className="font-black text-rose-600">
                {invoice.remainingAmount.toLocaleString("en-US")} {invoice.currency === "USD" ? "$" : "ج.م"}
              </span>
            </div>
            <div className="flex justify-between pt-2 border-t border-slate-100 dark:border-slate-800">
              <span className="text-slate-500">المخزن:</span>
              <span className="font-bold">{invoice.warehouseName || "—"}</span>
            </div>
            {invoice.notes && (
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-300 mt-2">
                <div className="text-[10px] font-bold text-slate-400 mb-0.5">ملاحظات الفاتورة:</div>
                {invoice.notes}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Catalog Images of Items to Deliver */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-black">
              🪑 صور الكتالوج (المنتجات والأطقم المراد تسليمها) ({items.length})
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              صور المنتجات والأطقم الأصلية من الكتالوج، مع إمكانية إدراج صورة معدّلة أو توضيحية لأي منتج.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {items.map((it) => (
            <div
              key={it.id}
              className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 overflow-hidden flex flex-col justify-between"
            >
              <div>
                <div className="relative h-44 bg-slate-200 dark:bg-slate-900 flex items-center justify-center overflow-hidden">
                  {it.catalogImageUrl ? (
                    <button
                      type="button"
                      onClick={() => setLightboxSrc(it.catalogImageUrl!)}
                      className="w-full h-full group"
                      title="اضغط لتكبير صورة الكتالوج"
                    >
                      <img
                        src={it.catalogImageUrl}
                        alt={it.itemTitle}
                        className="w-full h-full object-cover group-hover:scale-105 transition"
                      />
                    </button>
                  ) : (
                    <span className="text-3xl opacity-40">🪑</span>
                  )}
                  <span className="absolute top-2 right-2 px-2.5 py-0.5 rounded-full bg-slate-900/80 text-white text-[11px] font-black">
                    الكمية: ×{it.quantity}
                  </span>
                </div>

                <div className="p-3.5 space-y-1">
                  <div className="font-black text-sm">{it.itemTitle}</div>
                  {it.itemSku && (
                    <div className="text-[11px] font-mono text-amber-600 font-bold">{it.itemSku}</div>
                  )}
                  {(it.color || it.dimensions) && (
                    <div className="text-[11px] text-slate-500">
                      {[it.color, it.dimensions].filter(Boolean).join(" • ")}
                    </div>
                  )}
                </div>
              </div>

              <div className="p-3.5 pt-0 space-y-2">
                <input
                  type="text"
                  value={modNotes[it.id] || ""}
                  onChange={(e) => setModNotes((prev) => ({ ...prev, [it.id]: e.target.value }))}
                  placeholder="ملاحظة التعديل على الصورة (اختياري)..."
                  className="w-full px-2.5 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px]"
                />
                <label className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black cursor-pointer transition">
                  <span>
                    {uploadingItemId === it.id ? "⏳ جاري رفع التعديل..." : "✏️ إدراج تعديل لصورة المنتج"}
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    disabled={uploadingItemId === it.id}
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) void handleAttachCatalogModification(it, file);
                      e.target.value = "";
                    }}
                  />
                </label>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Photo Gallery */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-sm space-y-4">
        <h2 className="text-base font-black">
          🖼️ صور ومرفقات الفاتورة والتسليم ({invoice.deliveryAttachments.length})
        </h2>
        {invoice.deliveryAttachments.length === 0 ? (
          <div className="text-xs text-slate-400 py-4 text-center">
            لا توجد صور مرفقة لهذه الفاتورة بعد.
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
            {invoice.deliveryAttachments.map((att, idx) => (
              <div key={idx} className="relative rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-slate-50 dark:bg-slate-950 group">
                <button
                  type="button"
                  onClick={() => setLightboxSrc(att.url)}
                  className="w-full h-40 block overflow-hidden"
                >
                  <img src={att.url} alt={att.caption || "مرفق"} className="w-full h-full object-cover group-hover:scale-105 transition" />
                </button>
                <div className="p-2.5 text-[11px] space-y-0.5">
                  <div className="font-bold truncate">{att.caption || "صورة مرفقة"}</div>
                  {att.uploadedBy && <div className="text-slate-400">بواسطة: {att.uploadedBy}</div>}
                </div>
                <button
                  type="button"
                  onClick={() => handleRemoveAttachment(att.url)}
                  className="absolute top-2 left-2 w-6 h-6 rounded-full bg-rose-600/90 hover:bg-rose-600 text-white text-xs font-black shadow"
                  title="حذف الصورة"
                >
                  ✕
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Items List */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-x-auto shadow-sm">
        <div className="p-5 border-b border-slate-100 dark:border-slate-800">
          <h2 className="text-base font-black">📦 بنود الفاتورة المطلوب تسليمها ({items.length})</h2>
        </div>
        <table className="w-full text-xs text-right">
          <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
            <tr>
              <th className="p-3">الصنف</th>
              <th className="p-3">الكود / SKU</th>
              <th className="p-3">المواصفات</th>
              <th className="p-3">الكمية</th>
              <th className="p-3">ملاحظات البند</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {items.map((it) => (
              <tr key={it.id}>
                <td className="p-3 font-bold">{it.itemTitle}</td>
                <td className="p-3 font-mono text-amber-600">{it.itemSku || "—"}</td>
                <td className="p-3 text-slate-500">
                  {[it.color, it.dimensions].filter(Boolean).join(" • ") || "—"}
                </td>
                <td className="p-3 font-black">×{it.quantity}</td>
                <td className="p-3 text-slate-500">{it.notes || "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {/* Timeline */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-sm space-y-4">
        <h2 className="text-base font-black">🕒 السجل الزمني لحالات التسليم ({deliveryLogs.length})</h2>
        {deliveryLogs.length === 0 ? (
          <div className="text-xs text-slate-400">لا توجد تحديثات مسجلة بعد.</div>
        ) : (
          <div className="space-y-3">
            {deliveryLogs.map((log) => {
              const st = ALL_STATUSES[log.status] || { label: log.status, icon: "📌" };
              return (
                <div key={log.id} className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex flex-col gap-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-black">
                      {st.icon} {st.label}
                    </span>
                    <span className="text-[11px] text-slate-400">
                      {log.actorName || "النظام"} • {new Date(log.createdAt).toLocaleString("ar-EG")}
                    </span>
                  </div>
                  {log.note && <div className="text-xs text-slate-600 dark:text-slate-300">{log.note}</div>}
                  {log.attachments.length > 0 && (
                    <div className="flex gap-2 pt-1">
                      {log.attachments.map((a, i) => (
                        <button key={i} type="button" onClick={() => setLightboxSrc(a.url)}>
                          <img src={a.url} alt="" className="w-12 h-12 rounded-lg object-cover border" />
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </main>
  );
}

export default function DeliveryDetailPage() {
  return (
    <Suspense fallback={<main className="max-w-6xl mx-auto px-4 py-8"><LoadingSkeleton rows={6} /></main>}>
      <DeliveryDetailContent />
    </Suspense>
  );
}

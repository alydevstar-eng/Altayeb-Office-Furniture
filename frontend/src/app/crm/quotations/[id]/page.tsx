"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";
import { AlertBanner } from "@/components/AlertBanner";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import { SendModeModal, type SendContentMode } from "@/components/SendModeModal";
import { API_URL, clearStoredAuth, getStoredToken } from "@/lib/api";
import { normalizeWhatsAppPhone } from "@/lib/export";
import { formatCustomerDisplayName } from "@/lib/salutation";

interface ComponentItem {
  productName: string;
  variantSku: string | null;
  color: string | null;
  leatherColor: string | null;
  dimensions: string | null;
  quantity: number;
}

interface QuotationDetail {
  quotation: {
    id: number;
    quotationNumber: string;
    customerId: number;
    customerName: string;
    customerPhone: string | null;
    customerAddress: string | null;
    customerCompany: string | null;
    customerGender?: "male" | "female" | null;
    employeeName: string | null;
    employeePhone: string | null;
    employeeCode: string | null;
    warehouseId: number | null;
    warehouseName: string | null;
    quotationDate: string;
    validUntil: string | null;
    status: string;
    subtotal: number;
    discountType: "amount" | "percent";
    discountValue: number;
    discountAmount: number;
    taxRate: number;
    taxAmount: number;
    deliveryFee: number;
    totalAmount: number;
    notes: string | null;
    convertedInvoiceId: number | null;
    convertedInvoiceNumber: string | null;
    currency?: "EGP" | "USD";
    rateSnapshot?: number | null;
    totalAmountEgp?: number | null;
  };
  items: {
    id: number;
    itemType: "product" | "bundle";
    itemTitle: string;
    productName?: string | null;
    itemSku: string | null;
    variantColor?: string | null;
    variantLeather?: string | null;
    variantDimensions?: string | null;
    quantity: number;
    unitPrice: number;
    lineTotal: number;
    isCustomBundle?: boolean;
    components?: ComponentItem[];
  }[];
}

interface WarehouseOption {
  id: number;
  name: string;
  code: string | null;
}

const STATUS_LABELS: Record<string, { label: string; cls: string }> = {
  draft: { label: "مسودة", cls: "bg-slate-200 text-slate-800" },
  sent: { label: "مرسل للعميل", cls: "bg-sky-100 text-sky-800" },
  approved: { label: "موافق عليه", cls: "bg-emerald-100 text-emerald-800" },
  converted: { label: "محول لفاتورة", cls: "bg-purple-100 text-purple-800" },
  rejected: { label: "مرفوض", cls: "bg-red-100 text-red-800" },
  expired: { label: "منتهي الصلاحية", cls: "bg-amber-100 text-amber-800" },
};

export default function QuotationDetailPage() {
  return (
    <Suspense fallback={null}>
      <QuotationDetailContent />
    </Suspense>
  );
}

function QuotationDetailContent() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [data, setData] = useState<QuotationDetail | null>(null);
  const [warehouses, setWarehouses] = useState<WarehouseOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [sendModeChannel, setSendModeChannel] = useState<"whatsapp" | "share" | null>(null);
  const [waSending, setWaSending] = useState(false);

  async function handleQuotationSendMode(mode: SendContentMode) {
    if (!data || !sendModeChannel) return;
    const channel = sendModeChannel;
    const q = data.quotation;
    const token = getStoredToken();
    if (!token) return;
    const curr = q.currency === "USD" ? "$" : "ج.م";
    const shareText = [
      `📋 *عرض سعر رقم: ${q.quotationNumber}*`,
      `العميل: ${q.customerName}`,
      `الإجمالي: ${q.totalAmount.toLocaleString("en-US")} ${curr}`,
      q.validUntil ? `صالح حتى: ${q.validUntil.slice(0, 10)}` : "",
      `شركة الطيب للأثاث المكتبي`,
    ]
      .filter(Boolean)
      .join("\n");

    if (channel === "whatsapp") {
      const phone = q.customerPhone || "";
      if (!phone.trim()) {
        setError("رقم هاتف العميل غير مسجل");
        setSendModeChannel(null);
        return;
      }
      setWaSending(true);
      setError(null);
      try {
        if (mode === "text") {
          const res = await fetch(`${API_URL}/api/whatsapp/send`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({ phone, text: shareText }),
          });
          const body = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(body.message || "فشل إرسال الرسالة عبر واتساب");
          setSuccessMsg("تم إرسال رسالة عرض السعر عبر واتساب بنجاح.");
        } else {
          const res = await fetch(`${API_URL}/api/whatsapp/send-quotation`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({
              quotationId: q.id,
              phone,
              caption: mode === "pdf" ? "" : shareText,
            }),
          });
          const body = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(body.message || "فشل إرسال عرض السعر عبر واتساب");
          setSuccessMsg(
            mode === "pdf"
              ? "تم إرسال ملف عرض السعر PDF عبر واتساب بنجاح."
              : "تم إرسال عرض السعر PDF + الرسالة عبر واتساب بنجاح.",
          );
        }
        setSendModeChannel(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : "فشل إرسال عرض السعر");
      } finally {
        setWaSending(false);
      }
      return;
    }

    // Share channel
    setSendModeChannel(null);
    if (mode === "text") {
      if (typeof navigator !== "undefined" && navigator.share) {
        try {
          await navigator.share({ text: shareText });
          return;
        } catch (err) {
          if (err instanceof DOMException && err.name === "AbortError") return;
        }
      }
      try {
        await navigator.clipboard.writeText(shareText);
        setSuccessMsg("تم نسخ تفاصيل عرض السعر");
      } catch {}
      return;
    }

    if (typeof navigator !== "undefined" && navigator.share) {
      try {
        const pdfRes = await fetch(
          `${API_URL}/api/whatsapp/quotations/${q.id}/pdf`,
          { headers: { Authorization: `Bearer ${token}` } },
        );
        if (pdfRes.ok) {
          const pdfBlob = await pdfRes.blob();
          const pdfFile = new File(
            [pdfBlob],
            `Quotation-${q.quotationNumber}.pdf`,
            { type: "application/pdf" },
          );
          if (navigator.canShare && navigator.canShare({ files: [pdfFile] })) {
            await navigator.share(
              mode === "pdf" ? { files: [pdfFile] } : { files: [pdfFile], text: shareText },
            );
            return;
          }
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(shareText);
      setSuccessMsg("تم نسخ تفاصيل عرض السعر");
    } catch {}
  }

  // Convert modal state
  const [showConvert, setShowConvert] = useState(false);
  const [convWarehouseId, setConvWarehouseId] = useState("");
  const [convDeductStock, setConvDeductStock] = useState(true);
  const [convPaidAmount, setConvPaidAmount] = useState("0");
  const [convDeliveryDate, setConvDeliveryDate] = useState("");
  const [converting, setConverting] = useState(false);

  const load = useCallback(async () => {
    const token = getStoredToken();
    if (!token) {
      router.replace("/login");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [qRes, wRes] = await Promise.all([
        fetch(`${API_URL}/api/quotations/${params.id}`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
        fetch(`${API_URL}/api/inventory/warehouses`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
      ]);
      if (qRes.status === 401) {
        clearStoredAuth();
        router.replace("/login");
        return;
      }
      const json = await qRes.json();
      if (!qRes.ok) throw new Error(json.message || "تعذر تحميل عرض السعر");
      setData(json);
      if (json.quotation.warehouseId) {
        setConvWarehouseId(String(json.quotation.warehouseId));
      }
      if (wRes.ok) {
        const wList = await wRes.json();
        setWarehouses(Array.isArray(wList) ? wList : []);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطأ غير متوقع");
    } finally {
      setLoading(false);
    }
  }, [params.id, router]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleStatusChange(nextStatus: string) {
    const token = getStoredToken();
    if (!token || !data) return;
    try {
      const res = await fetch(`${API_URL}/api/quotations/${data.quotation.id}/status`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ status: nextStatus }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.message || "تعذر تحديث الحالة");
      setData(body);
      setSuccessMsg("تم تحديث حالة عرض السعر");
    } catch (err) {
      setError(err instanceof Error ? err.message : "فشل تحديث الحالة");
    }
  }

  async function handleConvertToInvoice(e: React.FormEvent) {
    e.preventDefault();
    const token = getStoredToken();
    if (!token || !data) return;
    setConverting(true);
    setError(null);
    try {
      const res = await fetch(`${API_URL}/api/quotations/${data.quotation.id}/convert`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          warehouseId: convWarehouseId ? Number(convWarehouseId) : null,
          deductStock: Boolean(convWarehouseId && convDeductStock),
          paidAmount: Number(convPaidAmount || 0),
          deliveryDate: convDeliveryDate || null,
        }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.message || "تعذر التحويل إلى فاتورة");
      window.dispatchEvent(new Event("altayeb-notifications-refresh"));
      router.push(`/crm/invoices/${body.invoice.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "فشل التحويل إلى فاتورة");
      setConverting(false);
    }
  }

  if (loading) {
    return (
      <main className="max-w-5xl mx-auto p-6">
        <LoadingSkeleton rows={6} />
      </main>
    );
  }

  if (!data) {
    return (
      <main className="max-w-5xl mx-auto p-6 space-y-4">
        <AlertBanner type="error" message={error || "عرض السعر غير موجود"} />
        <Link href="/crm/quotations" className="text-sm font-bold text-amber-600">
          ← العودة لعروض الأسعار
        </Link>
      </main>
    );
  }

  const { quotation, items } = data;
  const st = STATUS_LABELS[quotation.status] || STATUS_LABELS.draft;

  const waPhone = normalizeWhatsAppPhone(quotation.customerPhone);
  const waText = encodeURIComponent(
    [
      `أهلاً بحضرتك أ/ ${quotation.customerName} 🌿`,
      `نرسل لحضرتك تفاصيل عرض السعر الرسمي من *شركة الطيب للأثاث المكتبي*:`,
      `• رقم العرض: *${quotation.quotationNumber}*`,
      `• الإجمالي: *${quotation.totalAmount.toLocaleString("en-US")} ${quotation.currency === "USD" ? "$" : "ج.م"}*`,
      quotation.validUntil ? `• صالح حتى: *${quotation.validUntil.slice(0, 10)}*` : "",
      `نسعد بتواصلك معنا لتأكيد الطلب.`,
    ]
      .filter(Boolean)
      .join("\n"),
  );
  const waUrl = waPhone
    ? `https://wa.me/${waPhone}?text=${waText}`
    : `https://wa.me/?text=${waText}`;

  return (
    <main className="max-w-5xl mx-auto px-4 sm:px-6 py-8 print:p-0 space-y-6">
      {/* Toolbar */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/crm/quotations"
            className="px-4 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs font-bold"
          >
            ← كل عروض الأسعار
          </Link>
          {quotation.status !== "converted" && (
            <Link
              href={`/crm/quotations/${quotation.id}/edit`}
              className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs font-bold border border-slate-300 dark:border-slate-700"
            >
              ✏️ تعديل
            </Link>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {quotation.convertedInvoiceId ? (
            <Link
              href={`/crm/invoices/${quotation.convertedInvoiceId}`}
              className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black shadow-sm transition"
            >
              🧾 فتح الفاتورة المحولة ({quotation.convertedInvoiceNumber})
            </Link>
          ) : (
            <button
              type="button"
              onClick={() => setShowConvert(true)}
              className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs sm:text-sm font-black shadow-md transition"
            >
              ⚡ تحويل إلى فاتورة مبيعات
            </button>
          )}
          <button
            type="button"
            disabled={waSending}
            onClick={() => setSendModeChannel("whatsapp")}
            className="px-4 py-2.5 rounded-xl bg-green-600 hover:bg-green-500 text-white text-xs font-bold transition disabled:opacity-50"
          >
            {waSending ? "جاري الإرسال..." : "📄 إرسال عرض السعر واتساب"}
          </button>
          <button
            type="button"
            onClick={() => setSendModeChannel("share")}
            className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold transition"
          >
            ↗️ مشاركة عرض السعر
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-sky-600 text-white text-xs font-black transition"
          >
            🖨️ طباعة / PDF
          </button>
        </div>
      </div>

      <AlertBanner type="error" message={error} onDismiss={() => setError(null)} />
      <AlertBanner type="success" message={successMsg} onDismiss={() => setSuccessMsg(null)} />

      {/* Quick Status Switcher */}
      {quotation.status !== "converted" && (
        <section className="no-print bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs font-bold text-slate-600 dark:text-slate-300">
            تحديث حالة عرض السعر:
          </span>
          <div className="flex flex-wrap gap-2">
            {(
              [
                { k: "draft", label: "مسودة" },
                { k: "sent", label: "مرسل للعميل" },
                { k: "approved", label: "موافق عليه" },
                { k: "rejected", label: "مرفوض" },
              ] as const
            ).map((s) => (
              <button
                key={s.k}
                type="button"
                onClick={() => handleStatusChange(s.k)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition ${
                  quotation.status === s.k
                    ? "bg-slate-900 dark:bg-amber-500 text-white dark:text-slate-950"
                    : "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200"
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Printable Quotation Document */}
      <article className="printable-invoice bg-white text-slate-900 rounded-3xl border border-slate-200 shadow-lg p-6 sm:p-10 print:p-[10mm] space-y-6">
        {/* Header */}
        <header className="flex flex-wrap items-start justify-between gap-4 pb-6 border-b-2 border-slate-900">
          <div className="space-y-1">
            <div className="flex items-center gap-3">
              <img
                src="/logo.png"
                alt="شركة الطيب للأثاث المكتبي"
                className="h-12 w-12 rounded-2xl object-contain bg-white border border-slate-200 p-1 shrink-0"
              />
              <div>
                <h1 className="text-xl sm:text-2xl font-black text-slate-900">
                  شركة الطيب للأثاث المكتبي
                </h1>
                <p className="text-xs text-slate-500">
                  Altayeb Office Furniture — عرض سعر رسمي
                </p>
              </div>
            </div>
          </div>

          <div className="text-left space-y-1">
            <div className="inline-block px-3 py-1 rounded-lg bg-slate-900 text-amber-400 text-xs font-black">
              عرض سعر (QUOTATION)
            </div>
            <div className="font-mono text-lg font-black text-slate-900 flex items-center gap-2">
              {quotation.quotationNumber}
              {quotation.currency === "USD" && (
                <span className="text-[11px] font-bold bg-green-100 text-green-700 px-2 py-0.5 rounded-full">
                  🇺🇸 USD
                </span>
              )}
            </div>
            <div className="text-xs text-slate-600">
              التاريخ: {quotation.quotationDate?.slice(0, 10)}
            </div>
            {quotation.validUntil && (
              <div className="text-xs font-bold text-amber-700">
                صالح حتى: {quotation.validUntil.slice(0, 10)}
              </div>
            )}
            <span className={`inline-block px-2.5 py-0.5 rounded-full text-[11px] font-bold ${st.cls}`}>
              {st.label}
            </span>
          </div>
        </header>

        {/* Customer Info */}
        <section className="print-surface bg-slate-50 rounded-2xl p-4 border border-slate-200 grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div className="space-y-1">
            <div className="font-black text-slate-500">بيانات العميل</div>
            <div className="text-sm font-black text-slate-900">
              {formatCustomerDisplayName(quotation.customerName, quotation.customerGender)}
            </div>
            {quotation.customerCompany && (
              <div className="text-slate-600">الشركة: {quotation.customerCompany}</div>
            )}
            {quotation.customerPhone && (
              <div className="text-slate-600">الهاتف: {quotation.customerPhone}</div>
            )}
            {quotation.customerAddress && (
              <div className="text-slate-600">العنوان: {quotation.customerAddress}</div>
            )}
          </div>
          <div className="space-y-1 sm:text-left">
            <div className="font-black text-slate-500">مسؤول المبيعات</div>
            <div className="text-sm font-bold text-slate-900">
              {quotation.employeeName || "—"}
            </div>
            {quotation.employeePhone && (
              <div className="text-slate-600">هاتف: {quotation.employeePhone}</div>
            )}
            {quotation.warehouseName && (
              <div className="text-slate-600">المخزن المرجعي: {quotation.warehouseName}</div>
            )}
          </div>
        </section>

        {/* Items Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-right border-collapse text-xs sm:text-sm">
            <thead>
              <tr className="print-keep-dark bg-slate-900 text-white">
                <th className="p-3 rounded-r-xl">#</th>
                <th className="p-3">الصنف / الطقم والمواصفات</th>
                <th className="p-3 text-center">الكمية</th>
                <th className="p-3 text-center">سعر الوحدة</th>
                <th className="p-3 rounded-l-xl text-left">الإجمالي</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {items.map((it, idx) => (
                <tr key={it.id} className="align-top">
                  <td className="p-3 font-bold text-slate-500">{idx + 1}</td>
                  <td className="p-3 space-y-1.5">
                    <div className="font-black text-slate-900">
                      {it.itemTitle}
                      {it.isCustomBundle && (
                        <span className="mr-2 px-2 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold">
                          طقم مخصص
                        </span>
                      )}
                    </div>
                    {it.itemSku && (
                      <div className="text-[11px] font-mono text-slate-500">
                        كود: {it.itemSku}
                      </div>
                    )}
                    {(it.variantColor || it.variantLeather || it.variantDimensions) && (
                      <div className="flex flex-wrap gap-1.5 text-[11px] text-slate-600">
                        {it.variantColor && (
                          <span className="px-2 py-0.5 rounded bg-slate-100">
                            اللون: {it.variantColor}
                          </span>
                        )}
                        {it.variantLeather && (
                          <span className="px-2 py-0.5 rounded bg-slate-100">
                            الجلد: {it.variantLeather}
                          </span>
                        )}
                        {it.variantDimensions && (
                          <span className="px-2 py-0.5 rounded bg-slate-100">
                            المقاس: {it.variantDimensions}
                          </span>
                        )}
                      </div>
                    )}
                    {it.components && it.components.length > 0 && (
                      <div className="mt-2 p-2.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                        <div className="text-[11px] font-black text-slate-600">
                          مكونات الطقم:
                        </div>
                        {it.components.map((c, cIdx) => (
                          <div
                            key={cIdx}
                            className="text-[11px] text-slate-700 flex flex-wrap items-center gap-2"
                          >
                            <span className="font-bold">• {c.quantity}× {c.productName}</span>
                            {c.color && <span>({c.color})</span>}
                            {c.dimensions && <span>[{c.dimensions}]</span>}
                          </div>
                        ))}
                      </div>
                    )}
                  </td>
                  <td className="p-3 text-center font-bold">{it.quantity}</td>
                  <td className="p-3 text-center">{it.unitPrice.toLocaleString("en-US")} ج.م</td>
                  <td className="p-3 text-left font-black">
                    {it.lineTotal.toLocaleString("en-US")} ج.م
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Summary & Notes */}
        <section className="grid grid-cols-1 sm:grid-cols-2 print:grid-cols-2 gap-4 pt-4 border-t border-slate-200">
          <div className="print-surface bg-slate-50 rounded-2xl p-4 border border-slate-200 text-xs space-y-1.5">
            <div className="font-black text-slate-700">ملاحظات وشروط العرض</div>
            <p className="text-slate-600 leading-relaxed whitespace-pre-line">
              {quotation.notes || "الأسعار شاملة المواصفات الموضحة أعلاه، ويخضع العرض للصلاحية المحددة."}
            </p>
          </div>

          <div className="print-surface bg-slate-50 rounded-2xl p-4 border border-slate-200 text-xs space-y-2">
            <div className="flex justify-between">
              <span className="text-slate-600">إجمالي البنود:</span>
              <span className="font-bold">{quotation.subtotal.toLocaleString("en-US")} ج.م</span>
            </div>
            {quotation.discountAmount > 0 && (
              <div className="flex justify-between text-rose-700">
                <span>الخصم:</span>
                <span className="font-bold">
                  - {quotation.discountAmount.toLocaleString("en-US")} ج.م
                </span>
              </div>
            )}
            {quotation.taxAmount > 0 && (
              <div className="flex justify-between">
                <span>الضريبة ({quotation.taxRate}%):</span>
                <span className="font-bold">
                  + {quotation.taxAmount.toLocaleString("en-US")} ج.م
                </span>
              </div>
            )}
            {quotation.deliveryFee > 0 && (
              <div className="flex justify-between">
                <span>التوصيل والشحن:</span>
                <span className="font-bold">
                  + {quotation.deliveryFee.toLocaleString("en-US")} ج.م
                </span>
              </div>
            )}
            <div className="pt-2 border-t border-slate-300 flex justify-between text-base font-black text-slate-900">
              <span>إجمالي عرض السعر:</span>
              <div className="text-right">
                <span>{quotation.totalAmount.toLocaleString("en-US")} {quotation.currency === "USD" ? "$" : "ج.م"}</span>
                {quotation.currency === "USD" && quotation.totalAmountEgp && (
                  <div className="text-xs font-normal text-slate-500">
                    ≈ {quotation.totalAmountEgp.toLocaleString("en-US")} ج.م
                  </div>
                )}
              </div>
            </div>
            {quotation.currency === "USD" && quotation.rateSnapshot && (
              <div className="mt-2 p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-700">
                💱 سعر الصرف المستخدم: <strong>{quotation.rateSnapshot.toFixed(2)} ج.م / $</strong>
                {" "}(شامل هامش الأمان)
              </div>
            )}
          </div>
        </section>
      </article>

      {/* Convert to Invoice Modal */}
      <SendModeModal
        open={sendModeChannel !== null}
        channel={sendModeChannel || "whatsapp"}
        docLabel="عرض السعر"
        busy={waSending}
        onSelect={(mode) => void handleQuotationSendMode(mode)}
        onClose={() => setSendModeChannel(null)}
      />
      {showConvert && (
        <div className="no-print fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleConvertToInvoice}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-black">⚡ تحويل عرض السعر إلى فاتورة</h2>
              <button
                type="button"
                onClick={() => setShowConvert(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                ✕
              </button>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              سيتم إنشاء فاتورة مبيعات مؤكدة بنفس بنود وأسعار عرض السعر{" "}
              <span className="font-bold">{quotation.quotationNumber}</span>.
            </p>

            <div>
              <label className="block text-xs font-bold mb-1">المخزن للخصم (اختياري)</label>
              <select
                value={convWarehouseId}
                onChange={(e) => setConvWarehouseId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
              >
                <option value="">بدون ربط بمخزن</option>
                {warehouses.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name} {w.code ? `(${w.code})` : ""}
                  </option>
                ))}
              </select>
            </div>

            {convWarehouseId && (
              <label className="flex items-center gap-2 text-xs font-bold cursor-pointer">
                <input
                  type="checkbox"
                  checked={convDeductStock}
                  onChange={(e) => setConvDeductStock(e.target.checked)}
                  className="accent-emerald-600 h-4 w-4"
                />
                <span>خصم الكميات ومكونات الأطقم من المخزن تلقائياً</span>
              </label>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold mb-1">المقدم المدفوع (ج.م)</label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={convPaidAmount}
                  onChange={(e) => setConvPaidAmount(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-bold mb-1">تاريخ التوصيل المتوقع</label>
                <input
                  type="date"
                  value={convDeliveryDate}
                  onChange={(e) => setConvDeliveryDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowConvert(false)}
                className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-bold"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={converting}
                className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black disabled:opacity-50"
              >
                {converting ? "جاري التحويل..." : "✓ تأكيد التحويل لفاتورة"}
              </button>
            </div>
          </form>
        </div>
      )}
    </main>
  );
}

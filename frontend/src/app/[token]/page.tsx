"use client";

import { useParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { useTheme } from "@/components/ThemeProvider";
import { API_URL } from "@/lib/api";
import { formatCustomerDisplayName, getCustomerGreeting } from "@/lib/salutation";

interface PublicComponent {
  productName: string;
  variantSku: string | null;
  color: string | null;
  leatherColor: string | null;
  dimensions: string | null;
  quantity: number;
}

interface PublicFeedback {
  employeeRating: number;
  productRating: number;
  deliveryRating: number;
  comment: string | null;
  createdAt?: string;
}

interface PublicInvoicePayload {
  invoice: {
    invoiceNumber: string;
    invoiceDate: string;
    deliveryDate: string | null;
    status: string;
    deliveryStatus: string;
    deliveryTrackingNote: string | null;
    deliveryUpdatedAt: string | null;
    customerName: string;
    customerPhone: string | null;
    customerAddress: string | null;
    customerCompany: string | null;
    customerGender?: "male" | "female" | null;
    employeeName?: string | null;
    subtotal: number;
    discountType: "amount" | "percent";
    discountValue: number;
    discountAmount: number;
    taxRate: number;
    taxAmount: number;
    deliveryFee: number;
    totalAmount: number;
    paidAmount: number;
    remainingAmount: number;
    notes: string | null;
    currency?: "EGP" | "USD";
    rateSnapshot?: number | null;
    totalAmountEgp?: number | null;
  };
  items: {
    id: number;
    itemType: "product" | "bundle";
    itemTitle: string;
    productName?: string | null;
    bundleName?: string | null;
    bundleVariantTitle?: string | null;
    variantColor?: string | null;
    variantLeatherColor?: string | null;
    variantDimensions?: string | null;
    itemSku: string | null;
    quantity: number;
    unitPrice: number;
    lineTotal: number;
    isCustomBundle?: boolean;
    components?: PublicComponent[];
  }[];
  deliveryLogs?: {
    id: number;
    status: string;
    note: string | null;
    createdAt: string;
  }[];
  feedback: PublicFeedback | null;
}

const DELIVERY_STEPS = [
  { key: "pending", label: "تم تأكيد الطلب", icon: "📝" },
  { key: "preparing", label: "جاري التجهيز", icon: "🏭" },
  { key: "ready", label: "جاهز للتسليم", icon: "✅" },
  { key: "out_for_delivery", label: "مع مندوب التوصيل", icon: "🚚" },
  { key: "delivered", label: "تم التسليم", icon: "🎉" },
];

const DELIVERY_LABEL_MAP: Record<string, string> = {
  pending: "تم تأكيد الطلب",
  preparing: "جاري التجهيز",
  ready: "جاهز للتسليم",
  shipped: "تم الشحن",
  out_for_delivery: "مع مندوب التوصيل",
  delivered: "تم التسليم",
  partial: "تسليم جزئي",
  postponed: "تم تأجيل الموعد",
  cancelled: "ملغي",
};

function StarPicker({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
}) {
  return (
    <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
      <div className="text-xs font-extrabold text-slate-700 dark:text-slate-200">
        {label}
      </div>
      <div className="flex items-center gap-1.5">
        {[1, 2, 3, 4, 5].map((star) => (
          <button
            key={star}
            type="button"
            onClick={() => onChange(star)}
            className={`h-9 w-9 rounded-xl text-lg flex items-center justify-center transition ${
              star <= value
                ? "bg-amber-500 text-slate-950 shadow-xs scale-105"
                : "bg-slate-200 dark:bg-slate-800 text-slate-400 hover:bg-slate-300 dark:hover:bg-slate-700"
            }`}
          >
            ★
          </button>
        ))}
        <span className="mr-2 text-xs font-black text-amber-600 dark:text-amber-400">
          {value}/5
        </span>
      </div>
    </div>
  );
}

function PublicInvoiceContent() {
  const params = useParams<{ token: string }>();
  const { theme, toggleTheme } = useTheme();
  const [data, setData] = useState<PublicInvoicePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Customer feedback state
  const [employeeRating, setEmployeeRating] = useState(5);
  const [productRating, setProductRating] = useState(5);
  const [deliveryRating, setDeliveryRating] = useState(5);
  const [comment, setComment] = useState("");
  const [savingFb, setSavingFb] = useState(false);
  const [fbSuccess, setFbSuccess] = useState(false);
  const [fbError, setFbError] = useState<string | null>(null);

  useEffect(() => {
    fetch(`${API_URL}/api/public/invoices/${encodeURIComponent(params.token)}`)
      .then(async (res) => {
        if (!res.ok) {
          const body = await res.json().catch(() => ({}));
          throw new Error(body.message || "رابط الفاتورة غير صالح أو غير موجود");
        }
        return res.json();
      })
      .then((json: PublicInvoicePayload) => {
        setData(json);
        if (json.feedback) {
          setEmployeeRating(json.feedback.employeeRating);
          setProductRating(json.feedback.productRating);
          setDeliveryRating(json.feedback.deliveryRating);
          setComment(json.feedback.comment || "");
        }
      })
      .catch((err) =>
        setError(err instanceof Error ? err.message : "تعذر تحميل الفاتورة"),
      )
      .finally(() => setLoading(false));
  }, [params.token]);

  async function handleSubmitFeedback() {
    setSavingFb(true);
    setFbError(null);
    setFbSuccess(false);
    try {
      const res = await fetch(
        `${API_URL}/api/public/invoices/${encodeURIComponent(params.token)}/feedback`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            employeeRating,
            productRating,
            deliveryRating,
            comment,
          }),
        },
      );
      if (!res.ok) throw new Error("تعذر إرسال التقييم");
      const saved: PublicFeedback = await res.json();
      setData((prev) => (prev ? { ...prev, feedback: saved } : prev));
      setFbSuccess(true);
    } catch (err) {
      setFbError(err instanceof Error ? err.message : "حدث خطأ");
    } finally {
      setSavingFb(false);
    }
  }

  if (loading) {
    return (
      <main className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-6">
        <div className="text-center space-y-3">
          <img
            src="/logo.png"
            alt="شركة الطيب للأثاث المكتبي"
            className="h-12 w-12 rounded-2xl object-contain bg-white p-1 mx-auto animate-pulse"
          />
          <p className="text-sm font-bold text-slate-600 dark:text-slate-300">
            جاري تحميل الفاتورة الإلكترونية...
          </p>
        </div>
      </main>
    );
  }

  if (error || !data) {
    return (
      <main className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white dark:bg-slate-900 p-8 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm text-center space-y-3">
          <div className="text-4xl">🔒</div>
          <h1 className="text-lg font-black text-slate-900 dark:text-white">
            تعذر عرض الفاتورة
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {error || "الرابط غير صالح أو تم حذفه."}
          </p>
        </div>
      </main>
    );
  }

  const { invoice, items, deliveryLogs = [] } = data;
  const normalizedStatus =
    invoice.deliveryStatus === "shipped" ? "out_for_delivery" : invoice.deliveryStatus;
  const activeStepIdx = DELIVERY_STEPS.findIndex(
    (s) => s.key === normalizedStatus,
  );
  const isCancelled =
    invoice.deliveryStatus === "cancelled" || invoice.status === "cancelled";

  return (
    <main className="min-h-screen bg-slate-100 dark:bg-slate-950 print:bg-white text-slate-900 dark:text-slate-100 print:text-slate-900 py-6 sm:py-10 px-3 sm:px-6 print:p-0 transition-colors">
      <div className="max-w-4xl mx-auto space-y-6 print:max-w-full">
        {/* Top Action Bar (Hidden in print) */}
        <div className="no-print flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 px-4 sm:px-5 py-3.5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs">
          <div className="flex items-center gap-2.5">
            <span className="h-3 w-3 rounded-full bg-emerald-500 animate-pulse" />
            <span className="text-xs sm:text-sm font-bold text-slate-700 dark:text-slate-200">
              فاتورة إلكترونية موثقة — شركة الطيب للأثاث المكتبي
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleTheme}
              title={theme === "dark" ? "الوضع النهاري" : "الوضع الليلي"}
              className="h-9 w-9 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-center text-sm hover:bg-slate-200 dark:hover:bg-slate-700 transition"
            >
              {theme === "dark" ? "☀️" : "🌙"}
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-amber-500 hover:opacity-90 text-white dark:text-slate-950 text-xs font-black transition"
            >
              🖨️ طباعة / حفظ PDF
            </button>
          </div>
        </div>

        {/* Live Delivery Tracking Card */}
        <section className="no-print bg-gradient-to-br from-slate-900 via-slate-900 to-emerald-950 text-white p-6 sm:p-8 rounded-3xl shadow-lg border border-slate-800 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <span className="inline-block px-3 py-1 rounded-full text-[11px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 mb-2">
                تتبع حالة التوصيل المباشر
              </span>
              <h2 className="text-xl sm:text-2xl font-black">
                {isCancelled
                  ? "⛔ تم إلغاء الطلب"
                  : DELIVERY_LABEL_MAP[invoice.deliveryStatus] || "قيد المتابعة"}
              </h2>
              {invoice.deliveryUpdatedAt && (
                <div className="text-[11px] text-slate-300 mt-1">
                  آخر تحديث: {new Date(invoice.deliveryUpdatedAt).toLocaleString("ar-EG")}
                </div>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {invoice.deliveryDate && (
                <div className="px-4 py-2 rounded-2xl bg-white/10 border border-white/15 text-xs">
                  <span className="text-slate-300">موعد التوصيل المتوقع: </span>
                  <strong className="text-amber-400">{invoice.deliveryDate}</strong>
                </div>
              )}
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="px-3.5 py-2 rounded-2xl bg-white/10 hover:bg-white/20 border border-white/15 text-xs font-bold transition"
              >
                🔄 تحديث الحالة
              </button>
            </div>
          </div>

          {!isCancelled && (
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              {DELIVERY_STEPS.map((step, idx) => {
                const done = activeStepIdx >= idx;
                const current = activeStepIdx === idx;
                return (
                  <div
                    key={step.key}
                    className={`p-3 rounded-2xl border text-center space-y-1.5 transition ${
                      current
                        ? "bg-emerald-500/25 border-emerald-400 ring-2 ring-emerald-400/30"
                        : done
                          ? "bg-white/10 border-emerald-500/40"
                          : "bg-white/5 border-white/10 opacity-45"
                    }`}
                  >
                    <div className="text-xl">{step.icon}</div>
                    <div className="text-[11px] font-bold leading-snug">
                      {step.label}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {invoice.deliveryTrackingNote && (
            <div className="p-3.5 rounded-2xl bg-white/10 border border-white/15 text-xs sm:text-sm text-slate-100">
              <strong className="text-amber-400">آخر تحديث للتوصيل: </strong>
              {invoice.deliveryTrackingNote}
            </div>
          )}

          {deliveryLogs.length > 0 && (
            <div className="pt-3 border-t border-white/10 space-y-2">
              <div className="text-xs font-bold text-slate-300">🕒 سجل مراحل الطلب:</div>
              <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                {deliveryLogs.map((log) => (
                  <div
                    key={log.id}
                    className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white/5 border border-white/10 text-xs"
                  >
                    <div className="space-y-0.5">
                      <span className="font-bold text-emerald-300">
                        {DELIVERY_LABEL_MAP[log.status] || log.status}
                      </span>
                      {log.note && (
                        <span className="text-slate-300 mr-2">— {log.note}</span>
                      )}
                    </div>
                    <span className="text-[11px] text-slate-400">
                      {new Date(log.createdAt).toLocaleString("ar-EG")}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* Official Invoice Details */}
        <article className="printable-invoice bg-white dark:bg-slate-900 print:bg-white print:text-slate-900 p-6 sm:p-10 print:p-[10mm] rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm print:shadow-none print:border-0 space-y-6">
          <header className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-5 border-b-2 border-slate-900 dark:border-slate-700 print:border-slate-900">
            <div className="flex items-center gap-3.5">
              <img
                src="/logo.png"
                alt="شركة الطيب للأثاث المكتبي"
                className="h-14 w-14 rounded-2xl object-contain bg-white border border-slate-200 p-1 shrink-0"
              />
              <div>
                <h1 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white print:text-slate-900">
                  شركة الطيب للأثاث المكتبي
                </h1>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Altayeb Office Furniture • فاتورة إلكترونية للعميل
                </p>
              </div>
            </div>

            <div className="bg-slate-50 dark:bg-slate-950 print:bg-slate-50 px-4 py-3 rounded-2xl border border-slate-200 dark:border-slate-800 text-xs space-y-1">
              <div className="text-base font-mono font-black text-slate-900 dark:text-white print:text-slate-900">
                {invoice.invoiceNumber}
              </div>
              <div>
                تاريخ الإصدار: <strong>{invoice.invoiceDate}</strong>
              </div>
              {invoice.deliveryDate && (
                <div>
                  تاريخ التوصيل: <strong>{invoice.deliveryDate}</strong>
                </div>
              )}
            </div>
          </header>

          {/* Customer Details */}
          <section className="p-4 sm:p-5 rounded-2xl bg-slate-50 dark:bg-slate-950 print:bg-slate-50 border border-slate-200 dark:border-slate-800 space-y-2.5">
            <div className="text-xs font-black text-slate-700 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800 pb-1.5">
              بيانات العميل والتوصيل
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 text-xs sm:text-sm">
              <div>
                <span className="text-slate-500">العميل: </span>
                <strong className="text-slate-900 dark:text-white print:text-slate-900">
                  {formatCustomerDisplayName(invoice.customerName, invoice.customerGender)}
                </strong>
              </div>
              {invoice.customerCompany && (
                <div>
                  <span className="text-slate-500">الشركة / الجهة: </span>
                  <strong>{invoice.customerCompany}</strong>
                </div>
              )}
              <div>
                <span className="text-slate-500">الهاتف: </span>
                <strong className="font-mono" dir="ltr">
                  {invoice.customerPhone || "—"}
                </strong>
              </div>
              <div>
                <span className="text-slate-500">العنوان: </span>
                <strong>{invoice.customerAddress || "—"}</strong>
              </div>
            </div>
          </section>

          {/* Items Table */}
          <section className="overflow-x-auto">
            <table className="w-full text-right text-xs sm:text-sm border-collapse">
              <thead>
                <tr className="print-keep-dark bg-slate-900 dark:bg-slate-800 print:bg-slate-900 text-white">
                  <th className="py-3 px-3 rounded-tr-xl w-10">#</th>
                  <th className="py-3 px-3">الصنف والمواصفات</th>
                  <th className="py-3 px-3 w-20 text-center">الكمية</th>
                  <th className="py-3 px-3 w-28">سعر الوحدة</th>
                  <th className="py-3 px-3 rounded-tl-xl w-32">الإجمالي</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800 border-b border-slate-200 dark:border-slate-800">
                {items.map((it, idx) => (
                  <tr key={it.id} className="align-top">
                    <td className="py-3 px-3 font-mono text-slate-500">
                      {idx + 1}
                    </td>
                    <td className="py-3 px-3 space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-extrabold text-slate-900 dark:text-white print:text-slate-900">
                          {it.itemType === "bundle"
                            ? it.bundleName || it.itemTitle
                            : it.productName || it.itemTitle}
                        </span>
                        {it.itemType === "bundle" && (
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-black border ${
                              it.isCustomBundle
                                ? "bg-purple-100 text-purple-800 border-purple-200"
                                : "bg-emerald-100 text-emerald-800 border-emerald-200"
                            }`}
                          >
                            {it.isCustomBundle ? "طقم مخصص" : "طقم كامل"}
                          </span>
                        )}
                      </div>

                      {(it.variantColor ||
                        it.variantLeatherColor ||
                        it.variantDimensions ||
                        it.itemSku) && (
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                          {it.variantColor && (
                            <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700">
                              اللون: <strong>{it.variantColor}</strong>
                            </span>
                          )}
                          {it.variantLeatherColor && (
                            <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700">
                              الجلد: <strong>{it.variantLeatherColor}</strong>
                            </span>
                          )}
                          {it.variantDimensions && (
                            <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700">
                              المقاس: <strong>{it.variantDimensions}</strong>
                            </span>
                          )}
                          {it.itemSku && (
                            <span className="px-2 py-0.5 rounded-md bg-slate-50 dark:bg-slate-950 font-mono text-slate-500 border border-slate-200 dark:border-slate-800">
                              كود: {it.itemSku}
                            </span>
                          )}
                        </div>
                      )}

                      {it.components && it.components.length > 0 && (
                        <div className="mt-1.5 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-slate-50/70 dark:bg-slate-950/60">
                          <div className="px-3 py-1 bg-slate-100 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 text-[10px] font-black text-slate-600 dark:text-slate-300">
                            مكونات الطقم ({it.components.length} قطع):
                          </div>
                          <div className="divide-y divide-slate-200/70 dark:divide-slate-800">
                            {it.components.map((comp, cIdx) => (
                              <div
                                key={cIdx}
                                className="px-3 py-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px]"
                              >
                                <div className="font-bold text-slate-900 dark:text-white">
                                  <span className="inline-block px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-800 font-black ml-1.5">
                                    {comp.quantity}×
                                  </span>
                                  {comp.productName}
                                </div>
                                <div className="flex flex-wrap gap-1 text-[10px]">
                                  {comp.color && (
                                    <span className="px-1.5 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                                      اللون: {comp.color}
                                    </span>
                                  )}
                                  {comp.leatherColor && (
                                    <span className="px-1.5 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                                      الجلد: {comp.leatherColor}
                                    </span>
                                  )}
                                  {comp.dimensions && (
                                    <span className="px-1.5 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                                      المقاس: {comp.dimensions}
                                    </span>
                                  )}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-3 font-bold text-center">
                      {it.quantity}
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      {it.unitPrice.toLocaleString()} {invoice.currency === "USD" ? "$" : "ج.م"}
                    </td>
                    <td className="py-3 px-3 font-black whitespace-nowrap">
                      {it.lineTotal.toLocaleString()} {invoice.currency === "USD" ? "$" : "ج.م"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          {/* Financial Summary */}
          <section className="grid grid-cols-1 md:grid-cols-2 print:grid-cols-2 gap-5 items-start">
            <div className="print-surface p-4 rounded-2xl bg-slate-50 dark:bg-slate-950 print:bg-slate-50 border border-slate-200 dark:border-slate-800 text-xs space-y-1.5">
              <div className="font-black text-slate-700 dark:text-slate-300">
                ملاحظات الفاتورة:
              </div>
              <p className="text-slate-600 dark:text-slate-400 leading-relaxed whitespace-pre-line">
                {invoice.notes || getCustomerGreeting(invoice.customerName, invoice.customerGender)}
              </p>
            </div>

            <div className="p-4 sm:p-5 rounded-2xl bg-slate-50 dark:bg-slate-950 print:bg-slate-50 border border-slate-200 dark:border-slate-800 space-y-2 text-xs sm:text-sm">
              <div className="flex justify-between">
                <span className="text-slate-600 dark:text-slate-400">
                  إجمالي البنود:
                </span>
                <span className="font-bold">
                  {invoice.subtotal.toLocaleString()} {invoice.currency === "USD" ? "$" : "ج.م"}
                </span>
              </div>
              {invoice.discountAmount > 0 && (
                <div className="flex justify-between text-rose-600 dark:text-rose-400">
                  <span>الخصم:</span>
                  <span className="font-bold">
                    - {invoice.discountAmount.toLocaleString()} {invoice.currency === "USD" ? "$" : "ج.م"}
                  </span>
                </div>
              )}
              {invoice.taxAmount > 0 && (
                <div className="flex justify-between">
                  <span>الضريبة ({invoice.taxRate}%):</span>
                  <span className="font-bold">
                    + {invoice.taxAmount.toLocaleString()} {invoice.currency === "USD" ? "$" : "ج.م"}
                  </span>
                </div>
              )}
              {invoice.deliveryFee > 0 && (
                <div className="flex justify-between">
                  <span>التوصيل والشحن:</span>
                  <span className="font-bold">
                    + {invoice.deliveryFee.toLocaleString()} {invoice.currency === "USD" ? "$" : "ج.م"}
                  </span>
                </div>
              )}
              <div className="pt-2.5 border-t border-slate-300 dark:border-slate-700 flex justify-between text-base font-black text-slate-900 dark:text-white print:text-slate-900">
                <span>الإجمالي النهائي:</span>
                <div className="text-left">
                  <span>{invoice.totalAmount.toLocaleString()} {invoice.currency === "USD" ? "$" : "ج.م"}</span>
                  {invoice.currency === "USD" && invoice.totalAmountEgp && (
                    <div className="text-xs font-normal text-slate-500">
                      ≈ {invoice.totalAmountEgp.toLocaleString()} ج.م
                    </div>
                  )}
                </div>
              </div>
              <div className="flex justify-between text-emerald-600 dark:text-emerald-400 font-bold">
                <span>المقدم المدفوع:</span>
                <span>{invoice.paidAmount.toLocaleString()} {invoice.currency === "USD" ? "$" : "ج.م"}</span>
              </div>
              <div className="flex justify-between text-amber-600 dark:text-amber-400 font-black">
                <span>المتبقي:</span>
                <span>{invoice.remainingAmount.toLocaleString()} {invoice.currency === "USD" ? "$" : "ج.م"}</span>
              </div>
              {invoice.currency === "USD" && invoice.rateSnapshot && (
                <div className="mt-2 p-2.5 rounded-lg bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 text-xs text-amber-700 dark:text-amber-300">
                  💱 سعر الصرف المستخدم: <strong>{invoice.rateSnapshot.toFixed(2)} ج.م / $</strong>
                </div>
              )}
            </div>
          </section>
        </article>

        {/* Customer Rating Section (Linked directly to ERP) */}
        <section className="no-print bg-white dark:bg-slate-900 p-6 sm:p-8 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-5">
          <div>
            <span className="inline-block px-3 py-1 rounded-full text-[11px] font-bold bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 mb-2">
              ⭐ تقييمك يهمنا
            </span>
            <h2 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white">
              قيّم تجربتك مع شركة الطيب للأثاث المكتبي
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
              {invoice.employeeName
                ? `تقييمك لمسؤول المبيعات (${invoice.employeeName}) وجودة المنتج والتوصيل يساعدنا على تطوير خدماتنا.`
                : "تقييمك لجودة المنتج وخدمة المبيعات والتوصيل يساعدنا على تطوير خدماتنا."}
            </p>
          </div>

          {fbError && (
            <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/50 text-red-700 dark:text-red-300 text-xs font-bold">
              {fbError}
            </div>
          )}
          {fbSuccess && (
            <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 text-xs font-bold">
              ✅ شكراً لك! تم استلام تقييمك وحفظه بنجاح.
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <StarPicker
              label="تقييم مسؤول المبيعات"
              value={employeeRating}
              onChange={setEmployeeRating}
            />
            <StarPicker
              label="تقييم جودة المنتج"
              value={productRating}
              onChange={setProductRating}
            />
            <StarPicker
              label="تقييم خدمة التوصيل"
              value={deliveryRating}
              onChange={setDeliveryRating}
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1.5">
              ملاحظاتك أو اقتراحاتك (اختياري)
            </label>
            <textarea
              rows={3}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="اكتب رأيك في التعامل، جودة الأثاث، أو موعد التوصيل..."
              className="w-full px-4 py-3 rounded-2xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
            />
          </div>

          <button
            type="button"
            disabled={savingFb}
            onClick={() => void handleSubmitFeedback()}
            className="px-6 py-3 rounded-2xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-black text-sm shadow-md transition"
          >
            {savingFb
              ? "جاري الإرسال..."
              : data.feedback
                ? "💾 تحديث التقييم"
                : "⭐ إرسال التقييم"}
          </button>
        </section>
      </div>
    </main>
  );
}

export default function PublicRootInvoicePage() {
  return (
    <Suspense
      fallback={
        <main className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-6 text-sm text-slate-500">
          جاري التحميل...
        </main>
      }
    >
      <PublicInvoiceContent />
    </Suspense>
  );
}

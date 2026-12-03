"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import QRCode from "qrcode";
import { Suspense, useEffect, useState } from "react";
import { AlertBanner } from "@/components/AlertBanner";
import { FileDropzone } from "@/components/FileDropzone";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import { SendModeModal, type SendContentMode } from "@/components/SendModeModal";
import {
  API_URL,
  clearStoredAuth,
  getMediaViewUrl,
  getStoredEmployee,
  getStoredToken,
} from "@/lib/api";
import { buildWhatsAppInvoiceUrl } from "@/lib/export";
import {
  formatCustomerDisplayName,
  getCustomerGreeting,
  getCustomerSignatureLabel,
} from "@/lib/salutation";

interface InvoiceComponentItem {
  productName: string;
  variantSku: string | null;
  color: string | null;
  leatherColor: string | null;
  dimensions: string | null;
  quantity: number;
}

interface InvoiceDetail {
  invoice: {
    id: number;
    invoiceNumber: string;
    customerId: number;
    customerName: string;
    customerPhone: string | null;
    customerAddress: string | null;
    customerCompany: string | null;
    customerGender?: "male" | "female" | null;
    employeeName: string | null;
    employeePhone: string | null;
    employeeCode: string | null;
    invoiceDate: string;
    deliveryDate: string | null;
    status: string;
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
    publicToken?: string;
    warehouseId?: number | null;
    nextDueDate?: string | null;
    returnedAmount?: number;
    deliveryStatus?: string;
    deliveryTrackingNote?: string | null;
    deliveryUpdatedAt?: string | null;
    currency?: "EGP" | "USD";
    rateSnapshot?: number | null;
    totalAmountEgp?: number | null;
  };
  payments?: {
    id: number;
    receiptNumber: string;
    amount: number;
    paymentMethod: string;
    paymentDate: string;
    nextDueDate: string | null;
    referenceNumber: string | null;
    receiptUrl: string | null;
    notes: string | null;
    createdByName: string | null;
  }[];
  returns?: {
    id: number;
    returnNumber: string;
    returnType: "return" | "exchange";
    warehouseName: string | null;
    restocked: boolean;
    refundAmount: number;
    reason: string | null;
    returnDate: string;
    createdByName: string | null;
    items: {
      id: number;
      itemTitle: string;
      quantity: number;
      unitPrice: number;
      lineTotal: number;
    }[];
  }[];
  items: {
    id: number;
    itemType: "product" | "bundle";
    productId?: number | null;
    variantId?: number | null;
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
    components?: InvoiceComponentItem[];
  }[];
}

const STATUS_LABELS: Record<string, string> = {
  draft: "مسودة",
  confirmed: "مؤكدة",
  partially_paid: "مدفوعة جزئياً",
  paid: "مدفوعة بالكامل",
  delivered: "تم التسليم",
  cancelled: "ملغاة",
};

function InvoiceDetailContent() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [data, setData] = useState<InvoiceDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [waSending, setWaSending] = useState(false);
  const [waMsg, setWaMsg] = useState<string | null>(null);
  const [sendModeChannel, setSendModeChannel] = useState<"whatsapp" | "share" | null>(null);

  function buildInvoiceText(): string {
    if (!data) return "";
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    const linkLine = data.invoice.publicToken
      ? `\n\n🔗 رابط المعاينة الإلكتروني:\n${origin}/${data.invoice.publicToken}`
      : "";
    return [
      `السلام عليكم أ/ ${data.invoice.customerName} 🌿`,
      `تفاصيل الفاتورة:`,
      ``,
      `🧾 رقم الفاتورة: ${data.invoice.invoiceNumber}`,
      `💵 الإجمالي: ${Number(data.invoice.totalAmount).toLocaleString("ar-EG")} ج.م`,
      `✅ المدفوع: ${Number(data.invoice.paidAmount).toLocaleString("ar-EG")} ج.م`,
      `⏳ المتبقي: ${Number(data.invoice.remainingAmount).toLocaleString("ar-EG")} ج.م${linkLine}`,
      ``,
      `مع تحيات شركة الطيب للأثاث المكتبي`,
    ].join("\n");
  }

  async function handleInvoiceSendMode(mode: SendContentMode) {
    if (!data || !sendModeChannel) return;
    const channel = sendModeChannel;
    const token = getStoredToken();
    if (!token) return;
    const text = buildInvoiceText();

    if (channel === "whatsapp") {
      setWaSending(true);
      setWaMsg(null);
      setError(null);
      try {
        if (mode === "text") {
          const res = await fetch(`${API_URL}/api/whatsapp/send`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({
              phone: data.invoice.customerPhone,
              text,
            }),
          });
          const resData = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(resData.message || "تعذر إرسال الرسالة عبر واتساب");
          setWaMsg("تم إرسال رسالة الفاتورة عبر واتساب بنجاح.");
        } else {
          const res = await fetch(`${API_URL}/api/whatsapp/send-invoice`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({
              invoiceId: data.invoice.id,
              phone: data.invoice.customerPhone,
              caption: mode === "pdf" ? "" : text,
            }),
          });
          const resData = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(resData.message || "تعذر إرسال الفاتورة عبر واتساب");
          setWaMsg(
            mode === "pdf"
              ? "تم إرسال ملف الفاتورة PDF عبر واتساب بنجاح."
              : "تم إرسال الفاتورة PDF + الرسالة عبر واتساب بنجاح.",
          );
        }
        setSendModeChannel(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : "فشل الإرسال عبر واتساب");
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
          await navigator.share({ text });
          return;
        } catch (err) {
          if (err instanceof DOMException && err.name === "AbortError") return;
        }
      }
      handleCopyPublicLink();
      return;
    }

    if (typeof navigator !== "undefined" && navigator.share) {
      try {
        const pdfRes = await fetch(
          `${API_URL}/api/whatsapp/invoices/${data.invoice.id}/pdf`,
          { headers: { Authorization: `Bearer ${token}` } },
        );
        if (pdfRes.ok) {
          const pdfBlob = await pdfRes.blob();
          const pdfFile = new File(
            [pdfBlob],
            `Invoice-${data.invoice.invoiceNumber}.pdf`,
            { type: "application/pdf" },
          );
          if (navigator.canShare && navigator.canShare({ files: [pdfFile] })) {
            await navigator.share(
              mode === "pdf" ? { files: [pdfFile] } : { files: [pdfFile], text },
            );
            return;
          }
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
      }
    }
    handleCopyPublicLink();
  }

  async function handleSendDeliveryWhatsApp() {
    if (!data) return;
    const token = getStoredToken();
    if (!token) return;
    setWaSending(true);
    setWaMsg(null);
    setError(null);
    try {
      const origin = typeof window !== "undefined" ? window.location.origin : "";
      const deliveryLabels: Record<string, string> = {
        pending: "⏳ قيد الانتظار",
        preparing: "🛠️ قيد التجهيز",
        ready: "📦 جاهز للتسليم",
        out_for_delivery: "🚚 في الطريق للعميل",
        delivered: "✅ تم التسليم",
      };
      const statusLabel =
        deliveryLabels[data.invoice.deliveryStatus || "pending"] ||
        data.invoice.deliveryStatus ||
        "قيد التجهيز";
      const trackLine = data.invoice.publicToken
        ? `\n\n🔗 متابعة الطلب والفاتورة:\n${origin}/${data.invoice.publicToken}`
        : "";
      const noteLine = data.invoice.deliveryTrackingNote
        ? `\n📝 ملاحظة: ${data.invoice.deliveryTrackingNote}`
        : "";
      const text = [
        `أهلاً بحضرتك أ/ ${data.invoice.customerName} 🚚`,
        `تحديث حالة تسليم طلبك (فاتورة رقم: ${data.invoice.invoiceNumber}):`,
        `📌 الحالة الحالية: ${statusLabel}${noteLine}${trackLine}`,
        ``,
        `مع تحيات شركة الطيب للأثاث المكتبي`,
      ].join("\n");
      const res = await fetch(`${API_URL}/api/whatsapp/send`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          phone: data.invoice.customerPhone,
          text,
        }),
      });
      const resData = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(resData.message || "تعذر إرسال حالة التسليم عبر واتساب");
      setWaMsg("تم إرسال حالة التسليم عبر واتساب بنجاح.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "فشل الإرسال عبر واتساب");
    } finally {
      setWaSending(false);
    }
  }

  const [deliveryStatus, setDeliveryStatus] = useState("pending");
  const [deliveryNote, setDeliveryNote] = useState("");
  const [savingDelivery, setSavingDelivery] = useState(false);
  const [deliveryMsg, setDeliveryMsg] = useState<string | null>(null);

  // Payment modal
  const [showPayModal, setShowPayModal] = useState(false);
  const [payAmount, setPayAmount] = useState("");
  const [payMethod, setPayMethod] = useState("cash");
  const [payDate, setPayDate] = useState("");
  const [payNextDue, setPayNextDue] = useState("");
  const [payRef, setPayRef] = useState("");
  const [payNotes, setPayNotes] = useState("");
  const [payFile, setPayFile] = useState<File | null>(null);
  const [savingPay, setSavingPay] = useState(false);

  // Return/Exchange modal
  const [showRetModal, setShowRetModal] = useState(false);
  const [retType, setRetType] = useState<"return" | "exchange">("return");
  const [retWarehouseId, setRetWarehouseId] = useState("");
  const [retRestock, setRetRestock] = useState(true);
  const [retReason, setRetReason] = useState("");
  const [retRefund, setRetRefund] = useState("0");
  const [retSelectedIds, setRetSelectedIds] = useState<number[]>([]);
  const [warehouses, setWarehouses] = useState<{ id: number; name: string }[]>([]);
  const [savingRet, setSavingRet] = useState(false);

  useEffect(() => {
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

    fetch(`${API_URL}/api/invoices/${params.id}`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(async (res) => {
        if (res.status === 401) {
          clearStoredAuth();
          router.replace("/login");
          return;
        }
        if (!res.ok) throw new Error("تعذر تحميل الفاتورة");
        const json: InvoiceDetail = await res.json();
        setData(json);
        setDeliveryStatus(json.invoice.deliveryStatus || "pending");
        setDeliveryNote(json.invoice.deliveryTrackingNote || "");
        if (json.invoice.publicToken && typeof window !== "undefined") {
          const publicUrl = `${window.location.origin}/${json.invoice.publicToken}`;
          QRCode.toDataURL(publicUrl, { width: 140, margin: 1 })
            .then(setQrDataUrl)
            .catch(() => {});
        }
      })
      .catch((err) =>
        setError(err instanceof Error ? err.message : "خطأ غير متوقع"),
      )
      .finally(() => setLoading(false));
  }, [params.id, router]);

  async function handleSaveDelivery() {
    const token = getStoredToken();
    if (!token || !data) return;
    setSavingDelivery(true);
    setDeliveryMsg(null);
    setError(null);
    try {
      const res = await fetch(
        `${API_URL}/api/invoices/${data.invoice.id}/delivery`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            deliveryStatus,
            deliveryTrackingNote: deliveryNote,
          }),
        },
      );
      if (!res.ok) throw new Error("فشل تحديث حالة التوصيل");
      const updated: InvoiceDetail = await res.json();
      setData(updated);
      setDeliveryMsg("تم تحديث حالة التوصيل وظهورها للعميل بنجاح");
    } catch (err) {
      setError(err instanceof Error ? err.message : "فشل التحديث");
    } finally {
      setSavingDelivery(false);
    }
  }

  function handleCopyPublicLink() {
    if (!data?.invoice.publicToken || typeof window === "undefined") return;
    const url = `${window.location.origin}/${data.invoice.publicToken}`;
    navigator.clipboard?.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  }

  if (loading) {
    return (
      <main className="max-w-5xl mx-auto px-4 py-10">
        <LoadingSkeleton rows={5} />
      </main>
    );
  }

  if (!data) {
    return (
      <main className="max-w-3xl mx-auto px-4 py-16 space-y-4">
        <AlertBanner type="error" message={error || "الفاتورة غير موجودة"} />
        <Link href="/crm/invoices" className="text-sm font-bold text-amber-600">
          ← العودة للفواتير
        </Link>
      </main>
    );
  }

  const { invoice, items } = data;

  return (
    <main className="max-w-5xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-6">
      {/* Action Toolbar (Hidden when printing) */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/crm/invoices"
            className="px-4 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs font-bold"
          >
            ← كل الفواتير
          </Link>
          <Link
            href={`/crm/invoices/${invoice.id}/edit`}
            className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black transition"
          >
            ✏️ تعديل الفاتورة
          </Link>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {invoice.publicToken && (
            <>
              <button
                type="button"
                onClick={handleCopyPublicLink}
                className="px-4 py-2 rounded-xl bg-sky-100 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 text-xs font-bold hover:bg-sky-200 transition"
              >
                {copied ? "✅ تم نسخ رابط العميل" : "🔗 نسخ رابط الفاتورة للعميل"}
              </button>
              <Link
                href={`/${invoice.publicToken}`}
                target="_blank"
                className="px-4 py-2 rounded-xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-xs font-bold hover:bg-emerald-200 transition"
              >
                🌐 معاينة صفحة العميل
              </Link>
              <button
                type="button"
                disabled={waSending}
                onClick={() => setSendModeChannel("whatsapp")}
                className="px-4 py-2 rounded-xl bg-green-600 hover:bg-green-500 text-white text-xs font-bold shadow-xs transition disabled:opacity-50"
              >
                {waSending ? "جاري الإرسال..." : "📄 إرسال الفاتورة واتساب"}
              </button>
              <button
                type="button"
                onClick={() => void handleSendDeliveryWhatsApp()}
                disabled={waSending}
                className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold shadow-xs transition disabled:opacity-50"
              >
                🚚 إرسال حالة التسليم واتساب
              </button>
              <button
                type="button"
                onClick={() => setSendModeChannel("share")}
                className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold shadow-xs transition"
              >
                ↗️ مشاركة الفاتورة
              </button>
              {waMsg && (
                <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400">
                  ✅ {waMsg}
                </span>
              )}
            </>
          )}
          <button
            type="button"
            onClick={() => window.print()}
            className="px-5 py-2.5 rounded-xl bg-slate-900 dark:bg-emerald-600 hover:opacity-90 text-white text-xs sm:text-sm font-black shadow-md transition"
          >
            🖨️ طباعة الفاتورة / حفظ PDF
          </button>
        </div>
      </div>

      {/* Delivery Status Control Panel (Hidden when printing) */}
      <section className="no-print bg-white dark:bg-slate-900 p-5 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-black text-slate-900 dark:text-white">
              🚚 التحكم في حالة التوصيل (تتحدث مباشرة في صفحة العميل)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              حدّث مرحلة التوصيل وأضف ملاحظة متابعة لتظهر للعميل عبر رمز QR أو الرابط المشفر
            </p>
          </div>
        </div>
        {deliveryMsg && (
          <AlertBanner
            type="success"
            message={deliveryMsg}
            onDismiss={() => setDeliveryMsg(null)}
          />
        )}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
          <div>
            <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
              مرحلة التوصيل الحالية
            </label>
            <select
              value={deliveryStatus}
              onChange={(e) => setDeliveryStatus(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs sm:text-sm font-bold"
            >
              <option value="pending">📝 تم تأكيد الطلب</option>
              <option value="preparing">🏭 جاري التجهيز</option>
              <option value="shipped">🚚 تم الشحن</option>
              <option value="out_for_delivery">📦 مع مندوب التوصيل</option>
              <option value="delivered">✅ تم التسليم</option>
              <option value="cancelled">⛔ ملغى</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">
              ملاحظة التتبع للعميل
            </label>
            <input
              type="text"
              value={deliveryNote}
              onChange={(e) => setDeliveryNote(e.target.value)}
              placeholder="مثال: الشحنة خرجت مع المندوب وسيتواصل معك..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs sm:text-sm"
            />
          </div>
          <button
            type="button"
            disabled={savingDelivery}
            onClick={() => void handleSaveDelivery()}
            className="py-2.5 px-5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs sm:text-sm font-black transition"
          >
            {savingDelivery ? "جاري التحديث..." : "💾 حفظ حالة التوصيل"}
          </button>
        </div>
      </section>

      {/* Payments & Installments Panel (Hidden when printing) */}
      <section className="no-print bg-white dark:bg-slate-900 p-5 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-black text-slate-900 dark:text-white">
              💵 سجل الدفعات والأقساط وإيصالات القبض
            </h2>
            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 mt-1">
              <span>المدفوع: <strong className="text-emerald-600">{invoice.paidAmount.toLocaleString()} {invoice.currency === "USD" ? "$" : "ج.م"}</strong></span>
              <span>المتبقي: <strong className="text-amber-600">{invoice.remainingAmount.toLocaleString()} {invoice.currency === "USD" ? "$" : "ج.م"}</strong></span>
              {invoice.nextDueDate && invoice.remainingAmount > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-red-100 dark:bg-red-950/60 text-red-700 dark:text-red-300 font-bold">
                  ⏰ استحقاق القسط القادم: {String(invoice.nextDueDate).slice(0, 10)}
                </span>
              )}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setPayAmount(invoice.remainingAmount > 0 ? String(invoice.remainingAmount) : "");
                setPayDate(new Date().toISOString().slice(0, 10));
                setShowPayModal(true);
              }}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black transition"
            >
              ➕ تسجيل دفعة / قسط
            </button>
            <button
              type="button"
              onClick={async () => {
                const token = getStoredToken();
                if (token && warehouses.length === 0) {
                  const wRes = await fetch(`${API_URL}/api/inventory/warehouses`, {
                    headers: { Authorization: `Bearer ${token}` },
                  });
                  if (wRes.ok) setWarehouses(await wRes.json());
                }
                if (invoice.warehouseId) setRetWarehouseId(String(invoice.warehouseId));
                setRetSelectedIds(items.map((i) => i.id));
                setRetRefund(String(items.reduce((s, i) => s + i.lineTotal, 0)));
                setShowRetModal(true);
              }}
              className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-black transition"
            >
              ↩️ تسجيل مرتجع / استبدال
            </button>
          </div>
        </div>

        {(data.payments || []).length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500">
                <tr>
                  <th className="p-2.5">رقم الإيصال</th>
                  <th className="p-2.5">المبلغ</th>
                  <th className="p-2.5">الطريقة</th>
                  <th className="p-2.5">التاريخ</th>
                  <th className="p-2.5">المرجع / ملاحظات</th>
                  <th className="p-2.5">الإيصال</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {(data.payments || []).map((p) => {
                  const methodLabels: Record<string, string> = {
                    cash: "💵 كاش",
                    bank_transfer: "🏦 تحويل بنكي",
                    instapay: "⚡ إنستاباي",
                    cheque: "📝 شيك",
                  };
                  return (
                    <tr key={p.id}>
                      <td className="p-2.5 font-mono font-bold">{p.receiptNumber}</td>
                      <td className="p-2.5 font-black text-emerald-600">
                        {p.amount.toLocaleString()} {invoice.currency === "USD" ? "$" : "ج.م"}
                      </td>
                      <td className="p-2.5">{methodLabels[p.paymentMethod] || p.paymentMethod}</td>
                      <td className="p-2.5">{p.paymentDate?.slice(0, 10)}</td>
                      <td className="p-2.5 text-slate-500">
                        {[p.referenceNumber, p.notes].filter(Boolean).join(" — ") || "—"}
                      </td>
                      <td className="p-2.5">
                        {p.receiptUrl ? (
                          <a
                            href={getMediaViewUrl(p.receiptUrl)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-sky-600 dark:text-sky-400 font-bold hover:underline"
                          >
                            📎 عرض المرفق
                          </a>
                        ) : (
                          "—"
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {(data.returns || []).length > 0 && (
          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
            <div className="text-xs font-black text-rose-600 dark:text-rose-400">
              🔄 المرتجعات والاستبدالات المسجلة (إجمالي الخصم: {(invoice.returnedAmount || 0).toLocaleString()} {invoice.currency === "USD" ? "$" : "ج.م"})
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {(data.returns || []).map((r) => (
                <div
                  key={r.id}
                  className="p-3 rounded-xl bg-rose-50/60 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-900/40 text-xs space-y-1"
                >
                  <div className="flex items-center justify-between font-bold">
                    <span>
                      {r.returnNumber} • {r.returnType === "exchange" ? "استبدال" : "مرتجع"}
                    </span>
                    <span className="text-rose-700 dark:text-rose-300">
                      -{r.refundAmount.toLocaleString()} {invoice.currency === "USD" ? "$" : "ج.م"}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {r.returnDate?.slice(0, 10)} •{" "}
                    {r.restocked ? `✅ أُعيد للمخزن (${r.warehouseName || ""})` : "بدون إعادة للمخزن"}
                  </div>
                  {r.reason && <div className="text-[11px]">السبب: {r.reason}</div>}
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Printable Official Invoice Sheet (Multi-page A4 safe) */}
      <article className="printable-invoice bg-white text-slate-900 p-6 sm:p-10 print:p-0 rounded-3xl border border-slate-200 shadow-sm print:shadow-none print:border-0 print:rounded-none space-y-6">
        {/* Company & Invoice Header */}
        <header className="print-avoid-break flex flex-col sm:flex-row print:flex-row sm:items-start print:items-start justify-between gap-4 pb-5 border-b-2 border-slate-900">
          <div className="flex items-center gap-3.5">
            <img
              src="/logo.png"
              alt="شركة الطيب للأثاث المكتبي"
              className="h-14 w-14 rounded-2xl object-contain bg-white border border-slate-200 p-1 shrink-0"
            />
            <div>
              <h1 className="text-xl sm:text-2xl font-black text-slate-900">
                شركة الطيب للأثاث المكتبي
              </h1>
              <p className="text-xs text-slate-500 mt-0.5">
                Altayeb Office Furniture • فاتورة مبيعات رسمية
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="sm:text-left print:text-left space-y-1 text-xs bg-slate-50 px-4 py-3 rounded-2xl border border-slate-200">
              <div className="text-base font-mono font-black text-slate-900 flex items-center gap-2">
                {invoice.invoiceNumber}
                {invoice.currency === "USD" && (
                  <span className="text-[11px] font-bold bg-green-100 text-green-700 px-2 py-0.5 rounded-full">
                    🇺🇸 USD
                  </span>
                )}
              </div>
              <div>
                الحالة:{" "}
                <strong className="text-amber-700">
                  {STATUS_LABELS[invoice.status] || invoice.status}
                </strong>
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

            {qrDataUrl && (
              <div className="p-2 rounded-2xl bg-white border border-slate-200 text-center shrink-0">
                <img
                  src={qrDataUrl}
                  alt="QR Code لتتبع الفاتورة"
                  className="h-20 w-20 mx-auto"
                />
                <div className="text-[9px] font-bold text-slate-500 mt-1">
                  امسح لمتابعة التوصيل
                </div>
              </div>
            )}
          </div>
        </header>

        {/* Formal Customer Info Section */}
        <section className="print-avoid-break p-4 sm:p-5 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
          <div className="text-xs font-black text-slate-700 border-b border-slate-200 pb-1.5">
            بيانات العميل والتوصيل
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 print:grid-cols-2 gap-x-6 gap-y-2 text-xs sm:text-sm">
            <div className="flex items-center gap-2">
              <span className="text-slate-500 font-semibold shrink-0">
                اسم العميل:
              </span>
              <span className="font-black text-slate-900">
                {formatCustomerDisplayName(invoice.customerName, invoice.customerGender)}
              </span>
            </div>
            {invoice.customerCompany && (
              <div className="flex items-center gap-2">
                <span className="text-slate-500 font-semibold shrink-0">
                  الشركة / الجهة:
                </span>
                <span className="font-bold text-slate-800">
                  {invoice.customerCompany}
                </span>
              </div>
            )}
            <div className="flex items-center gap-2">
              <span className="text-slate-500 font-semibold shrink-0">
                رقم الهاتف:
              </span>
              <span className="font-bold text-slate-800 font-mono" dir="ltr">
                {invoice.customerPhone || "—"}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-slate-500 font-semibold shrink-0">
                العنوان:
              </span>
              <span className="font-bold text-slate-800">
                {invoice.customerAddress || "—"}
              </span>
            </div>
          </div>
        </section>

        {/* Line Items Table (Without Type Column, With Clear Variant & Set Components) */}
        <section className="overflow-x-auto print:overflow-visible">
          <table className="print-items-table w-full text-right text-xs sm:text-sm border-collapse">
            <thead>
              <tr className="bg-slate-900 text-white">
                <th className="py-3 px-3 rounded-tr-xl w-10">#</th>
                <th className="py-3 px-3">الصنف والمواصفات</th>
                <th className="py-3 px-3 w-20 text-center">الكمية</th>
                <th className="py-3 px-3 w-28">سعر الوحدة</th>
                <th className="py-3 px-3 rounded-tl-xl w-32">الإجمالي</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 border-b border-slate-200">
              {items.map((it, idx) => (
                <tr key={it.id} className="align-top">
                  <td className="py-3 px-3 font-mono text-slate-500">
                    {idx + 1}
                  </td>
                  <td className="py-3 px-3 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-extrabold text-slate-900">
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
                      {it.bundleVariantTitle && (
                        <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                          الموديل / المقاس: {it.bundleVariantTitle}
                        </span>
                      )}
                    </div>

                    {/* Clear Product Variant Specs */}
                    {(it.variantColor ||
                      it.variantLeatherColor ||
                      it.variantDimensions ||
                      it.itemSku) && (
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                        {it.variantColor && (
                          <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200">
                            <strong className="text-slate-500">اللون:</strong>{" "}
                            {it.variantColor}
                          </span>
                        )}
                        {it.variantLeatherColor && (
                          <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200">
                            <strong className="text-slate-500">الجلد:</strong>{" "}
                            {it.variantLeatherColor}
                          </span>
                        )}
                        {it.variantDimensions && (
                          <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200">
                            <strong className="text-slate-500">المقاس:</strong>{" "}
                            {it.variantDimensions}
                          </span>
                        )}
                        {it.itemSku && (
                          <span className="px-2 py-0.5 rounded-md bg-slate-50 text-slate-500 font-mono border border-slate-200">
                            كود: {it.itemSku}
                          </span>
                        )}
                      </div>
                    )}

                    {/* Organized Set Components Table */}
                    {it.components && it.components.length > 0 && (
                      <div className="mt-2 rounded-xl border border-slate-200 overflow-hidden bg-slate-50/70">
                        <div className="px-3 py-1.5 bg-slate-100 border-b border-slate-200 text-[10px] font-black text-slate-600">
                          مكونات الطقم التفصيلية ({it.components.length} قطع):
                        </div>
                        <div className="divide-y divide-slate-200/70">
                          {it.components.map((comp, cIdx) => (
                            <div
                              key={cIdx}
                              className="px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px]"
                            >
                              <div className="font-bold text-slate-900">
                                <span className="inline-block px-1.5 py-0.5 rounded bg-slate-200 text-slate-800 font-black ml-1.5">
                                  {comp.quantity}×
                                </span>
                                {comp.productName}
                              </div>
                              <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                                {comp.color && (
                                  <span className="px-2 py-0.5 rounded bg-white border border-slate-200 text-slate-700">
                                    اللون: <strong>{comp.color}</strong>
                                  </span>
                                )}
                                {comp.leatherColor && (
                                  <span className="px-2 py-0.5 rounded bg-white border border-slate-200 text-slate-700">
                                    الجلد: <strong>{comp.leatherColor}</strong>
                                  </span>
                                )}
                                {comp.dimensions && (
                                  <span className="px-2 py-0.5 rounded bg-white border border-slate-200 text-slate-700">
                                    المقاس: <strong>{comp.dimensions}</strong>
                                  </span>
                                )}
                                {comp.variantSku && (
                                  <span className="px-2 py-0.5 rounded bg-white border border-slate-200 font-mono text-slate-500">
                                    {comp.variantSku}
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

        {/* Financial Summary & Notes (Side-by-side even in print) */}
        <section className="print-avoid-break grid grid-cols-1 md:grid-cols-2 print:grid-cols-2 gap-5 items-start">
          <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 text-xs space-y-1.5 h-full">
            <div className="font-black text-slate-700">ملاحظات وشروط الفاتورة:</div>
            <p className="text-slate-600 leading-relaxed whitespace-pre-line">
              {invoice.notes || "لا توجد ملاحظات إضافية."}
            </p>
          </div>

          <div className="p-4 sm:p-5 rounded-2xl bg-slate-50 border border-slate-200 space-y-2 text-xs sm:text-sm">
            <div className="flex justify-between">
              <span className="text-slate-600">إجمالي البنود:</span>
              <span className="font-bold">
                {invoice.subtotal.toLocaleString()} {invoice.currency === "USD" ? "$" : "ج.م"}
              </span>
            </div>
            {invoice.discountAmount > 0 && (
              <div className="flex justify-between text-rose-700">
                <span>
                  الخصم (
                  {invoice.discountType === "percent"
                    ? `${invoice.discountValue}%`
                    : "مبلغ"}
                  ):
                </span>
                <span className="font-bold">
                  - {invoice.discountAmount.toLocaleString()} {invoice.currency === "USD" ? "$" : "ج.م"}
                </span>
              </div>
            )}
            {invoice.taxAmount > 0 && (
              <div className="flex justify-between text-slate-700">
                <span>الضريبة ({invoice.taxRate}%):</span>
                <span className="font-bold">
                  + {invoice.taxAmount.toLocaleString()} {invoice.currency === "USD" ? "$" : "ج.م"}
                </span>
              </div>
            )}
            {invoice.deliveryFee > 0 && (
              <div className="flex justify-between text-slate-700">
                <span>التوصيل والشحن:</span>
                <span className="font-bold">
                  + {invoice.deliveryFee.toLocaleString()} {invoice.currency === "USD" ? "$" : "ج.م"}
                </span>
              </div>
            )}
            <div className="pt-2.5 border-t border-slate-300 flex justify-between text-base font-black text-slate-900">
              <span>الإجمالي النهائي:</span>
              <div className="text-right">
                <span>{invoice.totalAmount.toLocaleString()} {invoice.currency === "USD" ? "$" : "ج.م"}</span>
                {invoice.currency === "USD" && invoice.totalAmountEgp && (
                  <div className="text-xs font-normal text-slate-500">
                    ≈ {invoice.totalAmountEgp.toLocaleString()} ج.م
                  </div>
                )}
              </div>
            </div>
            <div className="flex justify-between text-emerald-700 font-bold">
              <span>المقدم المدفوع:</span>
              <span>{invoice.paidAmount.toLocaleString()} {invoice.currency === "USD" ? "$" : "ج.م"}</span>
            </div>
            <div className="flex justify-between text-amber-700 font-black">
              <span>المتبقي:</span>
              <span>{invoice.remainingAmount.toLocaleString()} {invoice.currency === "USD" ? "$" : "ج.م"}</span>
            </div>
            {invoice.currency === "USD" && invoice.rateSnapshot && (
              <div className="mt-2 p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-700">
                💱 سعر الصرف المستخدم: <strong>{invoice.rateSnapshot.toFixed(2)} ج.م / $</strong>
                {" "}(شامل هامش الأمان)
              </div>
            )}
          </div>
        </section>

        {/* Bottom Sales Representative & Signatures */}
        <footer className="print-avoid-break pt-5 border-t border-slate-200 space-y-6">
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div>
              <span className="text-slate-500 font-semibold">مسؤول المبيعات: </span>
              <strong className="text-slate-900">
                {invoice.employeeName || "قسم المبيعات"}
              </strong>
            </div>
            {invoice.employeeCode && (
              <div className="font-mono text-slate-600">
                الكود: <strong>{invoice.employeeCode}</strong>
              </div>
            )}
            {invoice.employeePhone && (
              <div className="text-slate-600" dir="ltr">
                📞 <strong>{invoice.employeePhone}</strong>
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-6 text-center text-xs text-slate-500 pt-2">
            <div className="space-y-6">
              <div className="font-bold text-slate-700">توقيع مسؤول المبيعات</div>
              <div className="border-b border-dashed border-slate-400 w-44 mx-auto" />
            </div>
            <div className="space-y-6">
              <div className="font-bold text-slate-700">
                {getCustomerSignatureLabel(invoice.customerGender)}
              </div>
              <div className="border-b border-dashed border-slate-400 w-44 mx-auto" />
            </div>
          </div>
          <div className="text-center text-[11px] text-slate-500 pt-2">
            {getCustomerGreeting(invoice.customerName, invoice.customerGender)}
          </div>
        </footer>
      </article>

      {/* Record Payment Modal */}
      <SendModeModal
        open={sendModeChannel !== null}
        channel={sendModeChannel || "whatsapp"}
        docLabel="الفاتورة"
        busy={waSending}
        onSelect={(mode) => void handleInvoiceSendMode(mode)}
        onClose={() => setSendModeChannel(null)}
      />
      {showPayModal && (
        <div className="no-print fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const token = getStoredToken();
              if (!token) return;
              setSavingPay(true);
              setError(null);
              try {
                let receiptUrl: string | null = null;
                let receiptPublicId: string | null = null;
                if (payFile) {
                  const fd = new FormData();
                  fd.append("file", payFile);
                  const upRes = await fetch(`${API_URL}/api/media/upload`, {
                    method: "POST",
                    headers: { Authorization: `Bearer ${token}` },
                    body: fd,
                  });
                  if (upRes.ok) {
                    const up = await upRes.json();
                    receiptUrl = up.url || null;
                    receiptPublicId = up.publicId || null;
                  }
                }
                const res = await fetch(`${API_URL}/api/invoices/${invoice.id}/payments`, {
                  method: "POST",
                  headers: {
                    "Content-Type": "application/json",
                    Authorization: `Bearer ${token}`,
                  },
                  body: JSON.stringify({
                    amount: Number(payAmount),
                    paymentMethod: payMethod,
                    paymentDate: payDate || undefined,
                    nextDueDate: payNextDue || null,
                    referenceNumber: payRef || undefined,
                    receiptUrl,
                    receiptPublicId,
                    notes: payNotes || undefined,
                  }),
                });
                const body = await res.json();
                if (!res.ok) throw new Error(body.message || "فشل تسجيل الدفعة");
                setData(body);
                setShowPayModal(false);
                setPayFile(null);
                setPayRef("");
                setPayNotes("");
                window.dispatchEvent(new Event("altayeb-notifications-refresh"));
              } catch (err) {
                setError(err instanceof Error ? err.message : "فشل تسجيل الدفعة");
              } finally {
                setSavingPay(false);
              }
            }}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl max-w-lg w-full p-6 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-black">💵 تسجيل دفعة / إيصال قبض</h3>
              <button type="button" onClick={() => setShowPayModal(false)} className="text-slate-400">
                ✕
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold mb-1">المبلغ المدفوع ({invoice.currency === "USD" ? "$" : "ج.م"}) *</label>
                <input
                  type="number"
                  min={1}
                  step="0.01"
                  required
                  value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-bold mb-1">طريقة الدفع</label>
                <select
                  value={payMethod}
                  onChange={(e) => setPayMethod(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
                >
                  <option value="cash">💵 كاش</option>
                  <option value="bank_transfer">🏦 تحويل بنكي</option>
                  <option value="instapay">⚡ إنستاباي</option>
                  <option value="cheque">📝 شيك</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold mb-1">تاريخ الدفع</label>
                <input
                  type="date"
                  value={payDate}
                  onChange={(e) => setPayDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-bold mb-1">موعد استحقاق القسط القادم</label>
                <input
                  type="date"
                  value={payNextDue}
                  onChange={(e) => setPayNextDue(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold mb-1">رقم المرجع / الشيك / التحويل</label>
              <input
                value={payRef}
                onChange={(e) => setPayRef(e.target.value)}
                placeholder="اختياري..."
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
              />
            </div>

            <FileDropzone
              label="مرفق إيصال القبض / التحويل (اختياري)"
              file={payFile}
              onFileChange={setPayFile}
              compact
            />

            <div>
              <label className="block text-xs font-bold mb-1">ملاحظات</label>
              <input
                value={payNotes}
                onChange={(e) => setPayNotes(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowPayModal(false)}
                className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-bold"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={savingPay}
                className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black disabled:opacity-50"
              >
                {savingPay ? "جاري الحفظ..." : "✓ حفظ الدفعة"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Sales Return / Exchange Modal */}
      {showRetModal && (
        <div className="no-print fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const token = getStoredToken();
              if (!token) return;
              const chosen = items.filter((it) => retSelectedIds.includes(it.id));
              if (chosen.length === 0) {
                setError("يرجى اختيار صنف واحد على الأقل للمرتجع");
                return;
              }
              setSavingRet(true);
              setError(null);
              try {
                const res = await fetch(`${API_URL}/api/invoices/${invoice.id}/returns`, {
                  method: "POST",
                  headers: {
                    "Content-Type": "application/json",
                    Authorization: `Bearer ${token}`,
                  },
                  body: JSON.stringify({
                    returnType: retType,
                    warehouseId: retWarehouseId ? Number(retWarehouseId) : null,
                    restock: Boolean(retWarehouseId && retRestock),
                    refundAmount: Number(retRefund || 0),
                    reason: retReason,
                    items: chosen.map((c) => ({
                      productId: c.productId || null,
                      variantId: c.variantId || null,
                      itemTitle: c.itemTitle,
                      quantity: c.quantity,
                      unitPrice: c.unitPrice,
                    })),
                  }),
                });
                const body = await res.json();
                if (!res.ok) throw new Error(body.message || "فشل تسجيل المرتجع");
                setData(body);
                setShowRetModal(false);
                setRetReason("");
                window.dispatchEvent(new Event("altayeb-notifications-refresh"));
              } catch (err) {
                setError(err instanceof Error ? err.message : "فشل تسجيل المرتجع");
              } finally {
                setSavingRet(false);
              }
            }}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl max-w-lg w-full p-6 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-black">↩️ تسجيل مرتجع أو استبدال</h3>
              <button type="button" onClick={() => setShowRetModal(false)} className="text-slate-400">
                ✕
              </button>
            </div>

            <div className="flex gap-2">
              {(
                [
                  { k: "return", label: "↩️ مرتجع مبيعات" },
                  { k: "exchange", label: "🔄 استبدال" },
                ] as const
              ).map((t) => (
                <button
                  key={t.k}
                  type="button"
                  onClick={() => setRetType(t.k)}
                  className={`flex-1 py-2 rounded-xl text-xs font-bold border ${
                    retType === t.k
                      ? "bg-rose-600 text-white border-rose-600"
                      : "bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div className="space-y-1.5 max-h-40 overflow-y-auto p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60">
              <div className="text-xs font-bold text-slate-500">الأصناف المرتجعة:</div>
              {items.map((it) => {
                const checked = retSelectedIds.includes(it.id);
                return (
                  <label key={it.id} className="flex items-center justify-between text-xs cursor-pointer py-1">
                    <span className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => {
                          const next = e.target.checked
                            ? [...retSelectedIds, it.id]
                            : retSelectedIds.filter((x) => x !== it.id);
                          setRetSelectedIds(next);
                          const sum = items
                            .filter((x) => next.includes(x.id))
                            .reduce((s, x) => s + x.lineTotal, 0);
                          setRetRefund(String(sum));
                        }}
                        className="accent-rose-600"
                      />
                      <span className="font-bold">{it.itemTitle} (×{it.quantity})</span>
                    </span>
                    <span>{it.lineTotal.toLocaleString()} {invoice.currency === "USD" ? "$" : "ج.م"}</span>
                  </label>
                );
              })}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold mb-1">قيمة المرتجع / الخصم ({invoice.currency === "USD" ? "$" : "ج.م"})</label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  required
                  value={retRefund}
                  onChange={(e) => setRetRefund(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-bold mb-1">مخزن الإعادة</label>
                <select
                  value={retWarehouseId}
                  onChange={(e) => setRetWarehouseId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
                >
                  <option value="">بدون إعادة للمخزن</option>
                  {warehouses.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {retWarehouseId && (
              <label className="flex items-center gap-2 text-xs font-bold cursor-pointer">
                <input
                  type="checkbox"
                  checked={retRestock}
                  onChange={(e) => setRetRestock(e.target.checked)}
                  className="accent-emerald-600"
                />
                <span>إعادة كميات الأصناف تلقائياً إلى رصيد المخزن</span>
              </label>
            )}

            <div>
              <label className="block text-xs font-bold mb-1">سبب المرتجع / الاستبدال</label>
              <input
                value={retReason}
                onChange={(e) => setRetReason(e.target.value)}
                placeholder="مثال: استبدال مقاس أو لون..."
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowRetModal(false)}
                className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-bold"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={savingRet}
                className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-black disabled:opacity-50"
              >
                {savingRet ? "جاري التسجيل..." : "✓ تأكيد المرتجع"}
              </button>
            </div>
          </form>
        </div>
      )}
    </main>
  );
}

export default function InvoiceDetailPage() {
  return (
    <Suspense
      fallback={
        <main className="max-w-5xl mx-auto px-4 py-16 text-center text-sm text-slate-500">
          جاري التحميل...
        </main>
      }
    >
      <InvoiceDetailContent />
    </Suspense>
  );
}

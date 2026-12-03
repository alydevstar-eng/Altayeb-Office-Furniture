"use client";

import { useEffect, useState } from "react";
import { API_URL, getStoredEmployee, getStoredToken } from "@/lib/api";
import type {
  CustomerInvoiceBrief,
  CustomerQuotationBrief,
} from "./CustomerWhatsAppWidget";

interface QuickReplyItem {
  id: number;
  title: string;
  content: string;
}

interface WhatsAppQuickComposerModalProps {
  open: boolean;
  onClose: () => void;
  phone: string;
  customerId?: number | null;
  customerName?: string | null;
  employeeId?: number | null;
  initialInvoices?: CustomerInvoiceBrief[];
  initialQuotations?: CustomerQuotationBrief[];
  initialRemaining?: number;
  onInsertText: (text: string) => void;
  onSentInvoicePdf?: (msg: string) => void;
  onError?: (msg: string) => void;
}

export function WhatsAppQuickComposerModal({
  open,
  onClose,
  phone,
  customerId,
  customerName,
  employeeId,
  initialInvoices,
  initialQuotations,
  initialRemaining,
  onInsertText,
  onSentInvoicePdf,
  onError,
}: WhatsAppQuickComposerModalProps) {
  const [tab, setTab] = useState<"saved" | "actions">("actions");
  const [quickReplies, setQuickReplies] = useState<QuickReplyItem[]>([]);
  const [invoices, setInvoices] = useState<CustomerInvoiceBrief[]>(
    initialInvoices || [],
  );
  const [quotations, setQuotations] = useState<CustomerQuotationBrief[]>(
    initialQuotations || [],
  );
  const [totalRemaining, setTotalRemaining] = useState<number>(
    initialRemaining ?? 0,
  );
  const [selectedInvoiceId, setSelectedInvoiceId] = useState("");
  const [selectedQuotationId, setSelectedQuotationId] = useState("");
  const [sendingPdf, setSendingPdf] = useState(false);

  useEffect(() => {
    if (!open) return;
    const token = getStoredToken();
    if (!token) return;

    fetch(`${API_URL}/api/whatsapp/quick-replies`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((r) => (r.ok ? r.json() : []))
      .then((list) => {
        if (Array.isArray(list)) setQuickReplies(list);
      })
      .catch(() => {});

    if (initialInvoices && initialInvoices.length > 0) {
      setInvoices(initialInvoices);
      setSelectedInvoiceId(String(initialInvoices[0].id));
    }
    if (initialQuotations && initialQuotations.length > 0) {
      setQuotations(initialQuotations);
      setSelectedQuotationId(String(initialQuotations[0].id));
    }
    if (initialRemaining !== undefined) {
      setTotalRemaining(initialRemaining);
    }

    if (customerId && (!initialInvoices || initialInvoices.length === 0)) {
      fetch(`${API_URL}/api/customers/${customerId}`, {
        headers: { Authorization: `Bearer ${token}` },
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (!data) return;
          const invs = (data.invoices || []) as CustomerInvoiceBrief[];
          const quots = (data.quotations || []) as CustomerQuotationBrief[];
          setInvoices(invs);
          setQuotations(quots);
          if (invs[0]) setSelectedInvoiceId(String(invs[0].id));
          if (quots[0]) setSelectedQuotationId(String(quots[0].id));
          if (data.financialSummary) {
            setTotalRemaining(Number(data.financialSummary.totalRemaining || 0));
          }
        })
        .catch(() => {});
    }
  }, [open, customerId, initialInvoices, initialQuotations, initialRemaining]);

  if (!open) return null;

  const me = getStoredEmployee();
  const displayCustomer = customerName?.trim() || `+${phone}`;

  const insertAndClose = (text: string) => {
    onInsertText(text);
    onClose();
  };

  const handleWelcome = () => {
    const empName = me?.fullName || "فريق المبيعات";
    insertAndClose(
      `أهلاً بحضرتك أ/ ${displayCustomer} 🌿\nمعك ${empName} من شركة الطيب للأثاث المكتبي.\nيسعدنا خدمتك والرد على أي استفسار بخصوص طلباتك أو عروض الأسعار.`,
    );
  };

  const handleInvoice = async (sendPdfNow: boolean) => {
    const inv =
      invoices.find((i) => String(i.id) === selectedInvoiceId) || invoices[0];
    if (!inv) {
      onError?.("لا توجد فواتير مسجلة لهذا العميل بعد.");
      return;
    }
    const origin =
      typeof window !== "undefined" ? window.location.origin : "";
    const linkLine = inv.publicToken
      ? `\n\n🔗 رابط المعاينة الإلكتروني:\n${origin}/${inv.publicToken}`
      : "";
    const caption = [
      `السلام عليكم أ/ ${displayCustomer} 🌿`,
      `مرفق لحضرتك نسخة PDF من الفاتورة:`,
      ``,
      `🧾 رقم الفاتورة: ${inv.invoiceNumber}`,
      `💵 الإجمالي: ${inv.totalAmount.toLocaleString("ar-EG")} ج.م`,
      `✅ المدفوع: ${inv.paidAmount.toLocaleString("ar-EG")} ج.م`,
      `⏳ المتبقي: ${inv.remainingAmount.toLocaleString("ar-EG")} ج.م${linkLine}`,
      ``,
      `مع تحيات شركة الطيب للأثاث المكتبي`,
    ].join("\n");

    if (!sendPdfNow) {
      insertAndClose(caption);
      return;
    }

    const token = getStoredToken();
    if (!token) return;
    setSendingPdf(true);
    try {
      const res = await fetch(`${API_URL}/api/whatsapp/send-invoice`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          invoiceId: inv.id,
          phone,
          caption,
          employeeId: employeeId ?? undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || "فشل إرسال الفاتورة PDF");
      onSentInvoicePdf?.(
        `تم إرسال الفاتورة ${inv.invoiceNumber} (PDF + رابط المعاينة) بنجاح.`,
      );
      onClose();
    } catch (err) {
      onError?.(err instanceof Error ? err.message : "فشل إرسال الفاتورة PDF");
    } finally {
      setSendingPdf(false);
    }
  };

  const handleQuotation = () => {
    const q =
      quotations.find((x) => String(x.id) === selectedQuotationId) ||
      quotations[0];
    if (!q) {
      onError?.("لا توجد عروض أسعار مسجلة لهذا العميل بعد.");
      return;
    }
    const validText = q.validUntil
      ? `\n• ساري حتى: ${new Date(q.validUntil).toLocaleDateString("ar-EG")}`
      : "";
    insertAndClose(
      `تحية طيبة أ/ ${displayCustomer}\nنشارك مع حضرتك عرض السعر رقم: ${q.quotationNumber}\n• إجمالي العرض: ${q.totalAmount.toLocaleString("ar-EG")} ج.م${validText}\nيسعدنا تواصلك لتأكيد الطلب أو أي تعديلات.`,
    );
  };

  const handleDeliveryReminder = () => {
    const latestWithDelivery =
      invoices.find((i) => i.deliveryDate) || invoices[0];
    const dateStr = latestWithDelivery?.deliveryDate
      ? new Date(latestWithDelivery.deliveryDate).toLocaleDateString("ar-EG")
      : "الموعد المحدد";
    const invRef = latestWithDelivery
      ? ` (فاتورة رقم ${latestWithDelivery.invoiceNumber})`
      : "";
    insertAndClose(
      `أهلاً بحضرتك أ/ ${displayCustomer} 🚚\nنذكّر حضرتك بموعد تسليم طلبك${invRef} المقرر بتاريخ: ${dateStr}.\nنرجو تأكيد التواجد لاستلام الشحنة، مع تحيات شركة الطيب للأثاث المكتبي.`,
    );
  };

  const handlePaymentReminder = () => {
    const amount = totalRemaining > 0 ? totalRemaining : 0;
    insertAndClose(
      `تحية طيبة أ/ ${displayCustomer} 💰\nنود تذكير حضرتك بموعد سداد الرصيد المتبقي على حسابكم وقدره: ${amount.toLocaleString("ar-EG")} ج.م.\nشاكرين لحسن تعاونكم الدائم — شركة الطيب للأثاث المكتبي.`,
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs"
      dir="rtl"
    >
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-800 dark:bg-slate-900 space-y-4">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
          <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
            ✏️ الإجراءات السريعة والرسائل المحفوظة
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
          >
            ✕
          </button>
        </div>

        <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1 dark:border-slate-700 dark:bg-slate-800">
          <button
            type="button"
            onClick={() => setTab("actions")}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-bold transition ${
              tab === "actions"
                ? "bg-slate-900 text-white dark:bg-emerald-600"
                : "text-slate-600 dark:text-slate-300"
            }`}
          >
            🎯 إجراءات سريعة
          </button>
          <button
            type="button"
            onClick={() => setTab("saved")}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-bold transition ${
              tab === "saved"
                ? "bg-slate-900 text-white dark:bg-emerald-600"
                : "text-slate-600 dark:text-slate-300"
            }`}
          >
            ⚡ الرسائل المحفوظة ({quickReplies.length})
          </button>
        </div>

        {tab === "actions" && (
          <div className="space-y-3">
            <button
              type="button"
              onClick={handleWelcome}
              className="w-full rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-right text-xs font-bold text-emerald-700 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300"
            >
              👋 رسالة ترحيبية باسمي ({me?.fullName || "الموظف"})
            </button>

            <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-3 space-y-2 dark:border-indigo-800 dark:bg-indigo-950/30">
              <div className="text-xs font-bold text-indigo-800 dark:text-indigo-200">
                🧾 إرسال فاتورة للعميل
              </div>
              {invoices.length > 0 ? (
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={selectedInvoiceId}
                    onChange={(e) => setSelectedInvoiceId(e.target.value)}
                    className="flex-1 rounded-lg border border-indigo-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  >
                    {invoices.map((inv) => (
                      <option key={inv.id} value={inv.id}>
                        {inv.invoiceNumber} — {inv.totalAmount.toLocaleString("ar-EG")} ج.م
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={sendingPdf}
                    onClick={() => void handleInvoice(true)}
                    className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-50"
                  >
                    {sendingPdf ? "جاري الإرسال..." : "📄 إرسال PDF + الرابط"}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleInvoice(false)}
                    className="rounded-lg border border-indigo-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-indigo-700 dark:border-indigo-700 dark:bg-slate-900 dark:text-indigo-300"
                  >
                    نص فقط
                  </button>
                </div>
              ) : (
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  لا توجد فواتير مرتبطة بهذا الرقم (اربط المحادثة بالعميل أولاً).
                </div>
              )}
            </div>

            <div className="rounded-xl border border-sky-200 bg-sky-50/70 p-3 space-y-2 dark:border-sky-800 dark:bg-sky-950/30">
              <div className="text-xs font-bold text-sky-800 dark:text-sky-200">
                📋 إرسال عرض سعر
              </div>
              {quotations.length > 0 ? (
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={selectedQuotationId}
                    onChange={(e) => setSelectedQuotationId(e.target.value)}
                    className="flex-1 rounded-lg border border-sky-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  >
                    {quotations.map((q) => (
                      <option key={q.id} value={q.id}>
                        {q.quotationNumber} — {q.totalAmount.toLocaleString("ar-EG")} ج.م
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={handleQuotation}
                    className="rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-sky-700"
                  >
                    إدراج عرض السعر
                  </button>
                </div>
              ) : (
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  لا توجد عروض أسعار مسجلة لهذا العميل.
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleDeliveryReminder}
                className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs font-bold text-amber-700 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-300"
              >
                🚚 تذكير بموعد التسليم
              </button>
              <button
                type="button"
                onClick={handlePaymentReminder}
                className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs font-bold text-rose-700 hover:bg-rose-100 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300"
              >
                💰 تذكير بموعد السداد
              </button>
            </div>
          </div>
        )}

        {tab === "saved" && (
          <div className="max-h-72 space-y-2 overflow-y-auto">
            {quickReplies.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400">
                لا توجد رسائل محفوظة. يمكنك إضافتها من صفحة &quot;واتسابي ← الرسائل المحفوظة&quot;.
              </div>
            ) : (
              quickReplies.map((qr) => (
                <button
                  key={qr.id}
                  type="button"
                  onClick={() => insertAndClose(qr.content)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3 text-right hover:border-emerald-400 hover:bg-emerald-50/50 dark:border-slate-700 dark:bg-slate-800/70 dark:hover:bg-emerald-950/40"
                >
                  <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                    {qr.title}
                  </div>
                  <div className="mt-1 line-clamp-2 text-[11px] text-slate-600 dark:text-slate-300">
                    {qr.content}
                  </div>
                </button>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
}

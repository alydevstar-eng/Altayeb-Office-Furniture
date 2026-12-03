"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  API_URL,
  getStoredEmployee,
  getStoredToken,
  type Employee,
} from "@/lib/api";
import { WhatsAppQuickComposerModal } from "./WhatsAppQuickComposerModal";

export interface CustomerInvoiceBrief {
  id: number;
  invoiceNumber: string;
  publicToken: string | null;
  invoiceDate: string;
  deliveryDate: string | null;
  deliveryStatus: string;
  status: string;
  totalAmount: number;
  paidAmount: number;
  remainingAmount: number;
}

export interface CustomerQuotationBrief {
  id: number;
  quotationNumber: string;
  quotationDate: string;
  validUntil: string | null;
  status: string;
  totalAmount: number;
}

interface WhatsAppSessionOption {
  employee_id: number;
  employee_name?: string;
  session_name: string;
  status: string;
  phone_number: string | null;
}

interface WhatsAppMessage {
  id: number;
  direction: "inbound" | "outbound";
  message_type: string;
  body: string | null;
  media_url: string | null;
  sent_at: string;
}

interface CustomerWhatsAppWidgetProps {
  customerName: string;
  phones: Array<{ phone: string; label: string }>;
  invoices: CustomerInvoiceBrief[];
  quotations: CustomerQuotationBrief[];
  totalRemaining: number;
}

export function CustomerWhatsAppWidget({
  customerName,
  phones,
  invoices,
  quotations,
  totalRemaining,
}: CustomerWhatsAppWidgetProps) {
  const [me, setMe] = useState<Employee | null>(null);
  const [sessions, setSessions] = useState<WhatsAppSessionOption[]>([]);
  const [selectedEmpId, setSelectedEmpId] = useState<number | null>(null);
  const [selectedSessionName, setSelectedSessionName] = useState<string>("");
  const [selectedPhone, setSelectedPhone] = useState<string>(
    phones[0]?.phone || "",
  );

  const [messages, setMessages] = useState<WhatsAppMessage[]>([]);
  const [msgText, setMsgText] = useState("");
  const [mediaUrl, setMediaUrl] = useState("");
  const [mediaType, setMediaType] = useState<"image" | "video" | "document">(
    "image",
  );
  const [fileName, setFileName] = useState("");
  const [uploading, setUploading] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Quick action pickers
  const [selectedInvoiceId, setSelectedInvoiceId] = useState<string>(
    invoices[0] ? String(invoices[0].id) : "",
  );
  const [selectedQuotationId, setSelectedQuotationId] = useState<string>(
    quotations[0] ? String(quotations[0].id) : "",
  );
  const [quickReplies, setQuickReplies] = useState<
    Array<{ id: number; title: string; content: string }>
  >([]);
  const [quickModalOpen, setQuickModalOpen] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const boxRef = useRef<HTMLDivElement | null>(null);
  const shouldScrollRef = useRef(true);

  useEffect(() => {
    if (!selectedPhone && phones[0]?.phone) {
      setSelectedPhone(phones[0].phone);
    }
  }, [phones, selectedPhone]);

  useEffect(() => {
    const emp = getStoredEmployee();
    const token = getStoredToken();
    if (!emp || !token) return;
    setMe(emp);
    setSelectedEmpId(emp.id);

    fetch(`${API_URL}/api/whatsapp/quick-replies`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((r) => (r.ok ? r.json() : []))
      .then((list) => {
        if (Array.isArray(list)) setQuickReplies(list);
      })
      .catch(() => {});

    const isMgr = emp.roleKey === "gm" || emp.roleKey === "sales_manager";
    if (isMgr) {
      fetch(`${API_URL}/api/whatsapp/sessions`, {
        headers: { Authorization: `Bearer ${token}` },
      })
        .then((r) => (r.ok ? r.json() : []))
        .then((list: WhatsAppSessionOption[]) => {
          if (Array.isArray(list) && list.length > 0) {
            setSessions(list);
            const own = list.find((s) => s.employee_id === emp.id) || list[0];
            setSelectedEmpId(own.employee_id);
            setSelectedSessionName(own.session_name);
          }
        })
        .catch(() => {});
    }
  }, []);

  const loadMessages = useCallback(async () => {
    const token = getStoredToken();
    if (!token || !selectedPhone) return;
    try {
      const params = new URLSearchParams();
      if (selectedSessionName) params.set("sessionName", selectedSessionName);
      else if (selectedEmpId) params.set("employeeId", String(selectedEmpId));
      const qs = params.toString() ? `?${params.toString()}` : "";
      const res = await fetch(
        `${API_URL}/api/whatsapp/conversations/${encodeURIComponent(
          selectedPhone,
        )}/messages${qs}`,
        { headers: { Authorization: `Bearer ${token}` } },
      );
      if (res.ok) {
        setMessages((await res.json()) as WhatsAppMessage[]);
      }
    } catch {
      // ignore
    }
  }, [selectedPhone, selectedSessionName, selectedEmpId]);

  useEffect(() => {
    shouldScrollRef.current = true;
    loadMessages();
  }, [loadMessages]);

  useEffect(() => {
    if (shouldScrollRef.current && messages.length > 0 && boxRef.current) {
      shouldScrollRef.current = false;
      boxRef.current.scrollTop = boxRef.current.scrollHeight;
    }
  }, [messages.length]);

  // Real-time SSE + 5s fallback
  useEffect(() => {
    const token = getStoredToken();
    let es: EventSource | null = null;
    if (token && typeof EventSource !== "undefined") {
      es = new EventSource(
        `${API_URL}/api/whatsapp/events?token=${encodeURIComponent(token)}`,
      );
      es.onmessage = () => {
        loadMessages();
      };
    }
    const timer = setInterval(loadMessages, 5000);
    return () => {
      es?.close();
      clearInterval(timer);
    };
  }, [loadMessages]);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const token = getStoredToken();
    if (!token) return;
    setUploading(true);
    setError(null);
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch(`${API_URL}/api/media/upload`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: form,
      });
      if (!res.ok) throw new Error("فشل رفع الملف");
      const data = (await res.json()) as { url: string };
      setMediaUrl(data.url);
      setFileName(file.name);
      if (file.type.startsWith("video/")) setMediaType("video");
      else if (file.type.startsWith("image/")) setMediaType("image");
      else setMediaType("document");
      setNotice(`تم تجهيز المرفق (${file.name}) للإرسال.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "فشل رفع الملف");
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const token = getStoredToken();
    if (!token || !selectedPhone) return;
    if (!msgText.trim() && !mediaUrl.trim()) return;
    setSending(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`${API_URL}/api/whatsapp/send`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          phone: selectedPhone,
          text: msgText.trim() || undefined,
          mediaUrl: mediaUrl.trim() || undefined,
          mediaType: mediaUrl.trim() ? mediaType : undefined,
          fileName: fileName || undefined,
          employeeId: selectedEmpId ?? undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.message || "تعذر إرسال الرسالة عبر واتساب");
      }
      setMsgText("");
      setMediaUrl("");
      setFileName("");
      shouldScrollRef.current = true;
      await loadMessages();
      setNotice("تم إرسال رسالة الواتساب بنجاح.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "فشل الإرسال");
    } finally {
      setSending(false);
    }
  };

  const applyWelcomeTemplate = () => {
    const empName = me?.fullName || "فريق المبيعات";
    setMsgText(
      `أهلاً بحضرتك أ/ ${customerName} 🌿\nمعك ${empName} من شركة الطيب للأثاث المكتبي.\nيسعدنا خدمتك والرد على أي استفسار بخصوص طلباتك أو عروض الأسعار.`,
    );
  };

  const applyInvoiceTemplate = async (sendPdfNow = false) => {
    const inv =
      invoices.find((i) => String(i.id) === selectedInvoiceId) || invoices[0];
    if (!inv) {
      setError("لا توجد فواتير مسجلة لهذا العميل بعد.");
      return;
    }
    const origin =
      typeof window !== "undefined" ? window.location.origin : "";
    const linkLine = inv.publicToken
      ? `\n\n🔗 رابط المعاينة الإلكتروني:\n${origin}/invoice/${inv.publicToken}`
      : "";
    const caption = [
      `السلام عليكم أ/ ${customerName} 🌿`,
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
      setMsgText(caption);
      return;
    }

    const token = getStoredToken();
    if (!token || !selectedPhone) return;
    setSending(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`${API_URL}/api/whatsapp/send-invoice`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          invoiceId: inv.id,
          phone: selectedPhone,
          caption,
          employeeId: selectedEmpId ?? undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.message || "فشل إرسال الفاتورة PDF");
      }
      shouldScrollRef.current = true;
      await loadMessages();
      setNotice(`تم إرسال الفاتورة ${inv.invoiceNumber} (PDF + رابط المعاينة) بنجاح.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "فشل إرسال الفاتورة PDF");
    } finally {
      setSending(false);
    }
  };

  const applyQuotationTemplate = () => {
    const q =
      quotations.find((x) => String(x.id) === selectedQuotationId) ||
      quotations[0];
    if (!q) {
      setError("لا توجد عروض أسعار مسجلة لهذا العميل بعد.");
      return;
    }
    const validText = q.validUntil
      ? `\n• ساري حتى: ${new Date(q.validUntil).toLocaleDateString("ar-EG")}`
      : "";
    setMsgText(
      `تحية طيبة أ/ ${customerName}\nنشارك مع حضرتك عرض السعر رقم: ${q.quotationNumber}\n• إجمالي العرض: ${q.totalAmount.toLocaleString("ar-EG")} ج.م${validText}\nيسعدنا تواصلك لتأكيد الطلب أو أي تعديلات.`,
    );
  };

  const applyDeliveryReminder = () => {
    const latestWithDelivery =
      invoices.find((i) => i.deliveryDate) || invoices[0];
    const dateStr = latestWithDelivery?.deliveryDate
      ? new Date(latestWithDelivery.deliveryDate).toLocaleDateString("ar-EG")
      : "الموعد المحدد";
    const invRef = latestWithDelivery
      ? ` (فاتورة رقم ${latestWithDelivery.invoiceNumber})`
      : "";
    setMsgText(
      `أهلاً بحضرتك أ/ ${customerName} 🚚\nنذكّر حضرتك بموعد تسليم طلبك${invRef} المقرر بتاريخ: ${dateStr}.\nنرجو تأكيد التواجد لاستلام الشحنة، مع تحيات شركة الطيب للأثاث المكتبي.`,
    );
  };

  const applyPaymentReminder = () => {
    const amount = totalRemaining > 0 ? totalRemaining : 0;
    setMsgText(
      `تحية طيبة أ/ ${customerName} 💰\nنود تذكير حضرتك بموعد سداد الرصيد المتبقي على حسابكم وقدره: ${amount.toLocaleString("ar-EG")} ج.م.\nشاكرين لحسن تعاونكم الدائم — شركة الطيب للأثاث المكتبي.`,
    );
  };

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-sm space-y-4 dark:border-slate-800 dark:bg-slate-900">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4 dark:border-slate-800">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            💬 محادثة واتساب وإجراءات التواصل السريعة
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            تواصل مع العميل مباشرة حسب الجلسة وأرسل الفواتير وعروض الأسعار والتذكيرات بضغطة واحدة.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {sessions.length > 0 && (
            <select
              value={selectedSessionName}
              onChange={(e) => {
                const s = sessions.find(
                  (x) => x.session_name === e.target.value,
                );
                if (s) {
                  setSelectedSessionName(s.session_name);
                  setSelectedEmpId(s.employee_id);
                }
              }}
              className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              {sessions.map((s) => (
                <option key={s.employee_id} value={s.session_name}>
                  جلسة: {s.employee_name || s.session_name} (
                  {s.status === "connected" ? "متصل" : "غير متصل"})
                </option>
              ))}
            </select>
          )}

          {phones.length > 1 && (
            <select
              value={selectedPhone}
              onChange={(e) => setSelectedPhone(e.target.value)}
              className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              dir="ltr"
            >
              {phones.map((p) => (
                <option key={p.phone} value={p.phone}>
                  {p.phone} ({p.label})
                </option>
              ))}
            </select>
          )}

          {selectedPhone && (
            <Link
              href={`/crm/whatsapp/my?phone=${encodeURIComponent(selectedPhone)}`}
              className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-700 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300"
            >
              💬 فتح في واتسابي ↗
            </Link>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300">
          {notice}
        </div>
      )}

      {/* Messages Box */}
      <div
        ref={boxRef}
        className="h-80 space-y-2.5 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/60"
      >
        {messages.length === 0 ? (
          <div className="flex h-full items-center justify-center text-xs text-slate-400">
            لا توجد رسائل واتساب مسجلة مع هذا الرقم في الجلسة المختارة.
          </div>
        ) : (
          messages.map((m) => {
            if (m.message_type === "call") {
              return (
                <div key={m.id} className="flex justify-center">
                  <div className="inline-flex items-center gap-2 rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
                    <span>{m.body}</span>
                    <span className="text-[10px] opacity-70">
                      {new Date(m.sent_at).toLocaleTimeString("ar-EG", {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </span>
                  </div>
                </div>
              );
            }
            const isOut = m.direction === "outbound";
            return (
              <div
                key={m.id}
                className={`flex ${isOut ? "justify-start" : "justify-end"}`}
              >
                <div
                  className={`max-w-[78%] rounded-2xl px-3.5 py-2 text-sm shadow-xs ${
                    isOut
                      ? "bg-emerald-600 text-white"
                      : "border border-slate-200 bg-white text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  }`}
                >
                  {m.media_url && m.message_type === "image" && (
                    <img
                      src={m.media_url}
                      alt="media"
                      className="mb-1.5 max-h-44 rounded-lg object-cover"
                    />
                  )}
                  {m.media_url && m.message_type === "video" && (
                    <video
                      src={m.media_url}
                      controls
                      className="mb-1.5 max-h-44 rounded-lg"
                    />
                  )}
                  {m.media_url &&
                    m.message_type !== "image" &&
                    m.message_type !== "video" && (
                      <a
                        href={m.media_url}
                        target="_blank"
                        rel="noreferrer"
                        className="mb-1 block text-xs underline"
                      >
                        📎 فتح المرفق
                      </a>
                    )}
                  {m.body && (
                    <p className="whitespace-pre-wrap leading-relaxed">
                      {m.body}
                    </p>
                  )}
                  <div
                    className={`mt-1 text-[10px] ${
                      isOut ? "text-emerald-100" : "text-slate-400"
                    }`}
                  >
                    {new Date(m.sent_at).toLocaleString("ar-EG", {
                      dateStyle: "short",
                      timeStyle: "short",
                    })}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Compose */}
      <form onSubmit={handleSend} className="space-y-2">
        {mediaUrl && (
          <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200">
            <span>📎 مرفق جاهز: {fileName || mediaUrl}</span>
            <button
              type="button"
              onClick={() => {
                setMediaUrl("");
                setFileName("");
              }}
              className="text-rose-600 hover:underline"
            >
              إزالة
            </button>
          </div>
        )}
        <div className="flex items-end gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*,video/*,.pdf,.doc,.docx,.xls,.xlsx"
            onChange={handleFileUpload}
            className="hidden"
          />
          <button
            type="button"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
            title="إرفاق صورة أو فيديو أو ملف"
            className="rounded-xl border border-slate-200 px-3 py-2.5 text-sm hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
          >
            {uploading ? "⏳" : "📤"}
          </button>
          <button
            type="button"
            onClick={() => setQuickModalOpen(true)}
            title="الإجراءات السريعة والرسائل المحفوظة"
            className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/50"
          >
            ✏️
          </button>
          <textarea
            rows={2}
            value={msgText}
            onChange={(e) => setMsgText(e.target.value)}
            placeholder="اكتب رسالة واتساب للعميل أو اختر من الإجراءات السريعة أعلاه..."
            className="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          />
          <button
            type="submit"
            disabled={sending || uploading}
            className="rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            {sending ? "جاري الإرسال..." : "إرسال"}
          </button>
        </div>
      </form>

      <WhatsAppQuickComposerModal
        open={quickModalOpen}
        onClose={() => setQuickModalOpen(false)}
        phone={selectedPhone}
        customerName={customerName}
        employeeId={selectedEmpId}
        initialInvoices={invoices}
        initialQuotations={quotations}
        initialRemaining={totalRemaining}
        onInsertText={(text) => setMsgText(text)}
        onSentInvoicePdf={(msg) => {
          setNotice(msg);
          shouldScrollRef.current = true;
          void loadMessages();
        }}
        onError={(err) => setError(err)}
      />
    </section>
  );
}

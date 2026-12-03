"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { FormEvent, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { AlertBanner } from "@/components/AlertBanner";
import { ConfirmDeleteModal } from "@/components/ConfirmDeleteModal";
import { FileDropzone } from "@/components/FileDropzone";
import { ImageLightbox } from "@/components/ImageLightbox";
import {
  CustomerWhatsAppWidget,
  type CustomerInvoiceBrief,
  type CustomerQuotationBrief,
} from "@/components/CustomerWhatsAppWidget";
import { WhatsAppCallsPanel } from "@/components/WhatsAppCallsPanel";
import {
  API_URL,
  clearStoredAuth,
  type Customer,
  CUSTOMER_DOC_TYPES,
  type CustomerAddress,
  type CustomerDocument,
  type CustomerNote,
  type CustomerPhone,
  getMediaViewUrl,
  getStoredToken,
} from "@/lib/api";

function CustomerViewContent() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [phones, setPhones] = useState<CustomerPhone[]>([]);
  const [addresses, setAddresses] = useState<CustomerAddress[]>([]);
  const [documents, setDocuments] = useState<CustomerDocument[]>([]);
  const [notes, setNotes] = useState<CustomerNote[]>([]);
  const [financialSummary, setFinancialSummary] = useState<{
    totalInvoiced: number;
    totalPaid: number;
    totalRemaining: number;
    invoicesCount: number;
    quotationsCount: number;
  }>({
    totalInvoiced: 0,
    totalPaid: 0,
    totalRemaining: 0,
    invoicesCount: 0,
    quotationsCount: 0,
  });
  const [invoices, setInvoices] = useState<CustomerInvoiceBrief[]>([]);
  const [quotations, setQuotations] = useState<CustomerQuotationBrief[]>([]);

  const [noteText, setNoteText] = useState("");
  const [docType, setDocType] = useState<string>(CUSTOMER_DOC_TYPES[0]);
  const [docTitle, setDocTitle] = useState("");
  const [docFile, setDocFile] = useState<File | null>(null);
  const docInputRef = useRef<HTMLInputElement>(null);

  const [loading, setLoading] = useState(true);
  const [savingNote, setSavingNote] = useState(false);
  const [syncingAvatar, setSyncingAvatar] = useState(false);

  async function handleSyncWhatsAppAvatar() {
    if (!customer) return;
    const token = getStoredToken();
    if (!token) return;
    setSyncingAvatar(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await fetch(
        `${API_URL}/api/whatsapp/customers/${customer.id}/sync-avatar`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ phone: customer.phone }),
        },
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.message || "تعذر تحديث الصورة من الواتساب");
      }
      setCustomer((prev) =>
        prev ? { ...prev, avatarUrl: data.avatarUrl } : prev,
      );
      setSuccess("تم تحديث صورة العميل من الواتساب بنجاح.");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "تعذر تحديث الصورة من الواتساب",
      );
    } finally {
      setSyncingAvatar(false);
    }
  }
  const [savingDoc, setSavingDoc] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteDocTarget, setDeleteDocTarget] =
    useState<CustomerDocument | null>(null);
  const [lightboxSrc, setLightboxSrc] = useState<string | null>(null);

  const load = useCallback(async () => {
    const token = getStoredToken();
    if (!token) {
      router.replace("/login");
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`${API_URL}/api/customers/${params.id}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) {
        clearStoredAuth();
        router.replace("/login");
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.message || "تعذر تحميل بيانات العميل");
      }
      setCustomer(data.customer);
      setPhones(data.phones || []);
      setAddresses(data.addresses || []);
      setDocuments(data.documents || []);
      setNotes(data.notes || []);
      if (data.financialSummary) setFinancialSummary(data.financialSummary);
      setInvoices(data.invoices || []);
      setQuotations(data.quotations || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطأ غير متوقع");
    } finally {
      setLoading(false);
    }
  }, [params.id, router]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleAddNote(e: FormEvent) {
    e.preventDefault();
    const token = getStoredToken();
    if (!token || !noteText.trim()) return;

    setSavingNote(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await fetch(`${API_URL}/api/customers/${params.id}/notes`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ note: noteText }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || "فشل إضافة الملاحظة");
      setNoteText("");
      setSuccess("تم إضافة الملاحظة اليومية بنجاح");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "فشل إضافة الملاحظة");
    } finally {
      setSavingNote(false);
    }
  }

  async function handleAddDocument(e: FormEvent) {
    e.preventDefault();
    const token = getStoredToken();
    if (!token || !docFile) return;

    setSavingDoc(true);
    setError(null);
    setSuccess(null);
    try {
      const formData = new FormData();
      formData.append("file", docFile);
      const upRes = await fetch(`${API_URL}/api/media/upload`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      });
      if (!upRes.ok) throw new Error("فشل رفع المستند إلى Cloudinary");
      const media = await upRes.json();

      const res = await fetch(`${API_URL}/api/customers/${params.id}/documents`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          docType,
          title: docTitle,
          url: media.url,
          publicId: media.public_id,
          format: media.format,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || "فشل حفظ المستند");

      setDocTitle("");
      setDocFile(null);
      if (docInputRef.current) docInputRef.current.value = "";
      setSuccess(`تم إرفاق "${docType}" بنجاح`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "فشل إرفاق المستند");
    } finally {
      setSavingDoc(false);
    }
  }

  async function handleConfirmDeleteDoc() {
    const token = getStoredToken();
    if (!token || !deleteDocTarget) return;

    setDeleting(true);
    try {
      const res = await fetch(
        `${API_URL}/api/customers/${params.id}/documents/${deleteDocTarget.id}`,
        {
          method: "DELETE",
          headers: { Authorization: `Bearer ${token}` },
        }
      );
      if (!res.ok) throw new Error("فشل حذف المستند");
      setDeleteDocTarget(null);
      setSuccess("تم حذف المستند بنجاح");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "فشل حذف المستند");
      setDeleteDocTarget(null);
    } finally {
      setDeleting(false);
    }
  }

  async function handleConfirmDelete() {
    const token = getStoredToken();
    if (!token || !customer) return;

    setDeleting(true);
    try {
      const res = await fetch(`${API_URL}/api/customers/${customer.id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || "فشل حذف العميل");
      router.push("/crm/customers");
    } catch (err) {
      setError(err instanceof Error ? err.message : "فشل حذف العميل");
      setDeleteOpen(false);
    } finally {
      setDeleting(false);
    }
  }

  if (loading) {
    return (
      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-16 text-center text-slate-500 dark:text-slate-400 text-sm">
        جاري تحميل ملف العميل...
      </main>
    );
  }

  if (!customer) {
    return (
      <main className="max-w-3xl mx-auto px-4 sm:px-6 py-16 space-y-4">
        <AlertBanner type="error" message={error || "العميل غير موجود"} />
        <Link
          href="/crm/customers"
          className="inline-block text-sm font-semibold text-amber-600 dark:text-amber-400 hover:underline"
        >
          ← العودة للعملاء
        </Link>
      </main>
    );
  }

  return (
    <main className="max-w-5xl mx-auto px-4 sm:px-6 py-10 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3.5">
          {customer.avatarUrl ? (
            <img
              src={customer.avatarUrl}
              alt={customer.fullName}
              className="h-14 w-14 rounded-2xl object-cover border-2 border-emerald-500/40 shadow-sm shrink-0"
            />
          ) : (
            <div className="h-14 w-14 rounded-2xl bg-amber-500/15 text-amber-600 dark:text-amber-400 font-black text-xl flex items-center justify-center border border-amber-500/30 shrink-0">
              {customer.fullName.charAt(0)}
            </div>
          )}
          <div>
            <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white flex flex-wrap items-center gap-2">
              <span>ملف العميل: {customer.fullName}</span>
              {customer.gender === "female" && (
                <span className="text-xs px-2.5 py-1 rounded-full bg-pink-100 dark:bg-pink-950/60 text-pink-700 dark:text-pink-300 font-bold">
                  👩 أنثى
                </span>
              )}
              {customer.gender === "male" && (
                <span className="text-xs px-2.5 py-1 rounded-full bg-sky-100 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 font-bold">
                  👨 ذكر
                </span>
              )}
              {customer.customerCode && (
                <span className="text-xs font-mono px-2.5 py-1 rounded-full bg-sky-100 dark:bg-sky-950/60 text-sky-800 dark:text-sky-300">
                  {customer.customerCode}
                </span>
              )}
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
              مسؤول المبيعات: {customer.assignedSalesName} (@{customer.assignedSalesUsername})
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={syncingAvatar}
            onClick={handleSyncWhatsAppAvatar}
            className="px-3.5 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-xs font-bold hover:bg-emerald-100 disabled:opacity-50"
          >
            {syncingAvatar ? "جاري التحديث..." : "🔄 تحديث الصورة من الواتساب"}
          </button>
          <Link
            href="/crm/customers"
            className="px-4 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs font-semibold"
          >
            العودة
          </Link>
          <Link
            href={`/crm/invoices/new?customerId=${customer.id}`}
            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition"
          >
            🧾 فاتورة جديدة
          </Link>
          <Link
            href={`/crm/customers/${customer.id}/edit`}
            className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold"
          >
            تعديل البيانات
          </Link>
          <button
            onClick={() => setDeleteOpen(true)}
            className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold"
          >
            حذف العميل
          </button>
        </div>
      </div>

      <AlertBanner type="error" message={error} onDismiss={() => setError(null)} />
      <AlertBanner type="success" message={success} onDismiss={() => setSuccess(null)} />

      {/* Basic Info */}
      <section className="bg-white dark:bg-slate-900 p-6 sm:p-8 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm">
        <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
          <div className="text-xs text-slate-500 dark:text-slate-400">الشركة</div>
          <div className="font-semibold text-slate-900 dark:text-white mt-1">
            {customer.companyName || "غير مسجل"}
          </div>
        </div>
        <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
          <div className="text-xs text-slate-500 dark:text-slate-400">الحالة</div>
          <div className="font-bold text-amber-600 dark:text-amber-400 mt-1">
            {customer.status}
          </div>
        </div>
        <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
          <div className="text-xs text-slate-500 dark:text-slate-400">البريد الإلكتروني</div>
          <div className="font-semibold text-slate-900 dark:text-white mt-1">
            {customer.email || "غير مسجل"}
          </div>
        </div>
      </section>

      {/* Phones & Addresses */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <section className="bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-3">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">
            أرقام الهاتف ({phones.length})
          </h2>
          <div className="space-y-2">
            {phones.map((p, i) => (
              <div
                key={i}
                className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center justify-between text-sm"
              >
                <span className="text-xs px-2 py-0.5 rounded-full bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-semibold">
                  {p.label}
                </span>
                <span className="font-mono font-bold text-slate-900 dark:text-white">
                  {p.phone}
                </span>
              </div>
            ))}
          </div>
        </section>

        <section className="bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-3">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">
            العناوين ({addresses.length})
          </h2>
          {addresses.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              لا توجد عناوين مسجلة.
            </p>
          ) : (
            <div className="space-y-2">
              {addresses.map((a, i) => (
                <div
                  key={i}
                  className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 text-sm"
                >
                  <span className="text-xs px-2 py-0.5 rounded-full bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-semibold shrink-0">
                    {a.label}
                  </span>
                  <span className="text-slate-800 dark:text-slate-200 text-xs">
                    {a.address}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Customer Documents */}
      <section className="bg-white dark:bg-slate-900 p-6 sm:p-8 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-5">
        <h2 className="text-lg font-bold text-slate-900 dark:text-white">
          مستندات العميل ({documents.length})
        </h2>

        <form
          onSubmit={handleAddDocument}
          className="grid grid-cols-1 sm:grid-cols-4 gap-3 p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 items-center"
        >
          <select
            value={docType}
            onChange={(e) => setDocType(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-xs"
          >
            {CUSTOMER_DOC_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
          <input
            type="text"
            value={docTitle}
            onChange={(e) => setDocTitle(e.target.value)}
            placeholder="وصف المستند (اختياري)"
            className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-xs"
          />
          <FileDropzone
            hint="اسحب المستند (PDF, DOC, أو صورة) هنا"
            accept=".pdf,.doc,.docx,image/*"
            file={docFile}
            onFileChange={setDocFile}
            required
            compact
          />
          <button
            type="submit"
            disabled={savingDoc}
            className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-amber-500 hover:bg-slate-800 dark:hover:bg-amber-400 text-white dark:text-slate-950 text-xs font-bold transition disabled:opacity-50"
          >
            {savingDoc ? "جاري الرفع..." : "📎 إرفاق المستند"}
          </button>
        </form>

        {documents.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400">
            لا توجد مستندات مرفقة لهذا العميل حتى الآن.
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {documents.map((doc) => {
              const isImg =
                doc.format &&
                ["jpg", "jpeg", "png", "webp", "gif"].includes(
                  doc.format.toLowerCase()
                );
              return (
                <div
                  key={doc.id}
                  className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3 flex flex-col justify-between"
                >
                  <div className="space-y-1.5">
                    <span className="inline-block px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300">
                      {doc.docType}
                    </span>
                    <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                      {doc.title || doc.docType}
                    </div>
                  </div>

                  {isImg && (
                    <button
                      type="button"
                      onClick={() => setLightboxSrc(doc.url)}
                      className="h-32 w-full rounded-lg overflow-hidden border border-slate-200 dark:border-slate-800"
                    >
                      <img
                        src={doc.url}
                        alt={doc.title || doc.docType}
                        className="w-full h-full object-cover hover:scale-105 transition-transform"
                      />
                    </button>
                  )}

                  <div className="flex items-center justify-between pt-2 border-t border-slate-200 dark:border-slate-800 text-xs">
                    <a
                      href={getMediaViewUrl(doc.url)}
                      target="_blank"
                      rel="noreferrer"
                      className="font-bold text-amber-600 dark:text-amber-400 hover:underline"
                    >
                      عرض / تحميل ↗
                    </a>
                    <button
                      type="button"
                      onClick={() => setDeleteDocTarget(doc)}
                      className="text-red-600 dark:text-red-400 font-bold hover:underline"
                    >
                      حذف
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Customer Financial Position */}
      <section className="bg-white dark:bg-slate-900 p-6 sm:p-8 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              💰 المركز المالي للعميل
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              ملخص الفواتير، المبالغ المسددة، الأرصدة المتبقية، وعروض الأسعار المرتبطة بالعميل.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Link
              href={`/crm/invoices/new?customerId=${customer.id}`}
              className="rounded-xl bg-amber-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-amber-600"
            >
              + فاتورة جديدة
            </Link>
            <Link
              href={`/crm/quotations/new?customerId=${customer.id}`}
              className="rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              + عرض سعر
            </Link>
          </div>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 p-4">
            <div className="text-xs text-slate-500 dark:text-slate-400">
              إجمالي المشتريات ({financialSummary.invoicesCount} فاتورة)
            </div>
            <div className="mt-1 text-xl font-extrabold text-slate-900 dark:text-white">
              {financialSummary.totalInvoiced.toLocaleString("ar-EG")} ج.م
            </div>
          </div>
          <div className="rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/70 dark:bg-emerald-950/30 p-4">
            <div className="text-xs text-emerald-700 dark:text-emerald-300">
              إجمالي المدفوع
            </div>
            <div className="mt-1 text-xl font-extrabold text-emerald-700 dark:text-emerald-300">
              {financialSummary.totalPaid.toLocaleString("ar-EG")} ج.م
            </div>
          </div>
          <div className="rounded-xl border border-rose-200 dark:border-rose-800/60 bg-rose-50/70 dark:bg-rose-950/30 p-4">
            <div className="text-xs text-rose-700 dark:text-rose-300">
              المتبقي المستحق
            </div>
            <div className="mt-1 text-xl font-extrabold text-rose-700 dark:text-rose-300">
              {financialSummary.totalRemaining.toLocaleString("ar-EG")} ج.م
            </div>
          </div>
          <div className="rounded-xl border border-sky-200 dark:border-sky-800/60 bg-sky-50/70 dark:bg-sky-950/30 p-4">
            <div className="text-xs text-sky-700 dark:text-sky-300">
              عروض الأسعار
            </div>
            <div className="mt-1 text-xl font-extrabold text-sky-700 dark:text-sky-300">
              {financialSummary.quotationsCount}
            </div>
          </div>
        </div>

        {invoices.length > 0 && (
          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
            <table className="w-full text-right text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/70 text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="px-3 py-2.5">رقم الفاتورة</th>
                  <th className="px-3 py-2.5">التاريخ</th>
                  <th className="px-3 py-2.5">الإجمالي</th>
                  <th className="px-3 py-2.5">المدفوع</th>
                  <th className="px-3 py-2.5">المتبقي</th>
                  <th className="px-3 py-2.5">التسليم</th>
                  <th className="px-3 py-2.5">عرض</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {invoices.slice(0, 8).map((inv) => (
                  <tr key={inv.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-3 py-2 font-mono font-bold text-slate-900 dark:text-slate-100">
                      {inv.invoiceNumber}
                    </td>
                    <td className="px-3 py-2 text-slate-600 dark:text-slate-300">
                      {new Date(inv.invoiceDate).toLocaleDateString("ar-EG")}
                    </td>
                    <td className="px-3 py-2 font-semibold">
                      {inv.totalAmount.toLocaleString("ar-EG")}
                    </td>
                    <td className="px-3 py-2 text-emerald-600 dark:text-emerald-400 font-semibold">
                      {inv.paidAmount.toLocaleString("ar-EG")}
                    </td>
                    <td className="px-3 py-2 text-rose-600 dark:text-rose-400 font-semibold">
                      {inv.remainingAmount.toLocaleString("ar-EG")}
                    </td>
                    <td className="px-3 py-2">
                      {inv.deliveryDate
                        ? new Date(inv.deliveryDate).toLocaleDateString("ar-EG")
                        : inv.deliveryStatus}
                    </td>
                    <td className="px-3 py-2">
                      <Link
                        href={`/crm/invoices/${inv.id}`}
                        className="text-indigo-600 dark:text-indigo-400 font-bold hover:underline"
                      >
                        التفاصيل ↗
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Customer WhatsApp Chat & Quick Actions */}
      <CustomerWhatsAppWidget
        customerName={customer.fullName}
        phones={phones}
        invoices={invoices}
        quotations={quotations}
        totalRemaining={financialSummary.totalRemaining}
      />

      {/* WhatsApp Calls Log */}
      <WhatsAppCallsPanel customerId={customer.id} compact />

      {/* Daily Notes Section */}
      <section className="bg-white dark:bg-slate-900 p-6 sm:p-8 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-5">
        <h2 className="text-lg font-bold text-slate-900 dark:text-white">
          الملاحظات والتحديثات اليومية ({notes.length})
        </h2>

        <form onSubmit={handleAddNote} className="flex flex-col sm:flex-row gap-3">
          <input
            type="text"
            value={noteText}
            onChange={(e) => setNoteText(e.target.value)}
            placeholder="أضف ملاحظة متابعة أو تحديثاً يومياً على هذا العميل..."
            required
            className="flex-1 px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white text-sm"
          />
          <button
            type="submit"
            disabled={savingNote}
            className="px-5 py-2.5 rounded-xl bg-slate-900 dark:bg-amber-500 hover:bg-slate-800 dark:hover:bg-amber-400 text-white dark:text-slate-950 text-xs font-bold transition disabled:opacity-50"
          >
            {savingNote ? "جاري الحفظ..." : "إضافة ملاحظة"}
          </button>
        </form>

        {notes.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400">
            لا توجد ملاحظات مسجلة لهذا العميل حتى الآن.
          </p>
        ) : (
          <div className="space-y-3">
            {notes.map((n) => (
              <div
                key={n.id}
                className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1.5"
              >
                <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                  <span className="font-bold text-slate-800 dark:text-slate-200">
                    {n.authorName} (@{n.authorUsername})
                  </span>
                  <span>{new Date(n.createdAt).toLocaleString("ar-EG")}</span>
                </div>
                <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                  {n.note}
                </p>
              </div>
            ))}
          </div>
        )}
      </section>

      <ImageLightbox src={lightboxSrc} onClose={() => setLightboxSrc(null)} />

      <ConfirmDeleteModal
        open={deleteDocTarget !== null}
        title="تأكيد حذف المستند"
        message={
          deleteDocTarget
            ? `هل أنت متأكد من حذف "${deleteDocTarget.docType}"؟ سيتم حذفه من Cloudinary أيضاً.`
            : ""
        }
        loading={deleting}
        onConfirm={() => void handleConfirmDeleteDoc()}
        onCancel={() => setDeleteDocTarget(null)}
      />

      <ConfirmDeleteModal
        open={deleteOpen}
        title="تأكيد حذف العميل"
        message={`هل أنت متأكد من حذف العميل "${customer.fullName}" وجميع مستنداته وملاحظاته؟`}
        loading={deleting}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setDeleteOpen(false)}
      />
    </main>
  );
}

export default function CustomerViewPage() {
  return (
    <Suspense
      fallback={
        <main className="max-w-4xl mx-auto px-4 sm:px-6 py-16 text-center text-slate-500 dark:text-slate-400 text-sm">
          جاري التحميل...
        </main>
      }
    >
      <CustomerViewContent />
    </Suspense>
  );
}

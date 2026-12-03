"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { AlertBanner } from "@/components/AlertBanner";
import { ConfirmDeleteModal } from "@/components/ConfirmDeleteModal";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import { API_URL, clearStoredAuth, getMediaViewUrl, getStoredToken } from "@/lib/api";

interface PortfolioDetail {
  id: number;
  title: string;
  description: string | null;
  clientName: string | null;
  location: string | null;
  projectDate: string | null;
  productId: number | null;
  productName: string | null;
  productCode: string | null;
  bundleId: number | null;
  bundleName: string | null;
  bundleCode: string | null;
  invoiceId: number | null;
  invoiceNumber: string | null;
  invoiceDate: string | null;
  deliveryStatus: string | null;
  deliveryDate: string | null;
  deliveredAt: string | null;
  deliveryTrackingNote: string | null;
  invoiceCustomerName: string | null;
  invoiceTotalAmount: number | null;
  invoiceCurrency: string | null;
  mediaItems: Array<{
    url: string;
    mediaType: "image" | "video";
    caption?: string | null;
  }>;
  isFeatured: boolean;
}

function PortfolioDetailContent() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [item, setItem] = useState<PortfolioDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    const token = getStoredToken();
    if (!token) {
      router.replace("/login");
      return;
    }
    fetch(`${API_URL}/api/portfolio/${params.id}`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(async (res) => {
        if (res.status === 401) {
          clearStoredAuth();
          router.replace("/login");
          return null;
        }
        if (!res.ok) throw new Error("تعذر تحميل تفاصيل سابقة الأعمال");
        return res.json();
      })
      .then((d) => {
        if (d) setItem(d);
      })
      .catch((err) => setError(err instanceof Error ? err.message : "خطأ غير متوقع"))
      .finally(() => setLoading(false));
  }, [params.id, router]);

  async function handleConfirmDelete() {
    if (!item) return;
    const token = getStoredToken();
    if (!token) return;
    setDeleting(true);
    try {
      const res = await fetch(`${API_URL}/api/portfolio/${item.id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error("تعذر الحذف");
      router.push("/catalog/portfolio");
    } catch (err) {
      setError(err instanceof Error ? err.message : "فشل الحذف");
      setDeleteOpen(false);
    } finally {
      setDeleting(false);
    }
  }

  if (loading) {
    return (
      <main className="max-w-5xl mx-auto px-4 py-8">
        <LoadingSkeleton rows={6} />
      </main>
    );
  }

  if (!item) {
    return (
      <main className="max-w-4xl mx-auto px-4 py-12 space-y-4">
        <AlertBanner type="error" message={error || "المشروع غير موجود"} />
        <Link href="/catalog/portfolio" className="text-sm font-bold text-amber-600">
          ← العودة لسابقة الأعمال
        </Link>
      </main>
    );
  }

  return (
    <main className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black text-slate-900 dark:text-white">
            {item.isFeatured && "⭐ "}
            {item.title}
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            {item.clientName && `🏢 ${item.clientName}`}
            {item.location && ` • 📍 ${item.location}`}
            {item.projectDate && ` • 📅 ${item.projectDate}`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/catalog/portfolio"
            className="px-4 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 text-xs font-bold"
          >
            ← سابقة الأعمال
          </Link>
          <Link
            href={`/catalog/portfolio/${item.id}/edit`}
            className="px-4 py-2 rounded-xl bg-amber-500 text-slate-950 text-xs font-black"
          >
            ✏️ تعديل
          </Link>
          <button
            type="button"
            onClick={() => setDeleteOpen(true)}
            className="px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold"
          >
            🗑️ حذف
          </button>
        </div>
      </div>

      {item.description && (
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
          {item.description}
        </section>
      )}

      {/* Linked Entities (Product, Bundle, Invoice & Delivery) */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {item.productId && (
          <Link
            href={`/catalog/products/${item.productId}`}
            className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 hover:border-sky-400 transition space-y-1"
          >
            <div className="text-xs text-slate-500">🪑 المنتج المرتبط</div>
            <div className="text-sm font-black text-sky-700 dark:text-sky-300">
              {item.productName} {item.productCode ? `(${item.productCode})` : ""} ↗
            </div>
          </Link>
        )}

        {item.bundleId && (
          <Link
            href={`/catalog/bundles/${item.bundleId}`}
            className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 hover:border-indigo-400 transition space-y-1"
          >
            <div className="text-xs text-slate-500">🎁 الباكدج / الطقم المرتبط</div>
            <div className="text-sm font-black text-indigo-700 dark:text-indigo-300">
              {item.bundleName} {item.bundleCode ? `(${item.bundleCode})` : ""} ↗
            </div>
          </Link>
        )}

        {item.invoiceId && (
          <Link
            href={`/crm/invoices/${item.invoiceId}`}
            className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 hover:border-amber-400 transition space-y-1"
          >
            <div className="text-xs text-slate-500">🧾 الفاتورة والتسليم</div>
            <div className="text-sm font-black text-amber-700 dark:text-amber-300">
              فاتورة {item.invoiceNumber} ↗
            </div>
            <div className="text-[11px] text-slate-500">
              {item.invoiceCustomerName && `العميل: ${item.invoiceCustomerName}`}
              {item.deliveryStatus && ` • التسليم: ${item.deliveryStatus}`}
              {item.deliveryDate && ` • ${item.deliveryDate}`}
            </div>
          </Link>
        )}
      </section>

      {/* Media Gallery */}
      <section className="space-y-3">
        <h2 className="text-base font-black text-slate-900 dark:text-white">
          🎬 معرض الصور والفيديوهات ({item.mediaItems.length})
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {item.mediaItems.map((m, idx) => (
            <div
              key={`${m.url}-${idx}`}
              className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden shadow-xs"
            >
              {m.mediaType === "video" ? (
                <video
                  src={getMediaViewUrl(m.url)}
                  controls
                  className="w-full max-h-96 bg-black"
                />
              ) : (
                <img
                  src={getMediaViewUrl(m.url)}
                  alt={m.caption || item.title}
                  className="w-full max-h-96 object-cover"
                />
              )}
              {m.caption && (
                <div className="p-3 text-xs font-bold text-slate-600 dark:text-slate-300">
                  {m.caption}
                </div>
              )}
            </div>
          ))}
        </div>
      </section>

      <ConfirmDeleteModal
        open={deleteOpen}
        title="تأكيد حذف سابقة الأعمال"
        message={`هل أنت متأكد من حذف "${item.title}"؟`}
        loading={deleting}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setDeleteOpen(false)}
      />
    </main>
  );
}

export default function PortfolioDetailPage() {
  return (
    <Suspense fallback={<main className="p-8 text-center text-sm text-slate-500">جاري التحميل...</main>}>
      <PortfolioDetailContent />
    </Suspense>
  );
}

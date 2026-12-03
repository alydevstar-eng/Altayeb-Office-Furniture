"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { AlertBanner } from "@/components/AlertBanner";
import { InvoiceForm, type InvoiceInitialData } from "@/components/InvoiceForm";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import { API_URL, clearStoredAuth, getStoredToken } from "@/lib/api";

export default function EditQuotationPage() {
  return (
    <Suspense fallback={null}>
      <EditQuotationContent />
    </Suspense>
  );
}

function EditQuotationContent() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [initialData, setInitialData] = useState<InvoiceInitialData | null>(null);
  const [quotationNumber, setQuotationNumber] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const token = getStoredToken();
    if (!token) {
      router.replace("/login");
      return;
    }
    fetch(`${API_URL}/api/quotations/${params.id}`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(async (res) => {
        if (res.status === 401) {
          clearStoredAuth();
          router.replace("/login");
          return;
        }
        const data = await res.json();
        if (!res.ok) throw new Error(data.message || "تعذر تحميل عرض السعر");
        const q = data.quotation;
        setQuotationNumber(q.quotationNumber);
        setInitialData({
          id: q.id,
          customerId: q.customerId,
          employeeId: q.employeeId,
          warehouseId: q.warehouseId,
          invoiceDate: q.quotationDate?.slice(0, 10) || "",
          deliveryDate: q.validUntil?.slice(0, 10) || "",
          status: q.status,
          discountType: q.discountType,
          discountValue: q.discountValue,
          taxRate: q.taxRate,
          deliveryFee: q.deliveryFee,
          paidAmount: 0,
          notes: q.notes,
          currency: q.currency || "EGP",
          rateSnapshot: q.rateSnapshot || null,
          items: data.items || [],
        });
      })
      .catch((err) =>
        setError(err instanceof Error ? err.message : "خطأ غير متوقع"),
      )
      .finally(() => setLoading(false));
  }, [params.id, router]);

  return (
    <main className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-black text-slate-900 dark:text-white">
          ✏️ تعديل عرض السعر {quotationNumber}
        </h1>
        <Link
          href={`/crm/quotations/${params.id}`}
          className="px-4 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 text-xs font-bold"
        >
          ← العودة لعرض السعر
        </Link>
      </div>

      <AlertBanner type="error" message={error} onDismiss={() => setError(null)} />
      {loading ? (
        <LoadingSkeleton rows={6} />
      ) : initialData ? (
        <Suspense fallback={null}>
          <InvoiceForm
            mode="edit"
            documentMode="quotation"
            initialData={initialData}
          />
        </Suspense>
      ) : null}
    </main>
  );
}

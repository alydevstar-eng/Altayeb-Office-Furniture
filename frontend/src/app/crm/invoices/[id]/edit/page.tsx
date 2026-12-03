"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { AlertBanner } from "@/components/AlertBanner";
import { InvoiceForm, type InvoiceInitialData } from "@/components/InvoiceForm";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import {
  API_URL,
  clearStoredAuth,
  getStoredEmployee,
  getStoredToken,
} from "@/lib/api";

function EditInvoiceContent() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [initialData, setInitialData] = useState<InvoiceInitialData | null>(
    null,
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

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
        if (!res.ok) throw new Error("تعذر تحميل بيانات الفاتورة");
        const json = await res.json();
        setInitialData({
          ...json.invoice,
          items: json.items || [],
        });
      })
      .catch((err) =>
        setError(err instanceof Error ? err.message : "خطأ غير متوقع"),
      )
      .finally(() => setLoading(false));
  }, [params.id, router]);

  if (loading) {
    return (
      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-10">
        <LoadingSkeleton rows={5} />
      </main>
    );
  }

  if (!initialData) {
    return (
      <main className="max-w-3xl mx-auto px-4 py-16 space-y-4">
        <AlertBanner type="error" message={error || "الفاتورة غير موجودة"} />
        <Link href="/crm/invoices" className="text-sm font-bold text-amber-600">
          ← العودة للفواتير
        </Link>
      </main>
    );
  }

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-black text-slate-900 dark:text-white">
          ✏️ تعديل الفاتورة
        </h1>
        <Link
          href={`/crm/invoices/${params.id}`}
          className="px-4 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs font-bold"
        >
          ← معاينة الفاتورة
        </Link>
      </div>

      <InvoiceForm mode="edit" initialData={initialData} />
    </main>
  );
}

export default function EditInvoicePage() {
  return (
    <Suspense
      fallback={
        <main className="max-w-7xl mx-auto px-4 py-16 text-center text-sm text-slate-500">
          جاري التحميل...
        </main>
      }
    >
      <EditInvoiceContent />
    </Suspense>
  );
}

"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { PortfolioForm } from "@/components/PortfolioForm";

function NewPortfolioContent() {
  const sp = useSearchParams();
  return (
    <main className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black text-slate-900 dark:text-white">
            ➕ إضافة مشروع جديد لسابقة الأعمال
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            أضف صور وفيديوهات التنفيذ واربطها بالمنتج أو الباكدج والفاتورة.
          </p>
        </div>
        <Link
          href="/catalog/portfolio"
          className="px-4 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 text-xs font-bold"
        >
          ← سابقة الأعمال
        </Link>
      </div>

      <PortfolioForm
        defaultProductId={sp.get("productId")}
        defaultBundleId={sp.get("bundleId")}
        defaultInvoiceId={sp.get("invoiceId")}
      />
    </main>
  );
}

export default function NewPortfolioPage() {
  return (
    <Suspense fallback={<main className="p-8 text-center text-sm text-slate-500">جاري التحميل...</main>}>
      <NewPortfolioContent />
    </Suspense>
  );
}

"use client";

import Link from "next/link";
import { Suspense } from "react";
import { InvoiceForm } from "@/components/InvoiceForm";

export default function NewQuotationPage() {
  return (
    <main className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white">
            📋 إصدار عرض سعر رسمي جديد
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
            عرض سعر بنفس تنسيق الفاتورة مع تحديد تاريخ الصلاحية وإمكانية التحويل لفاتورة مبيعات بضغطة زر.
          </p>
        </div>
        <Link
          href="/crm/quotations"
          className="px-4 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs font-bold"
        >
          ← عروض الأسعار
        </Link>
      </div>

      <Suspense fallback={null}>
        <InvoiceForm mode="create" documentMode="quotation" />
      </Suspense>
    </main>
  );
}

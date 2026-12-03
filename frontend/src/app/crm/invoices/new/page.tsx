"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Suspense, useEffect } from "react";
import { InvoiceForm } from "@/components/InvoiceForm";
import { getStoredEmployee } from "@/lib/api";

export default function NewInvoicePage() {
  const router = useRouter();

  useEffect(() => {
    const user = getStoredEmployee();
    if (!user) {
      router.replace("/login");
      return;
    }
    if (!["sales", "sales_manager", "gm"].includes(user.roleKey)) {
      router.replace("/workspace");
    }
  }, [router]);

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black text-slate-900 dark:text-white">
            🧾 إصدار فاتورة مبيعات جديدة
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
            أضف المنتجات أو الأطقم وحدد الخصم والتوصيل والضريبة والمقدم
          </p>
        </div>
        <Link
          href="/crm/invoices"
          className="px-4 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs font-bold"
        >
          ← كل الفواتير
        </Link>
      </div>

      <Suspense
        fallback={
          <div className="p-8 text-center text-sm text-slate-500">
            جاري تجهيز نموذج الفاتورة...
          </div>
        }
      >
        <InvoiceForm mode="create" />
      </Suspense>
    </main>
  );
}

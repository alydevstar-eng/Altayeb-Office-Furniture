"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";
import { AlertBanner } from "@/components/AlertBanner";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import { API_URL, clearStoredAuth, getStoredEmployee, getStoredToken } from "@/lib/api";

interface InvoiceProfitItem {
  id: number;
  title: string;
  itemType: string;
  sku: string | null;
  quantity: number;
  unitSellEgp: number;
  unitCostEgp: number;
  revenueEgp: number;
  revenueUsd: number;
  costEgp: number;
  costUsd: number;
  profitEgp: number;
  profitUsd: number;
  marginPct: number;
}

interface InvoiceProfitDetail {
  usdRate: number;
  invoice: {
    id: number;
    invoiceNumber: string;
    invoiceDate: string;
    status: string;
    customerName: string;
    revenueEgp: number;
    revenueUsd: number;
    costEgp: number;
    costUsd: number;
    profitEgp: number;
    profitUsd: number;
    marginPct: number;
  };
  items: InvoiceProfitItem[];
}

function InvoiceProfitPreviewContent() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [data, setData] = useState<InvoiceProfitDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const token = getStoredToken();
    const user = getStoredEmployee();
    if (!token || !user) {
      router.replace("/login");
      return;
    }
    if (!["gm", "production"].includes(user.roleKey)) {
      router.replace("/workspace");
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/inventory/profits/invoices/${params.id}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) {
        clearStoredAuth();
        router.replace("/login");
        return;
      }
      if (!res.ok) throw new Error("تعذر تحميل تفاصيل أرباح الفاتورة");
      setData(await res.json());
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطأ غير متوقع");
    } finally {
      setLoading(false);
    }
  }, [params.id, router]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading) {
    return (
      <main className="max-w-6xl mx-auto px-4 py-8">
        <LoadingSkeleton rows={6} />
      </main>
    );
  }

  if (!data) {
    return (
      <main className="max-w-6xl mx-auto px-4 py-8 space-y-4">
        <AlertBanner type="error" message={error || "الفاتورة غير موجودة"} />
        <Link href="/analytics/profits" className="text-xs font-bold text-amber-600 hover:underline">
          ← العودة إلى قسم الأرباح
        </Link>
      </main>
    );
  }

  const { invoice, items, usdRate } = data;
  const costRatio = invoice.revenueEgp > 0 ? Math.min(100, Math.round((invoice.costEgp / invoice.revenueEgp) * 100)) : 0;
  const profitRatio = invoice.revenueEgp > 0 ? Math.max(0, 100 - costRatio) : 0;

  return (
    <main className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <section className="rounded-3xl bg-gradient-to-br from-slate-900 via-emerald-950 to-slate-900 text-white p-6 sm:p-8 shadow-lg border border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="text-xs text-emerald-300 font-bold">
            <Link href="/analytics/profits" className="hover:underline">التحليلات / الأرباح</Link>
            {" / "}
            <span>معاينة ربح الفاتورة</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-black">
            فاتورة {invoice.invoiceNumber}
          </h1>
          <div className="text-xs text-slate-300 flex flex-wrap gap-3">
            <span>العميل: <strong>{invoice.customerName}</strong></span>
            <span>التاريخ: {invoice.invoiceDate.slice(0, 10)}</span>
            <span>الصرف: 1$ = {usdRate} ج.م</span>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href={`/crm/invoices/${invoice.id}`}
            className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black"
          >
            🧾 فتح الفاتورة في المبيعات
          </Link>
          <Link
            href="/analytics/profits"
            className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold border border-white/15"
          >
            ← العودة للأرباح
          </Link>
        </div>
      </section>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 shadow-sm">
          <div className="text-xs text-slate-500">إجمالي الفاتورة</div>
          <div className="text-xl font-black mt-1">{invoice.revenueEgp.toLocaleString("en-US")} ج.م</div>
          <div className="text-xs font-bold text-sky-600 mt-0.5">≈ ${invoice.revenueUsd}</div>
        </div>
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 shadow-sm">
          <div className="text-xs text-slate-500">تكلفة التوريد (جنيه)</div>
          <div className="text-xl font-black text-rose-600 mt-1">{invoice.costEgp.toLocaleString("en-US")} ج.م</div>
          <div className="text-xs text-slate-400 mt-0.5">≈ ${invoice.costUsd}</div>
        </div>
        <div className="rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 p-4 shadow-sm">
          <div className="text-xs font-bold text-emerald-700 dark:text-emerald-300">صافي ربح الفاتورة</div>
          <div className={`text-xl font-black mt-1 ${invoice.profitEgp >= 0 ? "text-emerald-700 dark:text-emerald-400" : "text-rose-600"}`}>
            {invoice.profitEgp.toLocaleString("en-US")} ج.م
          </div>
          <div className="text-xs font-black text-emerald-600 mt-0.5">🇺🇸 ≈ ${invoice.profitUsd}</div>
        </div>
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 shadow-sm">
          <div className="text-xs text-slate-500">هامش الربح</div>
          <div className="text-xl font-black text-amber-600 mt-1">{invoice.marginPct}%</div>
          <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 mt-2 overflow-hidden flex">
            <div className="bg-rose-500 h-full" style={{ width: `${costRatio}%` }} />
            <div className="bg-emerald-500 h-full" style={{ width: `${profitRatio}%` }} />
          </div>
        </div>
      </div>

      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-x-auto shadow-sm">
        <div className="p-5 border-b border-slate-100 dark:border-slate-800">
          <h2 className="text-base font-black">تحليل ربحية بنود الفاتورة ({items.length})</h2>
        </div>
        <table className="w-full text-xs text-right">
          <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
            <tr>
              <th className="p-3">البند / SKU</th>
              <th className="p-3">الكمية</th>
              <th className="p-3">بيع الوحدة</th>
              <th className="p-3">توريد الوحدة</th>
              <th className="p-3">إجمالي البيع (ج.م / $)</th>
              <th className="p-3">إجمالي التوريد (ج.م)</th>
              <th className="p-3">صافي الربح (ج.م / $)</th>
              <th className="p-3">الهامش</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {items.map((it) => (
              <tr key={it.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/30">
                <td className="p-3">
                  <div className="font-bold">{it.title}</div>
                  {it.sku && <div className="text-[11px] font-mono text-slate-400">{it.sku}</div>}
                </td>
                <td className="p-3 font-bold">×{it.quantity}</td>
                <td className="p-3">{it.unitSellEgp.toLocaleString("en-US")} ج.م</td>
                <td className="p-3 font-bold text-rose-600">{it.unitCostEgp.toLocaleString("en-US")} ج.م</td>
                <td className="p-3">
                  <div className="font-bold">{it.revenueEgp.toLocaleString("en-US")} ج.م</div>
                  <div className="text-[11px] text-sky-600">≈ ${it.revenueUsd}</div>
                </td>
                <td className="p-3 font-bold text-rose-600">{it.costEgp.toLocaleString("en-US")} ج.م</td>
                <td className="p-3">
                  <div className={`font-black ${it.profitEgp >= 0 ? "text-emerald-600" : "text-rose-600"}`}>
                    {it.profitEgp.toLocaleString("en-US")} ج.م
                  </div>
                  <div className="text-[11px] font-bold text-emerald-600/80">≈ ${it.profitUsd}</div>
                </td>
                <td className="p-3 font-bold">{it.marginPct}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </main>
  );
}

export default function InvoiceProfitPreviewPage() {
  return (
    <Suspense fallback={<main className="max-w-6xl mx-auto px-4 py-8"><LoadingSkeleton rows={6} /></main>}>
      <InvoiceProfitPreviewContent />
    </Suspense>
  );
}

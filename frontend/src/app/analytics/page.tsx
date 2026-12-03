"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import { API_URL, getStoredEmployee, getStoredToken } from "@/lib/api";

export default function AnalyticsHubPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [roleKey, setRoleKey] = useState<string>("");
  const [summary, setSummary] = useState<{
    usdRate: number;
    netProfitEgp: number;
    netProfitUsd: number;
    marginPct: number;
    totalRevenueEgp: number;
    invoicesCount: number;
  } | null>(null);

  useEffect(() => {
    const token = getStoredToken();
    const user = getStoredEmployee();
    if (!token || !user) {
      router.replace("/login");
      return;
    }
    if (!["gm", "production", "sales_manager"].includes(user.roleKey)) {
      router.replace("/workspace");
      return;
    }
    setRoleKey(user.roleKey);

    async function load() {
      try {
        if (user && ["gm", "production"].includes(user.roleKey)) {
          const res = await fetch(`${API_URL}/api/inventory/profits?period=all`, {
            headers: { Authorization: `Bearer ${token}` },
          });
          if (res.ok) {
            const data = await res.json();
            setSummary({
              usdRate: data.usdRate,
              netProfitEgp: data.salesSummary.netProfitEgp,
              netProfitUsd: data.salesSummary.netProfitUsd,
              marginPct: data.salesSummary.marginPct,
              totalRevenueEgp: data.salesSummary.totalRevenueEgp,
              invoicesCount: data.salesSummary.invoicesCount,
            });
          }
        }
      } finally {
        setLoading(false);
      }
    }
    void load();
  }, [router]);

  const canSeeProfits = roleKey === "gm" || roleKey === "production";
  const canSeeSalesAnalytics = roleKey === "gm" || roleKey === "sales_manager";

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-slate-900 via-indigo-950 to-emerald-950 text-white p-6 sm:p-8 shadow-lg border border-slate-800">
        <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30 mb-3">
          <span>📊</span>
          <span>مركز التحليلات والتقارير التنفيذية</span>
        </span>
        <h1 className="text-2xl sm:text-3xl font-black">التحليلات والأرباح</h1>
        <p className="text-xs sm:text-sm text-slate-300 mt-1 max-w-2xl">
          مركز موحد لمتابعة صافي الأرباح بالجنيه والدولار، هوامش ربح الكتالوج، وأداء المبيعات والفواتير.
        </p>
      </section>

      {loading ? (
        <LoadingSkeleton rows={4} />
      ) : (
        <>
          {summary && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-sm">
                <div className="text-xs text-slate-500">إجمالي المبيعات ({summary.invoicesCount} فاتورة)</div>
                <div className="text-2xl font-black mt-1">
                  {summary.totalRevenueEgp.toLocaleString("en-US")} ج.م
                </div>
              </div>
              <div className="rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 p-5 shadow-sm">
                <div className="text-xs font-bold text-emerald-700 dark:text-emerald-300">صافي الربح (جنيه)</div>
                <div className="text-2xl font-black text-emerald-700 dark:text-emerald-400 mt-1">
                  {summary.netProfitEgp.toLocaleString("en-US")} ج.م
                </div>
              </div>
              <div className="rounded-2xl bg-sky-50/70 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-900 p-5 shadow-sm">
                <div className="text-xs font-bold text-sky-700 dark:text-sky-300">صافي الربح (دولار)</div>
                <div className="text-2xl font-black text-sky-700 dark:text-sky-400 mt-1" dir="ltr">
                  ${summary.netProfitUsd.toLocaleString("en-US")}
                </div>
              </div>
              <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-sm">
                <div className="text-xs text-slate-500">هامش الربح الإجمالي</div>
                <div className="text-2xl font-black text-amber-600 mt-1">{summary.marginPct}%</div>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {canSeeProfits && (
              <Link
                href="/analytics/profits"
                className="group rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-sm hover:border-emerald-500 transition space-y-3"
              >
                <div className="w-12 h-12 rounded-2xl bg-emerald-500/15 text-emerald-600 flex items-center justify-center text-2xl">
                  📈
                </div>
                <h2 className="text-lg font-black group-hover:text-emerald-600 transition">
                  الأرباح (جنيه / دولار)
                </h2>
                <p className="text-xs text-slate-500 leading-relaxed">
                  تحليل صافي أرباح الفواتير، أكثر الأصناف ربحًا، وهوامش ربح الكتالوج بالعملتين مع تقارير تفصيلية.
                </p>
                <div className="text-xs font-black text-emerald-600">فتح القسم ←</div>
              </Link>
            )}

            {canSeeProfits && (
              <Link
                href="/catalog/suppliers"
                className="group rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-sm hover:border-amber-500 transition space-y-3"
              >
                <div className="w-12 h-12 rounded-2xl bg-amber-500/15 text-amber-600 flex items-center justify-center text-2xl">
                  💵
                </div>
                <h2 className="text-lg font-black group-hover:text-amber-600 transition">
                  أسعار التوريد والتكلفة
                </h2>
                <p className="text-xs text-slate-500 leading-relaxed">
                  تحديث أسعار التوريد بالجنيه المصري لكل المنتجات والمتغيرات والأطقم ومحاكاة هوامش الربح.
                </p>
                <div className="text-xs font-black text-amber-600">إدارة التكاليف ←</div>
              </Link>
            )}

            {canSeeSalesAnalytics && (
              <Link
                href="/analytics/sales-analytics"
                className="group rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-sm hover:border-sky-500 transition space-y-3"
              >
                <div className="w-12 h-12 rounded-2xl bg-sky-500/15 text-sky-600 flex items-center justify-center text-2xl">
                  📊
                </div>
                <h2 className="text-lg font-black group-hover:text-sky-600 transition">
                  تحليلات المبيعات
                </h2>
                <p className="text-xs text-slate-500 leading-relaxed">
                  متابعة أداء مندوبي المبيعات، العملاء، والتقارير اليومية ومؤشرات الإنجاز.
                </p>
                <div className="text-xs font-black text-sky-600">فتح تحليلات المبيعات ←</div>
              </Link>
            )}
          </div>
        </>
      )}
    </main>
  );
}

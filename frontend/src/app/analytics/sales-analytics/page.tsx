"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { AlertBanner } from "@/components/AlertBanner";
import { AnalyticsNav } from "@/components/AnalyticsNav";
import { CardGridSkeleton } from "@/components/LoadingSkeleton";
import {
  API_URL,
  clearStoredAuth,
  type Customer,
  type Employee,
  getStoredToken,
} from "@/lib/api";

interface SalesPerformanceRow {
  salesId: number;
  fullName: string;
  username: string;
  role: string;
  roleKey: string;
  totalCustomers: number;
  newCount: number;
  followupCount: number;
  contractedCount: number;
  postponedCount: number;
  notesCount: number;
}

interface AnalyticsSummary {
  date: string;
  financialSummary?: {
    grossSales: number;
    totalReturns: number;
    netSales: number;
    totalCost: number;
    netProfit: number;
    profitMarginPct: number;
    invoicesCount: number;
    totalPurchases: number;
  };
  usdFinancialSummary?: {
    grossSales: number;
    totalReturns: number;
    netSales: number;
    invoicesCount: number;
  };
  salesPerformance: SalesPerformanceRow[];
  dailyAdded: Customer[];
  dailyUpdated: Customer[];
  dailyNotes: Array<{ id: number }>;
  dailyDocuments: Array<{ id: number }>;
}

const FEATURE_CARDS = [
  {
    href: "/analytics/sales-analytics/search",
    icon: "🔍",
    title: "البحث المتقدم",
    description: "بحث دقيق عن أي عميل أو موظف بالكود أو الهاتف أو العنوان أو التاريخ",
    badge: "عملاء وموظفين",
  },
  {
    href: "/analytics/sales-analytics/notes",
    icon: "📝",
    title: "فهرس الملاحظات",
    description: "تصفية وفهرسة جميع ملاحظات المتابعة حسب العميل أو الموظف أو الفترة",
    badge: "توثيق شامل",
  },
  {
    href: "/analytics/sales-analytics/evaluations",
    icon: "⭐",
    title: "التقييمات اليومية",
    description: "تقييم أداء موظفي المبيعات بالنجوم مع ملاحظات إدارية يومية",
    badge: "تقييم الأداء",
  },
  {
    href: "/analytics/sales-analytics/daily",
    icon: "📅",
    title: "الملخصات اليومية",
    description: "تقرير يومي بالعملاء المضافين والمحدثين والملاحظات والمستندات",
    badge: "تقرير يومي",
  },
  {
    href: "/analytics/sales-analytics/transfer",
    icon: "🔄",
    title: "نقل العملاء",
    description: "إعادة تعيين العملاء بين الموظفين مع توثيق تلقائي في الملاحظات",
    badge: "إدارة الفريق",
  },
];

export default function SalesAnalyticsOverviewPage() {
  const router = useRouter();
  const [summary, setSummary] = useState<AnalyticsSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadAnalytics = useCallback(async () => {
    const token = getStoredToken();
    if (!token) {
      router.replace("/login");
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const meRes = await fetch(`${API_URL}/api/auth/me`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (meRes.status === 401) {
        clearStoredAuth();
        router.replace("/login");
        return;
      }
      const me: Employee = await meRes.json();
      if (me.roleKey !== "sales_manager" && me.roleKey !== "gm") {
        router.replace("/workspace");
        return;
      }

      const res = await fetch(`${API_URL}/api/customers/analytics/summary`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error("تعذر تحميل تحليلات المبيعات");
      setSummary(await res.json());
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطأ في الاتصال");
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void loadAnalytics();
  }, [loadAnalytics]);

  const totalCustomers =
    summary?.salesPerformance.reduce((acc, r) => acc + r.totalCustomers, 0) ?? 0;
  const totalContracted =
    summary?.salesPerformance.reduce((acc, r) => acc + r.contractedCount, 0) ?? 0;

  return (
    <main className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-8">
      {/* Executive Hero Banner */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-slate-900 via-slate-800 to-amber-950/90 text-white p-6 sm:p-10 shadow-lg border border-slate-800">
        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-3 max-w-2xl">
            <span className="inline-block px-3 py-1 rounded-full text-xs font-bold bg-amber-500/20 text-amber-300 border border-amber-400/30">
              مركز قيادة المبيعات والتحليلات
            </span>
            <h1 className="text-2xl sm:text-4xl font-extrabold leading-tight">
              تحليلات السيلز <span className="text-amber-400">والملخصات اليومية</span>
            </h1>
            <p className="text-sm sm:text-base text-slate-300 leading-relaxed">
              منصة متكاملة لمتابعة أداء جميع الموظفين المرتبطين بالعملاء، فهرسة
              الملاحظات، التقييمات اليومية، ونقل العملاء بدقة واحترافية.
            </p>
          </div>

          <div className="flex flex-wrap gap-3 shrink-0">
            <Link
              href="/analytics/sales-analytics/evaluations/new"
              className="px-5 py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold shadow-sm transition"
            >
              ⭐ إضافة تقييم يومي
            </Link>
            <Link
              href="/crm/customers"
              className="px-5 py-3 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold border border-white/20 transition"
            >
              👥 إدارة العملاء
            </Link>
          </div>
        </div>
      </section>

      <AnalyticsNav />
      <AlertBanner type="error" message={error} onDismiss={() => setError(null)} />

      {/* Net Profit & Financial Analytics */}
      {summary?.financialSummary && (
        <section className="space-y-3">
          <h2 className="text-sm font-bold text-slate-700 dark:text-slate-300">
            💰 تحليل المبيعات وصافي الربح — 🇪🇬 الجنيه المصري (بناءً على تكلفة المنتجات والمرتجعات)
          </h2>
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <div className="text-xs text-slate-400">صافي المبيعات (ج.م)</div>
              <div className="text-xl font-black text-sky-600 dark:text-sky-400 mt-1">
                {summary.financialSummary.netSales.toLocaleString("en-US")} ج.م
              </div>
              <div className="text-[11px] text-slate-400 mt-0.5">
                {summary.financialSummary.invoicesCount} فاتورة (بعد خصم {summary.financialSummary.totalReturns.toLocaleString("en-US")} مرتجعات)
              </div>
            </div>
            <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <div className="text-xs text-slate-400">إجمالي التكلفة (COGS)</div>
              <div className="text-xl font-black text-rose-600 dark:text-rose-400 mt-1">
                {summary.financialSummary.totalCost.toLocaleString("en-US")} ج.م
              </div>
            </div>
            <div className="p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/50">
              <div className="text-xs text-emerald-700 dark:text-emerald-300 font-bold">
                صافي الربح الفعلي
              </div>
              <div className="text-xl font-black text-emerald-700 dark:text-emerald-300 mt-1">
                {summary.financialSummary.netProfit.toLocaleString("en-US")} ج.م
              </div>
            </div>
            <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <div className="text-xs text-slate-400">هامش الربح</div>
              <div className="text-xl font-black text-amber-600 dark:text-amber-400 mt-1">
                {summary.financialSummary.profitMarginPct}%
              </div>
            </div>
            <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <div className="text-xs text-slate-400">إجمالي المشتريات</div>
              <div className="text-xl font-black text-slate-900 dark:text-white mt-1">
                {summary.financialSummary.totalPurchases.toLocaleString("en-US")} ج.م
              </div>
            </div>
          </div>

          {summary.usdFinancialSummary && (
            <div className="p-4 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-900/40 flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="text-xs font-black text-emerald-800 dark:text-emerald-300">
                  🇺🇸 مبيعات الدولار الأمريكي (حساب منفصل تماماً عن الجنيه)
                </div>
                <div className="text-[11px] text-emerald-700/80 dark:text-emerald-400/80 mt-0.5">
                  عدد الفواتير: {summary.usdFinancialSummary.invoicesCount} فاتورة • إجمالي قبل المرتجعات: {summary.usdFinancialSummary.grossSales.toLocaleString("en-US")} $
                  {summary.usdFinancialSummary.totalReturns > 0 && ` • مرتجعات: ${summary.usdFinancialSummary.totalReturns.toLocaleString("en-US")} $`}
                </div>
              </div>
              <div className="text-2xl font-black text-emerald-700 dark:text-emerald-300">
                {summary.usdFinancialSummary.netSales.toLocaleString("en-US")} $
              </div>
            </div>
          )}
        </section>
      )}

      {/* Prominent Feature Cards */}
      <section className="space-y-3">
        <h2 className="text-sm font-bold text-slate-700 dark:text-slate-300">
          أقسام التحليلات والمتابعة
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {FEATURE_CARDS.map((card) => (
            <Link
              key={card.href}
              href={card.href}
              className="group bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 hover:border-amber-400 dark:hover:border-amber-500 shadow-xs transition flex flex-col justify-between space-y-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="h-11 w-11 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-xl group-hover:scale-110 transition-transform">
                  {card.icon}
                </div>
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300">
                  {card.badge}
                </span>
              </div>
              <div>
                <h3 className="font-bold text-slate-900 dark:text-white group-hover:text-amber-600 dark:group-hover:text-amber-400 transition">
                  {card.title}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                  {card.description}
                </p>
              </div>
            </Link>
          ))}
        </div>
      </section>

      {loading || !summary ? (
        <CardGridSkeleton count={4} />
      ) : (
        <>
          <section className="grid grid-cols-2 lg:grid-cols-5 gap-4">
            <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800">
              <div className="text-xs text-slate-500 dark:text-slate-400">إجمالي العملاء</div>
              <div className="text-2xl font-extrabold text-slate-900 dark:text-white mt-1">
                {totalCustomers}
              </div>
            </div>
            <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800">
              <div className="text-xs text-slate-500 dark:text-slate-400">تم التعاقد</div>
              <div className="text-2xl font-extrabold text-emerald-600 dark:text-emerald-400 mt-1">
                {totalContracted}
              </div>
            </div>
            <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800">
              <div className="text-xs text-slate-500 dark:text-slate-400">مضافون اليوم</div>
              <div className="text-2xl font-extrabold text-sky-600 dark:text-sky-400 mt-1">
                {summary.dailyAdded.length}
              </div>
            </div>
            <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800">
              <div className="text-xs text-slate-500 dark:text-slate-400">تحديثات اليوم</div>
              <div className="text-2xl font-extrabold text-amber-600 dark:text-amber-400 mt-1">
                {summary.dailyUpdated.length}
              </div>
            </div>
            <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800">
              <div className="text-xs text-slate-500 dark:text-slate-400">ملاحظات اليوم</div>
              <div className="text-2xl font-extrabold text-purple-600 dark:text-purple-400 mt-1">
                {summary.dailyNotes.length}
              </div>
            </div>
          </section>

          <section className="bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white mb-4">
              أداء جميع الموظفين المرتبطين بالعملاء ({summary.salesPerformance.length})
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-right">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 text-xs">
                    <th className="py-2.5 pl-4">الموظف</th>
                    <th className="py-2.5 pl-4">الرتبة</th>
                    <th className="py-2.5 pl-4">إجمالي العملاء</th>
                    <th className="py-2.5 pl-4">جديد</th>
                    <th className="py-2.5 pl-4">قيد المتابعة</th>
                    <th className="py-2.5 pl-4">تم التعاقد</th>
                    <th className="py-2.5 pl-4">مؤجل</th>
                    <th className="py-2.5 pl-4">الملاحظات</th>
                    <th className="py-2.5 text-left">إجراء</th>
                  </tr>
                </thead>
                <tbody>
                  {summary.salesPerformance.map((rep) => (
                    <tr
                      key={rep.salesId}
                      className="border-b border-slate-100 dark:border-slate-800/70"
                    >
                      <td className="py-3 pl-4 font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                        {rep.fullName}{" "}
                        <span className="font-mono text-xs text-slate-400">
                          (@{rep.username})
                        </span>
                      </td>
                      <td className="py-3 pl-4 text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {rep.role}
                      </td>
                      <td className="py-3 pl-4 font-extrabold text-slate-900 dark:text-white">
                        {rep.totalCustomers}
                      </td>
                      <td className="py-3 pl-4 text-sky-600 dark:text-sky-400 font-semibold">
                        {rep.newCount}
                      </td>
                      <td className="py-3 pl-4 text-amber-600 dark:text-amber-400 font-semibold">
                        {rep.followupCount}
                      </td>
                      <td className="py-3 pl-4 text-emerald-600 dark:text-emerald-400 font-semibold">
                        {rep.contractedCount}
                      </td>
                      <td className="py-3 pl-4 text-slate-500 dark:text-slate-400">
                        {rep.postponedCount}
                      </td>
                      <td className="py-3 pl-4 font-semibold text-purple-600 dark:text-purple-400">
                        {rep.notesCount}
                      </td>
                      <td className="py-3 text-left space-x-3 space-x-reverse whitespace-nowrap">
                        <Link
                          href={`/analytics/sales-analytics/evaluations/new?employeeId=${rep.salesId}`}
                          className="text-xs text-emerald-600 dark:text-emerald-400 hover:underline font-bold"
                        >
                          ⭐ تقييم
                        </Link>
                        <Link
                          href={`/analytics/sales-analytics/search?employeeId=${rep.salesId}`}
                          className="text-xs text-amber-600 dark:text-amber-400 hover:underline font-bold"
                        >
                          العملاء ←
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </main>
  );
}

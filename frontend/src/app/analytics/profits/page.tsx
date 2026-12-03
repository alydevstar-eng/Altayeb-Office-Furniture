"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertBanner } from "@/components/AlertBanner";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import { PrintHeader } from "@/components/PrintHeader";
import { ViewToggle, type ViewMode } from "@/components/ViewToggle";
import { API_URL, clearStoredAuth, getStoredEmployee, getStoredToken } from "@/lib/api";
import { exportToExcelCsv } from "@/lib/export";

interface ProfitInvoiceRow {
  id: number;
  invoiceNumber: string;
  invoiceDate: string;
  customerName: string;
  itemsCount: number;
  revenueEgp: number;
  revenueUsd: number;
  costEgp: number;
  costUsd: number;
  profitEgp: number;
  profitUsd: number;
  marginPct: number;
}

interface TopProfitItem {
  title: string;
  itemType: string;
  quantity: number;
  revenueEgp: number;
  revenueUsd: number;
  costEgp: number;
  costUsd: number;
  profitEgp: number;
  profitUsd: number;
  marginPct: number;
}

interface CatalogMarginRow {
  id: number;
  kind: "product" | "variant" | "bundle";
  code: string | null;
  name: string;
  category: string | null;
  sellEgp: number;
  sellUsd: number;
  costEgp: number;
  costUsd: number;
  profitEgp: number;
  profitUsd: number;
  marginPct: number;
  costMode?: "auto" | "manual";
}

interface ProfitsReport {
  period: string;
  usdRate: number;
  salesSummary: {
    invoicesCount: number;
    totalRevenueEgp: number;
    totalRevenueUsd: number;
    totalCostEgp: number;
    totalCostUsd: number;
    netProfitEgp: number;
    netProfitUsd: number;
    marginPct: number;
  };
  catalogSummary: {
    totalItems: number;
    missingCostCount: number;
    negativeMarginCount: number;
  };
  invoices: ProfitInvoiceRow[];
  topItems: TopProfitItem[];
  catalogRows: CatalogMarginRow[];
}

const PERIODS = [
  { key: "all", label: "كل الفترات" },
  { key: "today", label: "اليوم" },
  { key: "week", label: "آخر 7 أيام" },
  { key: "month", label: "هذا الشهر" },
  { key: "year", label: "هذه السنة" },
];

export default function ProfitsPage() {
  const router = useRouter();
  const [period, setPeriod] = useState("all");
  const [tab, setTab] = useState<"invoices" | "topItems" | "catalog">("invoices");
  const [viewMode, setViewMode] = useState<ViewMode>("table");
  const [search, setSearch] = useState("");
  const [report, setReport] = useState<ProfitsReport | null>(null);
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
    setError(null);
    try {
      const res = await fetch(`${API_URL}/api/inventory/profits?period=${encodeURIComponent(period)}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status === 401) {
        clearStoredAuth();
        router.replace("/login");
        return;
      }
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.message || "تعذر تحميل تقرير الأرباح");
      }
      setReport(await res.json());
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطأ غير متوقع");
    } finally {
      setLoading(false);
    }
  }, [router, period]);

  useEffect(() => {
    void load();
  }, [load]);

  const filteredInvoices = useMemo(() => {
    const list = report?.invoices || [];
    const q = search.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (i) =>
        i.invoiceNumber.toLowerCase().includes(q) ||
        i.customerName.toLowerCase().includes(q),
    );
  }, [report, search]);

  const filteredTopItems = useMemo(() => {
    const list = report?.topItems || [];
    const q = search.trim().toLowerCase();
    if (!q) return list;
    return list.filter((i) => i.title.toLowerCase().includes(q));
  }, [report, search]);

  const filteredCatalog = useMemo(() => {
    const list = report?.catalogRows || [];
    const q = search.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (r) =>
        r.name.toLowerCase().includes(q) ||
        (r.code || "").toLowerCase().includes(q) ||
        (r.category || "").toLowerCase().includes(q),
    );
  }, [report, search]);

  const s = report?.salesSummary;
  const costRatio = s && s.totalRevenueEgp > 0 ? Math.min(100, Math.round((s.totalCostEgp / s.totalRevenueEgp) * 100)) : 0;
  const profitRatio = s && s.totalRevenueEgp > 0 ? Math.max(0, 100 - costRatio) : 0;
  const top5 = (report?.topItems || []).slice(0, 5);
  const maxTopProfit = top5.length > 0 ? Math.max(...top5.map((t) => Math.max(1, t.profitEgp))) : 1;

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <PrintHeader
        title="تقرير الأرباح وهوامش الربحية (جنيه مصري / دولار أمريكي)"
        subtitle={`الفترة: ${PERIODS.find((p) => p.key === period)?.label || period} • سعر الصرف: 1$ = ${report?.usdRate ?? 50} ج.م`}
      />
      {/* Header */}
      <section className="no-print relative overflow-hidden rounded-3xl bg-gradient-to-br from-slate-900 via-emerald-950 to-slate-900 text-white p-6 sm:p-8 shadow-lg border border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-2">
          <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30">
            <span>📊</span>
            <span>التحليلات — قسم الأرباح (جنيه مصري + دولار أمريكي)</span>
          </span>
          <h1 className="text-2xl sm:text-3xl font-black">
            لوحة الأرباح والتحليل المالي المتقدم
          </h1>
          <p className="text-xs sm:text-sm text-slate-300 max-w-2xl">
            تحليل تفصيلي لصافي الأرباح الفعلية من الفواتير ومن كتالوج المنتجات والأطقم بالعملتين (سعر الصرف المعتمد: 1$ = {report?.usdRate ?? 50} ج.م).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/catalog/suppliers"
            className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold border border-white/15"
          >
            💵 إدارة أسعار التوريد
          </Link>
          <button
            type="button"
            onClick={() => window.print()}
            className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold"
          >
            🖨️ طباعة التقرير
          </button>
          <button
            type="button"
            onClick={() => {
              if (!report) return;
              if (tab === "invoices") {
                exportToExcelCsv(
                  "profits-invoices",
                  ["رقم الفاتورة", "التاريخ", "العميل", "المبيعات ج.م", "المبيعات $", "التوريد ج.م", "الربح ج.م", "الربح $", "الهامش %"],
                  filteredInvoices.map((i) => [
                    i.invoiceNumber,
                    i.invoiceDate,
                    i.customerName,
                    i.revenueEgp,
                    i.revenueUsd,
                    i.costEgp,
                    i.profitEgp,
                    i.profitUsd,
                    `${i.marginPct}%`,
                  ]),
                );
              } else if (tab === "topItems") {
                exportToExcelCsv(
                  "profits-items",
                  ["الصنف", "الكمية المباعة", "المبيعات ج.م", "المبيعات $", "التوريد ج.م", "الربح ج.م", "الربح $", "الهامش %"],
                  filteredTopItems.map((i) => [
                    i.title,
                    i.quantity,
                    i.revenueEgp,
                    i.revenueUsd,
                    i.costEgp,
                    i.profitEgp,
                    i.profitUsd,
                    `${i.marginPct}%`,
                  ]),
                );
              } else {
                exportToExcelCsv(
                  "profits-catalog",
                  ["الكود", "النوع", "الاسم", "البيع ج.م", "البيع $", "التوريد ج.م", "الربح ج.م", "الربح $", "الهامش %"],
                  filteredCatalog.map((c) => [
                    c.code || "",
                    c.kind,
                    c.name,
                    c.sellEgp,
                    c.sellUsd,
                    c.costEgp,
                    c.profitEgp,
                    c.profitUsd,
                    `${c.marginPct}%`,
                  ]),
                );
              }
            }}
            className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black"
          >
            📥 تصدير Excel
          </button>
        </div>
      </section>

      {error && <AlertBanner type="error" message={error} onDismiss={() => setError(null)} />}

      {/* Period Filter */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-bold text-slate-500 ml-1">الفترة:</span>
        {PERIODS.map((p) => (
          <button
            key={p.key}
            type="button"
            onClick={() => setPeriod(p.key)}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold border transition ${
              period === p.key
                ? "bg-slate-900 text-white dark:bg-amber-500 dark:text-slate-950 border-transparent"
                : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:bg-slate-50"
            }`}
          >
            {p.label}
          </button>
        ))}
      </div>

      {/* KPI Cards (EGP + USD) */}
      {s && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-sm">
            <div className="text-xs text-slate-500">إجمالي المبيعات ({s.invoicesCount} فاتورة)</div>
            <div className="text-2xl font-black text-slate-900 dark:text-white mt-1">
              {s.totalRevenueEgp.toLocaleString("en-US")} ج.م
            </div>
            <div className="text-xs font-bold text-emerald-600 mt-1">
              🇺🇸 ≈ ${s.totalRevenueUsd.toLocaleString("en-US")}
            </div>
          </div>

          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-sm">
            <div className="text-xs text-slate-500">إجمالي تكلفة التوريد (جنيه فقط)</div>
            <div className="text-2xl font-black text-rose-600 dark:text-rose-400 mt-1">
              {s.totalCostEgp.toLocaleString("en-US")} ج.م
            </div>
            <div className="text-xs font-semibold text-slate-400 mt-1">
              ما يعادل ≈ ${s.totalCostUsd.toLocaleString("en-US")}
            </div>
          </div>

          <div className="rounded-2xl bg-gradient-to-br from-emerald-50 to-teal-50 dark:from-emerald-950/50 dark:to-teal-950/40 border border-emerald-200 dark:border-emerald-800 p-5 shadow-sm">
            <div className="text-xs font-bold text-emerald-700 dark:text-emerald-300">صافي الربح الفعلي</div>
            <div className={`text-2xl font-black mt-1 ${s.netProfitEgp >= 0 ? "text-emerald-700 dark:text-emerald-400" : "text-rose-600"}`}>
              {s.netProfitEgp.toLocaleString("en-US")} ج.م
            </div>
            <div className="text-sm font-black text-emerald-600 dark:text-emerald-300 mt-1">
              🇺🇸 ≈ ${s.netProfitUsd.toLocaleString("en-US")}
            </div>
          </div>

          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-sm">
            <div className="text-xs text-slate-500">هامش الربح الإجمالي</div>
            <div className="text-2xl font-black text-amber-600 dark:text-amber-400 mt-1">
              {s.marginPct}%
            </div>
            <div className="text-[11px] text-slate-500 mt-1">
              عناصر بدون تكلفة: {report?.catalogSummary.missingCostCount ?? 0}
            </div>
          </div>
        </div>
      )}

      {/* Visual Breakdown + Top 5 Bar Chart */}
      {s && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-black">توزيع الإيرادات: التكلفة مقابل صافي الربح</h2>
              <span className="text-xs font-bold text-slate-400">نسبة مئوية</span>
            </div>
            <div className="w-full h-5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden flex">
              <div
                className="bg-rose-500 h-full transition-all"
                style={{ width: `${costRatio}%` }}
                title={`التكلفة: ${costRatio}%`}
              />
              <div
                className="bg-emerald-500 h-full transition-all"
                style={{ width: `${profitRatio}%` }}
                title={`الربح: ${profitRatio}%`}
              />
            </div>
            <div className="flex items-center justify-between text-xs font-bold">
              <span className="flex items-center gap-1.5 text-rose-600">
                <span className="w-3 h-3 rounded-full bg-rose-500 inline-block" />
                تكلفة التوريد ({costRatio}%)
              </span>
              <span className="flex items-center gap-1.5 text-emerald-600">
                <span className="w-3 h-3 rounded-full bg-emerald-500 inline-block" />
                صافي الربح ({profitRatio}%)
              </span>
            </div>
          </div>

          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-sm space-y-3">
            <h2 className="text-sm font-black">🏆 أعلى 5 أصناف تحقيقًا للربح</h2>
            {top5.length === 0 ? (
              <div className="text-xs text-slate-400 py-4 text-center">لا توجد مبيعات في هذه الفترة</div>
            ) : (
              <div className="space-y-2.5">
                {top5.map((t, i) => {
                  const pct = Math.max(4, Math.round((Math.max(0, t.profitEgp) / maxTopProfit) * 100));
                  return (
                    <div key={i} className="space-y-1">
                      <div className="flex justify-between text-[11px] font-bold">
                        <span className="truncate max-w-[60%]">{t.title}</span>
                        <span className="text-emerald-600">
                          {t.profitEgp.toLocaleString("en-US")} ج.م (≈ ${t.profitUsd})
                        </span>
                      </div>
                      <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div className="h-full bg-emerald-500 rounded-full" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tabs & Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setTab("invoices")}
            className={`px-4 py-2 rounded-xl text-xs font-bold border transition ${
              tab === "invoices"
                ? "bg-amber-500 text-slate-950 border-amber-500"
                : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800"
            }`}
          >
            🧾 أرباح الفواتير ({filteredInvoices.length})
          </button>
          <button
            type="button"
            onClick={() => setTab("topItems")}
            className={`px-4 py-2 rounded-xl text-xs font-bold border transition ${
              tab === "topItems"
                ? "bg-amber-500 text-slate-950 border-amber-500"
                : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800"
            }`}
          >
            🏆 أكثر الأصناف ربحًا ({filteredTopItems.length})
          </button>
          <button
            type="button"
            onClick={() => setTab("catalog")}
            className={`px-4 py-2 rounded-xl text-xs font-bold border transition ${
              tab === "catalog"
                ? "bg-amber-500 text-slate-950 border-amber-500"
                : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800"
            }`}
          >
            📊 هوامش ربح الكتالوج ({filteredCatalog.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="بحث..."
            className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs w-52"
          />
          <ViewToggle value={viewMode} onChange={setViewMode} />
        </div>
      </div>

      {loading ? (
        <LoadingSkeleton rows={6} />
      ) : tab === "invoices" ? (
        viewMode === "table" ? (
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-x-auto shadow-sm">
            <table className="w-full text-xs text-right">
              <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
                <tr>
                  <th className="p-3">رقم الفاتورة</th>
                  <th className="p-3">العميل</th>
                  <th className="p-3">التاريخ</th>
                  <th className="p-3">المبيعات (ج.م / $)</th>
                  <th className="p-3">التوريد (ج.م)</th>
                  <th className="p-3">الربح (ج.م / $)</th>
                  <th className="p-3">الهامش</th>
                  <th className="p-3">معاينة</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredInvoices.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="p-8 text-center text-slate-400">
                      لا توجد فواتير في هذه الفترة
                    </td>
                  </tr>
                ) : (
                  filteredInvoices.map((inv) => (
                    <tr key={inv.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/30">
                      <td className="p-3 font-mono font-bold text-amber-600">
                        <Link href={`/analytics/profits/invoice/${inv.id}`} className="hover:underline">
                          {inv.invoiceNumber}
                        </Link>
                      </td>
                      <td className="p-3 font-bold">{inv.customerName}</td>
                      <td className="p-3 text-slate-500">{inv.invoiceDate.slice(0, 10)}</td>
                      <td className="p-3">
                        <div className="font-bold">{inv.revenueEgp.toLocaleString("en-US")} ج.م</div>
                        <div className="text-[11px] text-emerald-600">≈ ${inv.revenueUsd.toLocaleString("en-US")}</div>
                      </td>
                      <td className="p-3 font-semibold text-rose-600">
                        {inv.costEgp.toLocaleString("en-US")} ج.م
                      </td>
                      <td className="p-3">
                        <div className={`font-black ${inv.profitEgp >= 0 ? "text-emerald-600" : "text-rose-600"}`}>
                          {inv.profitEgp.toLocaleString("en-US")} ج.م
                        </div>
                        <div className="text-[11px] font-bold text-emerald-600/80">
                          ≈ ${inv.profitUsd.toLocaleString("en-US")}
                        </div>
                      </td>
                      <td className="p-3 font-bold">{inv.marginPct}%</td>
                      <td className="p-3">
                        <Link
                          href={`/analytics/profits/invoice/${inv.id}`}
                          className="px-2.5 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-800 text-white font-bold hover:opacity-90"
                        >
                          👁️ معاينة الربح
                        </Link>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        ) : (
          <div className={viewMode === "grid" ? "grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4" : "space-y-3"}>
            {filteredInvoices.map((inv) => (
              <div key={inv.id} className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 shadow-sm space-y-2">
                <div className="flex justify-between items-start">
                  <div>
                    <Link href={`/analytics/profits/invoice/${inv.id}`} className="font-mono font-bold text-xs text-amber-600 hover:underline">
                      {inv.invoiceNumber}
                    </Link>
                    <div className="font-black text-sm">{inv.customerName}</div>
                    <div className="text-[11px] text-slate-500">{inv.invoiceDate.slice(0, 10)}</div>
                  </div>
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300">
                    {inv.marginPct}%
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
                  <div>
                    <div className="text-[10px] text-slate-400">المبيعات</div>
                    <div className="font-bold">{inv.revenueEgp.toLocaleString("en-US")} ج.م</div>
                    <div className="text-[10px] text-emerald-600">≈ ${inv.revenueUsd}</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-400">التوريد</div>
                    <div className="font-bold text-rose-600">{inv.costEgp.toLocaleString("en-US")} ج.م</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-400">الصافي</div>
                    <div className="font-black text-emerald-600">{inv.profitEgp.toLocaleString("en-US")} ج.م</div>
                    <div className="text-[10px] font-bold text-emerald-600">≈ ${inv.profitUsd}</div>
                  </div>
                </div>
                <Link
                  href={`/analytics/profits/invoice/${inv.id}`}
                  className="block text-center py-1.5 rounded-xl bg-slate-900 dark:bg-slate-800 text-white text-xs font-bold"
                >
                  👁️ معاينة تفاصيل ربح الفاتورة
                </Link>
              </div>
            ))}
          </div>
        )
      ) : tab === "topItems" ? (
        viewMode === "table" ? (
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-x-auto shadow-sm">
            <table className="w-full text-xs text-right">
              <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
                <tr>
                  <th className="p-3">الصنف</th>
                  <th className="p-3">الكمية المباعة</th>
                  <th className="p-3">إجمالي المبيعات (ج.م / $)</th>
                  <th className="p-3">إجمالي التوريد (ج.م)</th>
                  <th className="p-3">صافي الربح (ج.م / $)</th>
                  <th className="p-3">الهامش</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredTopItems.map((it, idx) => (
                  <tr key={idx} className="hover:bg-slate-50 dark:hover:bg-slate-800/30">
                    <td className="p-3 font-bold">{it.title}</td>
                    <td className="p-3 font-bold">{it.quantity}</td>
                    <td className="p-3">
                      <div className="font-bold">{it.revenueEgp.toLocaleString("en-US")} ج.م</div>
                      <div className="text-[11px] text-emerald-600">≈ ${it.revenueUsd.toLocaleString("en-US")}</div>
                    </td>
                    <td className="p-3 font-semibold text-rose-600">
                      {it.costEgp.toLocaleString("en-US")} ج.م
                    </td>
                    <td className="p-3">
                      <div className={`font-black ${it.profitEgp >= 0 ? "text-emerald-600" : "text-rose-600"}`}>
                        {it.profitEgp.toLocaleString("en-US")} ج.م
                      </div>
                      <div className="text-[11px] font-bold text-emerald-600/80">
                        ≈ ${it.profitUsd.toLocaleString("en-US")}
                      </div>
                    </td>
                    <td className="p-3 font-bold">{it.marginPct}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className={viewMode === "grid" ? "grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4" : "space-y-3"}>
            {filteredTopItems.map((it, idx) => (
              <div key={idx} className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 shadow-sm space-y-2">
                <div className="flex justify-between">
                  <div className="font-black text-sm">{it.title}</div>
                  <span className="text-xs font-bold text-slate-500">×{it.quantity}</span>
                </div>
                <div className="flex justify-between text-xs pt-2 border-t border-slate-100 dark:border-slate-800">
                  <span className="text-emerald-600 font-black">
                    ربح: {it.profitEgp.toLocaleString("en-US")} ج.م (≈ ${it.profitUsd})
                  </span>
                  <span className="font-bold">{it.marginPct}%</span>
                </div>
              </div>
            ))}
          </div>
        )
      ) : viewMode === "table" ? (
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-x-auto shadow-sm">
          <table className="w-full text-xs text-right">
            <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
              <tr>
                <th className="p-3">الكود</th>
                <th className="p-3">المنتج / المتغير / الطقم</th>
                <th className="p-3">سعر البيع (ج.م / $)</th>
                <th className="p-3">سعر التوريد (ج.م)</th>
                <th className="p-3">الربح المتوقع (ج.م / $)</th>
                <th className="p-3">الهامش</th>
                <th className="p-3">تعديل التكلفة</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredCatalog.map((c, idx) => {
                const detailHref =
                  c.kind === "bundle"
                    ? `/catalog/suppliers/bundle/${c.id}`
                    : `/catalog/suppliers/product/${c.id}`;
                const editHref = `${detailHref}/edit`;
                return (
                  <tr key={idx} className="hover:bg-slate-50 dark:hover:bg-slate-800/30">
                    <td className="p-3 font-mono font-bold text-amber-600">{c.code || "—"}</td>
                    <td className="p-3">
                      <Link href={detailHref} className="font-bold hover:text-amber-500">
                        {c.name}
                      </Link>
                      <div className="text-[11px] text-slate-500">
                        {c.kind === "bundle" ? "طقم / باكدج" : c.kind === "variant" ? "متغير" : "منتج"}
                        {c.category ? ` • ${c.category}` : ""}
                      </div>
                    </td>
                    <td className="p-3">
                      <div className="font-bold">{c.sellEgp.toLocaleString("en-US")} ج.م</div>
                      <div className="text-[11px] text-emerald-600">≈ ${c.sellUsd.toLocaleString("en-US")}</div>
                    </td>
                    <td className="p-3">
                      {c.costEgp > 0 ? (
                        <span className="font-bold text-rose-600">{c.costEgp.toLocaleString("en-US")} ج.م</span>
                      ) : (
                        <span className="text-[11px] font-bold text-amber-600">غير محدد</span>
                      )}
                    </td>
                    <td className="p-3">
                      <div className={`font-black ${c.profitEgp >= 0 ? "text-emerald-600" : "text-rose-600"}`}>
                        {c.profitEgp.toLocaleString("en-US")} ج.م
                      </div>
                      <div className="text-[11px] font-bold text-emerald-600/80">
                        ≈ ${c.profitUsd.toLocaleString("en-US")}
                      </div>
                    </td>
                    <td className="p-3 font-bold">{c.marginPct}%</td>
                    <td className="p-3">
                      <Link
                        href={editHref}
                        className="px-2.5 py-1 rounded-lg bg-amber-500/20 text-amber-700 dark:text-amber-300 font-bold hover:bg-amber-500/30"
                      >
                        ✏️ تعديل
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className={viewMode === "grid" ? "grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4" : "space-y-3"}>
          {filteredCatalog.map((c, idx) => (
            <div key={idx} className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 shadow-sm space-y-2">
              <div className="flex justify-between">
                <div>
                  <div className="text-[11px] font-mono font-bold text-amber-600">{c.code || "—"}</div>
                  <div className="font-black text-sm">{c.name}</div>
                </div>
                <span className="text-xs font-bold">{c.marginPct}%</span>
              </div>
              <div className="flex justify-between text-xs pt-2 border-t border-slate-100 dark:border-slate-800">
                <span>التوريد: {c.costEgp.toLocaleString("en-US")} ج.م</span>
                <span className="text-emerald-600 font-black">
                  ربح: {c.profitEgp.toLocaleString("en-US")} ج.م (≈ ${c.profitUsd})
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
    </main>
  );
}

"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { AlertBanner } from "@/components/AlertBanner";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import { API_URL, clearStoredAuth, fetchExchangeRate, getStoredEmployee, getStoredToken } from "@/lib/api";

interface ProductVariant {
  id: number;
  sku: string | null;
  color: string | null;
  leatherColor: string | null;
  lengthCm: number | null;
  widthCm: number | null;
  heightCm: number | null;
  price: number;
  costPrice?: number;
}

interface ProductDetail {
  product: {
    id: number;
    productCode: string | null;
    name: string;
    category: string | null;
    basePrice: number | null;
    costPrice?: number;
    imageUrl: string | null;
  };
  variants: ProductVariant[];
}

function toUsdCeil(egp: number, rate: number): number {
  if (!rate || rate <= 0 || egp === 0) return 0;
  return egp > 0 ? Math.ceil(egp / rate) : -Math.ceil(Math.abs(egp) / rate);
}

function SupplyCostProductPreviewContent() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [data, setData] = useState<ProductDetail | null>(null);
  const [usdRate, setUsdRate] = useState<number>(50);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Simulator state
  const [simSell, setSimSell] = useState("");
  const [simCost, setSimCost] = useState("");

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
      const [res, rateData] = await Promise.all([
        fetch(`${API_URL}/api/products/${params.id}`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
        fetchExchangeRate().catch(() => null),
      ]);
      if (res.status === 401) {
        clearStoredAuth();
        router.replace("/login");
        return;
      }
      if (!res.ok) throw new Error("تعذر تحميل تفاصيل تكلفة المنتج");
      const detail: ProductDetail = await res.json();
      setData(detail);
      if (rateData?.record?.adjustedRate) setUsdRate(Number(rateData.record.adjustedRate));
      setSimSell(String(detail.product.basePrice ?? detail.variants[0]?.price ?? 0));
      setSimCost(String(detail.product.costPrice ?? detail.variants[0]?.costPrice ?? 0));
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطأ غير متوقع");
    } finally {
      setLoading(false);
    }
  }, [params.id, router]);

  useEffect(() => {
    void load();
  }, [load]);

  const simResult = useMemo(() => {
    const sell = Number(simSell || 0);
    const cost = Number(simCost || 0);
    const profit = Number((sell - cost).toFixed(2));
    const profitUsd = toUsdCeil(profit, usdRate);
    const margin = sell > 0 ? Number(((profit / sell) * 100).toFixed(1)) : 0;
    return { sell, cost, profit, profitUsd, margin };
  }, [simSell, simCost, usdRate]);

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
        <AlertBanner type="error" message={error || "المنتج غير موجود"} />
        <Link href="/catalog/suppliers" className="text-xs font-bold text-amber-600 hover:underline">
          ← العودة إلى أسعار التوريد
        </Link>
      </main>
    );
  }

  const { product, variants } = data;
  const baseSell = Number(product.basePrice || 0);
  const baseCost = Number(product.costPrice || 0);
  const baseProfit = Number((baseSell - baseCost).toFixed(2));
  const baseProfitUsd = toUsdCeil(baseProfit, usdRate);
  const baseMargin = baseSell > 0 ? Number(((baseProfit / baseSell) * 100).toFixed(1)) : 0;

  return (
    <main className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* Header */}
      <section className="rounded-3xl bg-gradient-to-br from-slate-900 via-slate-900 to-emerald-950 text-white p-6 sm:p-8 shadow-lg border border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 text-xs text-emerald-300 font-bold">
            <Link href="/catalog/suppliers" className="hover:underline">
              أسعار التوريد والتكلفة
            </Link>
            <span>/</span>
            <span>معاينة تكلفة المنتج</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-black">{product.name}</h1>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-300">
            {product.productCode && (
              <span className="px-2.5 py-0.5 rounded-full bg-white/10 font-mono font-bold text-amber-300">
                {product.productCode}
              </span>
            )}
            {product.category && (
              <span className="px-2.5 py-0.5 rounded-full bg-white/10">{product.category}</span>
            )}
            <span>· {variants.length} متغيرات</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={`/catalog/suppliers/product/${product.id}/edit`}
            className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black"
          >
            ✏️ تعديل أسعار التوريد
          </Link>
          <Link
            href={`/catalog/products/${product.id}`}
            className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold border border-white/15"
          >
            🪑 صفحة المنتج بالكتالوج
          </Link>
        </div>
      </section>

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 shadow-sm">
          <div className="text-xs text-slate-500">السعر الأساسي للبيع</div>
          <div className="text-xl font-black mt-1">{baseSell.toLocaleString("en-US")} ج.م</div>
          <div className="text-xs font-bold text-sky-600 mt-0.5">
            ≈ ${toUsdCeil(baseSell, usdRate).toLocaleString("en-US")}
          </div>
        </div>
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 shadow-sm">
          <div className="text-xs text-slate-500">سعر التوريد الأساسي (جنيه)</div>
          <div className="text-xl font-black text-rose-600 mt-1">
            {baseCost.toLocaleString("en-US")} ج.م
          </div>
          <div className="text-xs text-slate-400 mt-0.5">
            ما يعادل ≈ ${toUsdCeil(baseCost, usdRate).toLocaleString("en-US")}
          </div>
        </div>
        <div className="rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 p-4 shadow-sm">
          <div className="text-xs font-bold text-emerald-700 dark:text-emerald-300">صافي الربح الأساسي</div>
          <div className={`text-xl font-black mt-1 ${baseProfit >= 0 ? "text-emerald-700 dark:text-emerald-400" : "text-rose-600"}`}>
            {baseProfit.toLocaleString("en-US")} ج.م
          </div>
          <div className="text-xs font-black text-emerald-600 mt-0.5">
            🇺🇸 ≈ ${baseProfitUsd.toLocaleString("en-US")}
          </div>
        </div>
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 shadow-sm">
          <div className="text-xs text-slate-500">نسبة هامش الربح</div>
          <div className="text-xl font-black text-amber-600 mt-1">{baseMargin}%</div>
          <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 mt-2 overflow-hidden">
            <div
              className={`h-full rounded-full ${baseMargin >= 25 ? "bg-emerald-500" : baseMargin > 0 ? "bg-amber-500" : "bg-rose-500"}`}
              style={{ width: `${Math.max(0, Math.min(100, baseMargin))}%` }}
            />
          </div>
        </div>
      </div>

      {/* Variants Financial Breakdown */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-x-auto shadow-sm">
        <div className="p-5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <h2 className="text-base font-black">تحليل تكلفة وربحية المتغيرات ({variants.length})</h2>
          <Link
            href={`/catalog/suppliers/product/${product.id}/edit`}
            className="text-xs font-bold text-amber-600 hover:underline"
          >
            تعديل كل المتغيرات ←
          </Link>
        </div>
        {variants.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-400">
            لا توجد متغيرات مسجلة لهذا المنتج — يتم الاعتماد على السعر الأساسي.
          </div>
        ) : (
          <table className="w-full text-xs text-right">
            <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
              <tr>
                <th className="p-3">SKU</th>
                <th className="p-3">المواصفات</th>
                <th className="p-3">سعر البيع (ج.م / $)</th>
                <th className="p-3">سعر التوريد (ج.م)</th>
                <th className="p-3">صافي الربح (ج.م / $)</th>
                <th className="p-3">الهامش %</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {variants.map((v) => {
                const vCost = Number(v.costPrice || 0);
                const vProfit = Number((v.price - vCost).toFixed(2));
                const vProfitUsd = toUsdCeil(vProfit, usdRate);
                const vMargin = v.price > 0 ? Number(((vProfit / v.price) * 100).toFixed(1)) : 0;
                const specs = [
                  v.color,
                  v.leatherColor,
                  v.lengthCm && v.widthCm ? `${v.lengthCm}×${v.widthCm}${v.heightCm ? `×${v.heightCm}` : ""} سم` : null,
                ]
                  .filter(Boolean)
                  .join(" • ");
                return (
                  <tr key={v.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/30">
                    <td className="p-3 font-mono font-bold text-amber-600">{v.sku || `#${v.id}`}</td>
                    <td className="p-3 font-semibold">{specs || "—"}</td>
                    <td className="p-3">
                      <div className="font-bold">{v.price.toLocaleString("en-US")} ج.م</div>
                      <div className="text-[11px] text-sky-600">≈ ${toUsdCeil(v.price, usdRate).toLocaleString("en-US")}</div>
                    </td>
                    <td className="p-3 font-bold text-rose-600">{vCost.toLocaleString("en-US")} ج.م</td>
                    <td className="p-3">
                      <div className={`font-black ${vProfit >= 0 ? "text-emerald-600" : "text-rose-600"}`}>
                        {vProfit.toLocaleString("en-US")} ج.م
                      </div>
                      <div className="text-[11px] font-bold text-emerald-600/80">≈ ${vProfitUsd}</div>
                    </td>
                    <td className="p-3 font-bold">{vMargin}%</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>

      {/* Profit Simulator */}
      <section className="rounded-2xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
        <h2 className="text-sm font-black">🧮 محاكي التسعير والربحية السريع</h2>
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
          <div>
            <label className="block text-[11px] font-bold text-slate-500 mb-1">سعر بيع افتراضي (ج.م)</label>
            <input
              type="number"
              min={0}
              value={simSell}
              onChange={(e) => setSimSell(e.target.value)}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-bold"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-500 mb-1">سعر توريد افتراضي (ج.م)</label>
            <input
              type="number"
              min={0}
              value={simCost}
              onChange={(e) => setSimCost(e.target.value)}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-bold"
            />
          </div>
          <div className="p-3 rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
            <div className="text-[10px] text-slate-400">الربح المتوقع</div>
            <div className={`text-sm font-black ${simResult.profit >= 0 ? "text-emerald-600" : "text-rose-600"}`}>
              {simResult.profit.toLocaleString("en-US")} ج.م (≈ ${simResult.profitUsd})
            </div>
          </div>
          <div className="p-3 rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
            <div className="text-[10px] text-slate-400">هامش الربح</div>
            <div className="text-sm font-black text-amber-600">{simResult.margin}%</div>
          </div>
        </div>
      </section>
    </main>
  );
}

export default function SupplyCostProductPreviewPage() {
  return (
    <Suspense fallback={<main className="max-w-6xl mx-auto px-4 py-8"><LoadingSkeleton rows={6} /></main>}>
      <SupplyCostProductPreviewContent />
    </Suspense>
  );
}

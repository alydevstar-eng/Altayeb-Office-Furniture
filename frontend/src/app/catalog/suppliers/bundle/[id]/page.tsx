"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";
import { AlertBanner } from "@/components/AlertBanner";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import { API_URL, clearStoredAuth, fetchExchangeRate, getStoredEmployee, getStoredToken } from "@/lib/api";

interface BundleItem {
  id: number;
  productId: number;
  productCode: string | null;
  productName: string;
  variantSku: string | null;
  color: string | null;
  unitPrice: number;
  unitCost?: number;
  quantity: number;
}

interface BundleVariant {
  id: number;
  sku: string | null;
  title: string;
  bundlePrice: number;
  costMode?: "auto" | "manual";
  costPrice?: number;
  autoCostPrice?: number;
  items: BundleItem[];
}

interface BundleDetail {
  bundle: {
    id: number;
    bundleCode: string | null;
    name: string;
    category: string | null;
    bundlePrice: number;
    costMode?: "auto" | "manual";
    costPrice?: number;
    autoCostPrice?: number;
  };
  variants: BundleVariant[];
  items: BundleItem[];
}

function toUsdCeil(egp: number, rate: number): number {
  if (!rate || rate <= 0 || egp === 0) return 0;
  return egp > 0 ? Math.ceil(egp / rate) : -Math.ceil(Math.abs(egp) / rate);
}

function SupplyCostBundlePreviewContent() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [data, setData] = useState<BundleDetail | null>(null);
  const [usdRate, setUsdRate] = useState(50);
  const [activeVarIdx, setActiveVarIdx] = useState(0);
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
      const [res, rateData] = await Promise.all([
        fetch(`${API_URL}/api/products/bundles/${params.id}`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
        fetchExchangeRate().catch(() => null),
      ]);
      if (res.status === 401) {
        clearStoredAuth();
        router.replace("/login");
        return;
      }
      if (!res.ok) throw new Error("تعذر تحميل تفاصيل تكلفة الطقم");
      setData(await res.json());
      if (rateData?.record?.adjustedRate) setUsdRate(Number(rateData.record.adjustedRate));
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
        <AlertBanner type="error" message={error || "الطقم غير موجود"} />
        <Link href="/catalog/suppliers" className="text-xs font-bold text-amber-600 hover:underline">
          ← العودة إلى أسعار التوريد
        </Link>
      </main>
    );
  }

  const { bundle, variants, items } = data;
  const activeVar = variants[activeVarIdx] || null;
  const sell = activeVar ? activeVar.bundlePrice : bundle.bundlePrice;
  const costMode = activeVar ? activeVar.costMode : bundle.costMode;
  const cost = Number((activeVar ? activeVar.costPrice : bundle.costPrice) || 0);
  const autoCost = Number((activeVar ? activeVar.autoCostPrice : bundle.autoCostPrice) || 0);
  const profit = Number((sell - cost).toFixed(2));
  const profitUsd = toUsdCeil(profit, usdRate);
  const margin = sell > 0 ? Number(((profit / sell) * 100).toFixed(1)) : 0;
  const displayItems = activeVar ? activeVar.items : items;

  return (
    <main className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <section className="rounded-3xl bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 text-white p-6 sm:p-8 shadow-lg border border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 text-xs text-indigo-300 font-bold">
            <Link href="/catalog/suppliers" className="hover:underline">أسعار التوريد والتكلفة</Link>
            <span>/</span>
            <span>معاينة تكلفة الطقم</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-black">{bundle.name}</h1>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-300">
            {bundle.bundleCode && (
              <span className="px-2.5 py-0.5 rounded-full bg-white/10 font-mono font-bold text-amber-300">
                {bundle.bundleCode}
              </span>
            )}
            <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 font-bold">
              {costMode === "manual" ? "✏️ تكلفة خاصة بالطقم" : "🧮 تكلفة محسوبة من المكونات"}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={`/catalog/suppliers/bundle/${bundle.id}/edit`}
            className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black"
          >
            ✏️ تعديل تكلفة الطقم
          </Link>
          <Link
            href={`/catalog/bundles/${bundle.id}`}
            className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold border border-white/15"
          >
            🎁 صفحة الطقم بالكتالوج
          </Link>
        </div>
      </section>

      {variants.length > 1 && (
        <div className="flex flex-wrap gap-2">
          {variants.map((v, idx) => (
            <button
              key={v.id}
              type="button"
              onClick={() => setActiveVarIdx(idx)}
              className={`px-4 py-2 rounded-xl text-xs font-bold border ${
                idx === activeVarIdx
                  ? "bg-indigo-600 text-white border-indigo-600"
                  : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800"
              }`}
            >
              {v.title}
            </button>
          ))}
        </div>
      )}

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 shadow-sm">
          <div className="text-xs text-slate-500">سعر بيع الطقم</div>
          <div className="text-xl font-black mt-1">{sell.toLocaleString("en-US")} ج.م</div>
          <div className="text-xs font-bold text-sky-600 mt-0.5">≈ ${toUsdCeil(sell, usdRate)}</div>
        </div>
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 shadow-sm">
          <div className="text-xs text-slate-500">التكلفة المعتمدة (جنيه)</div>
          <div className="text-xl font-black text-rose-600 mt-1">{cost.toLocaleString("en-US")} ج.م</div>
          <div className="text-[11px] text-slate-400 mt-0.5">
            تكلفة المكونات: {autoCost.toLocaleString("en-US")} ج.م
          </div>
        </div>
        <div className="rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 p-4 shadow-sm">
          <div className="text-xs font-bold text-emerald-700 dark:text-emerald-300">صافي الربح</div>
          <div className={`text-xl font-black mt-1 ${profit >= 0 ? "text-emerald-700 dark:text-emerald-400" : "text-rose-600"}`}>
            {profit.toLocaleString("en-US")} ج.م
          </div>
          <div className="text-xs font-black text-emerald-600 mt-0.5">🇺🇸 ≈ ${profitUsd}</div>
        </div>
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 shadow-sm">
          <div className="text-xs text-slate-500">هامش الربح</div>
          <div className="text-xl font-black text-amber-600 mt-1">{margin}%</div>
        </div>
      </div>

      {/* Components Cost Breakdown */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-x-auto shadow-sm">
        <div className="p-5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <h2 className="text-base font-black">تفصيل تكلفة المكونات ({displayItems.length})</h2>
          <span className="text-xs font-bold text-slate-500">
            مجموع تكلفة المكونات: {autoCost.toLocaleString("en-US")} ج.م
          </span>
        </div>
        <table className="w-full text-xs text-right">
          <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
            <tr>
              <th className="p-3">الكود / SKU</th>
              <th className="p-3">المنتج المكون</th>
              <th className="p-3">الكمية</th>
              <th className="p-3">سعر بيع الوحدة</th>
              <th className="p-3">تكلفة توريد الوحدة</th>
              <th className="p-3">إجمالي تكلفة المكوّن</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {displayItems.map((it) => {
              const uCost = Number(it.unitCost || 0);
              return (
                <tr key={it.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/30">
                  <td className="p-3 font-mono text-amber-600 font-bold">
                    {it.variantSku || it.productCode || "—"}
                  </td>
                  <td className="p-3 font-bold">
                    <Link href={`/catalog/suppliers/product/${it.productId}`} className="hover:text-amber-500">
                      {it.productName}
                    </Link>
                    {it.color && <span className="text-slate-400 mr-1">({it.color})</span>}
                  </td>
                  <td className="p-3 font-bold">×{it.quantity}</td>
                  <td className="p-3">{it.unitPrice.toLocaleString("en-US")} ج.م</td>
                  <td className="p-3 font-bold text-rose-600">{uCost.toLocaleString("en-US")} ج.م</td>
                  <td className="p-3 font-black text-rose-600">
                    {(uCost * it.quantity).toLocaleString("en-US")} ج.م
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
    </main>
  );
}

export default function SupplyCostBundlePreviewPage() {
  return (
    <Suspense fallback={<main className="max-w-6xl mx-auto px-4 py-8"><LoadingSkeleton rows={6} /></main>}>
      <SupplyCostBundlePreviewContent />
    </Suspense>
  );
}
